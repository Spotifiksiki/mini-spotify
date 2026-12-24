"""Validate and import the shared catalog. See docs/import_tracks.md."""
import argparse
import csv
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlparse
from uuid import UUID

from alembic.util.exc import CommandError
from sqlalchemy import create_engine, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from scripts.catalog_models import Track, TrackLicense
from scripts.catalog_schema import upgrade_catalog

TEXT_FIELDS = {
    "id": 255, "title": 255, "artist": 255, "genre": 100,
    "audio_key": 2048, "license": 255,
    "source_url": 2048,
}


def read_manifest(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        if path.suffix.lower() == ".json":
            rows = json.load(stream)
            if not isinstance(rows, list):
                raise ValueError("JSON manifest must be an array of objects")
            return rows
        if path.suffix.lower() == ".csv":
            reader = csv.DictReader(stream, strict=True)
            required = set(TEXT_FIELDS) | {"duration_ms", "attribution"}
            if not reader.fieldnames or not required.issubset(reader.fieldnames):
                raise ValueError("CSV header is missing required fields")
            if len(reader.fieldnames) != len(set(reader.fieldnames)):
                raise ValueError("CSV header contains duplicate fields")
            return list(reader)
        raise ValueError("Manifest extension must be .json or .csv")


def validate(row, audio_root):
    if not isinstance(row, dict):
        raise ValueError("track must be an object")
    values = {}
    fields = dict(TEXT_FIELDS, album=255, creator=255, cover_url=2048, license_url=2048)
    for field, limit in fields.items():
        value = row.get(field)
        if field == "album" and (value is None or isinstance(value, str) and not value.strip()):
            value = values["title"]
        if field == "creator" and (value is None or isinstance(value, str) and not value.strip()):
            value = values["artist"]
        if field in ("cover_url", "license_url") and (value is None or isinstance(value, str) and not value.strip()):
            values[field] = None
            continue
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field}: non-empty string required")
        value = value.strip()
        if len(value) > limit or "\x00" in value:
            raise ValueError(f"{field}: invalid text or exceeds {limit} characters")
        values[field] = value
    try:
        values["id"] = UUID(values["id"])
    except ValueError:
        raise ValueError("id: valid UUID required") from None
    duration = row.get("duration_ms")
    if isinstance(duration, str) and duration.isdecimal():
        duration = int(duration)
    if type(duration) is not int or not 0 < duration <= 2147483647:
        raise ValueError("duration_ms: positive 32-bit integer required")
    values["duration_ms"] = duration
    attribution = row.get("attribution")
    if not isinstance(attribution, str) or not attribution.strip() or "\x00" in attribution:
        raise ValueError("attribution: non-empty string required")
    values["attribution"] = attribution.strip()
    for field in ("license_url", "source_url"):
        if values[field] is None:
            continue
        url = urlparse(values[field])
        if url.scheme not in ("http", "https") or not url.netloc:
            raise ValueError(f"{field}: HTTP(S) URL required")
    cover = values["cover_url"]
    if cover is not None:
        parsed_cover = urlparse(cover)
        local_cover = cover.startswith("/") and not cover.startswith("//") and ".." not in Path(cover).parts
        if not (local_cover or parsed_cover.scheme in ("http", "https") and parsed_cover.netloc):
            raise ValueError("cover_url: HTTP(S) URL or local absolute URL path required")
    relative = Path(values["audio_key"])
    root = audio_root.resolve()
    target = (root / relative).resolve()
    if relative.is_absolute() or not target.is_relative_to(root):
        raise ValueError("audio_key: must stay inside audio root")
    if not target.is_file():
        raise ValueError("audio_key: audio file does not exist")
    with target.open("rb") as stream:
        if not stream.read(1):
            raise ValueError("audio_key: audio file is empty")
    values["audio_key"] = target.relative_to(root).as_posix()
    return values


def import_tracks(engine, manifest, audio_root, *, update_covers=False):
    report = {"read": 0, "imported": 0, "skipped": 0, "errors": []}
    if update_covers:
        report["covers_updated"] = 0
    try:
        rows = read_manifest(manifest)
    except (OSError, UnicodeError, ValueError, csv.Error) as exc:
        report["errors"].append(f"Manifest: {exc}")
        return report
    for number, row in enumerate(rows, 1):
        report["read"] += 1
        try:
            values = validate(row, audio_root)
        except (ValueError, OSError) as exc:
            report["errors"].append(f"Record {number}: {exc}")
            continue
        try:
            # One transaction per record: earlier successes survive a bad row.
            # ON CONFLICT is atomic even when multiple importers run together.
            with Session(engine) as session, session.begin():
                track_values = {key: value for key, value in values.items()
                                if key in Track.__table__.columns.keys()}
                statement = insert(Track).values(**track_values).on_conflict_do_nothing(
                    index_elements=[Track.id]
                ).returning(Track.id)
                added = session.execute(statement).scalar_one_or_none()
                if added is not None:
                    session.add(TrackLicense(
                        track_id=added, creator=values["creator"], license=values["license"],
                        license_url=values["license_url"], source_url=values["source_url"],
                        attribution=values["attribution"],
                    ))
                elif update_covers:
                    changed = session.execute(
                        update(Track).where(
                            Track.id == values["id"],
                            Track.cover_url.is_distinct_from(values["cover_url"]),
                        ).values(cover_url=values["cover_url"])
                    ).rowcount
            if added is None and update_covers:
                report["covers_updated"] += changed
            report["imported" if added is not None else "skipped"] += 1
        except SQLAlchemyError as exc:
            # Report expected conflicts without exposing SQL or credentials.
            if isinstance(exc, IntegrityError) and getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == "uq_tracks_audio_key":
                report["errors"].append(f"Record {number}: audio_key already belongs to another track")
            else:
                report["errors"].append(f"Record {number}: database write failed; check database availability and schema")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--audio-root", type=Path, required=True)
    parser.add_argument("--migrate-standalone", "--init-schema", action="store_true",
                        help="Apply isolated catalog migrations to a dedicated standalone database")
    parser.add_argument("--update-covers", action="store_true",
                        help="Update only cover_url on existing tracks; keep other metadata and licenses")
    args = parser.parse_args()
    url = os.environ.get("DATABASE_URL", "")
    if not url.startswith("postgresql+psycopg://"):
        parser.error("DATABASE_URL must use postgresql+psycopg://")
    engine = None
    try:
        engine = create_engine(url, connect_args={"connect_timeout": 5})
        if args.migrate_standalone:
            with engine.begin() as connection:
                upgrade_catalog(connection)
        report = import_tracks(engine, args.manifest, args.audio_root, update_covers=args.update_covers)
    except (CommandError, SQLAlchemyError, ValueError):
        report = {"read": 0, "imported": 0, "skipped": 0, "errors": ["Database initialization failed; check DATABASE_URL and schema"]}
    finally:
        if engine is not None:
            engine.dispose()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
