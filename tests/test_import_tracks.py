import csv
import json
import os
from pathlib import Path
import wave
from uuid import UUID

import pytest
from sqlalchemy import create_engine, func, select, update
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.orm import Session

from scripts.catalog_models import Track, TrackLicense
from scripts.catalog_schema import TrackResponse, upgrade_catalog
from scripts.import_tracks import import_tracks, validate


@pytest.fixture
def catalog(tmp_path):
    rows = json.loads((Path(__file__).parent / "fixtures/tracks.json").read_text())
    with wave.open(str(tmp_path / "sample.wav"), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(8000)
        audio.writeframes(b"\0\0" * 8000)
    manifest = tmp_path / "tracks.json"
    manifest.write_text(json.dumps(rows))
    return manifest, tmp_path, rows


@pytest.fixture(params=["sqlite", "postgresql"])
def engine(request):
    if request.param == "postgresql":
        url = os.environ.get("TEST_DATABASE_URL")
        if not url:
            pytest.skip("Set TEST_DATABASE_URL to a dedicated PostgreSQL test database")
        engine = create_engine(url)
        # Isolate all DDL/data from application tables and other test runs.
        import uuid
        schema = "test_import_" + uuid.uuid4().hex
        with engine.begin() as connection:
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
        engine = engine.execution_options(schema_translate_map={None: schema})
    else:
        engine = create_engine("sqlite://")
    with engine.begin() as connection:
        upgrade_catalog(connection)
    yield engine
    if request.param == "postgresql":
        with engine.begin() as connection:
            connection.exec_driver_sql(f'DROP SCHEMA "{schema}" CASCADE')
    engine.dispose()


def test_success_and_repeat(engine, catalog):
    manifest, root, rows = catalog
    first = import_tracks(engine, manifest, root)
    assert first == {"read": 1, "imported": 1, "skipped": 0, "errors": []}
    assert import_tracks(engine, manifest, root) == {
        "read": 1, "imported": 0, "skipped": 1, "errors": []
    }
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(Track)) == 1
        track = session.get(Track, UUID(rows[0]["id"]))
        license_info = session.get(TrackLicense, track.id)
        assert license_info.license == rows[0]["license"]
        assert license_info.license_url == rows[0]["license_url"]
        assert license_info.source_url == rows[0]["source_url"]


def test_pinned_catalog_imports_250_tracks_once(engine, tmp_path):
    manifest = Path(__file__).resolve().parents[1] / "data/tracks.json"
    rows = json.loads(manifest.read_text(encoding="utf-8"))
    assert len(rows) == 250
    for row in rows:
        audio = tmp_path / row["audio_key"]
        audio.parent.mkdir(parents=True, exist_ok=True)
        audio.write_bytes(b"fixture audio")

    assert import_tracks(engine, manifest, tmp_path) == {
        "read": 250, "imported": 250, "skipped": 0, "errors": []
    }
    assert import_tracks(engine, manifest, tmp_path) == {
        "read": 250, "imported": 0, "skipped": 250, "errors": []
    }
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(Track)) == 250
        assert session.scalar(select(func.count()).select_from(TrackLicense)) == 250


def test_csv(engine, catalog):
    _, root, rows = catalog
    manifest = root / "tracks.csv"
    with manifest.open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows + rows)
    report = import_tracks(engine, manifest, root)
    assert (report["read"], report["imported"], report["skipped"]) == (2, 1, 1)
    assert not report["errors"]


def test_bad_record_does_not_stop_valid_records(engine, catalog):
    manifest, root, rows = catalog
    manifest.write_text(json.dumps([{}, rows[0], {**rows[0], "id": "a252f38d-377e-4aa9-95a8-cf63bd54cc2a", "audio_key": "missing.mp3"}]))
    report = import_tracks(engine, manifest, root)
    assert report["read"] == 3
    assert report["imported"] == 1
    assert len(report["errors"]) == 2
    assert report["errors"][0].startswith("Record 1:")


@pytest.mark.parametrize("field,value", [
    ("title", " "), ("license", None), ("duration_ms", 0),
    ("duration_ms", "NaN"), ("duration_ms", True),
    ("audio_key", "../outside.wav"), ("audio_key", "/etc/passwd"),
    ("license_url", "file:///secret"), ("id", "x" * 256),
])
def test_validation(catalog, field, value):
    _, root, rows = catalog
    with pytest.raises(ValueError):
        validate({**rows[0], field: value}, root)


@pytest.mark.parametrize("content", ["{", "{}", '[null]'])
def test_invalid_manifest(engine, catalog, content):
    manifest, root, _ = catalog
    manifest.write_text(content)
    report = import_tracks(engine, manifest, root)
    assert report["errors"]
    assert report["imported"] == 0


def test_missing_manifest(engine, tmp_path):
    assert import_tracks(engine, tmp_path / "missing.json", tmp_path)["errors"]


def test_symlink_escape(catalog):
    _, parent, rows = catalog
    root = parent / "audio"
    root.mkdir()
    try:
        (root / "escape.wav").symlink_to(parent / "sample.wav")
    except OSError as exc:
        if os.name == "nt" and getattr(exc, "winerror", None) == 1314:
            pytest.skip("Windows requires permission to create symbolic links")
        raise
    with pytest.raises(ValueError, match="inside audio root"):
        validate({**rows[0], "audio_key": "escape.wav"}, root)


def test_empty_audio(catalog):
    _, root, rows = catalog
    (root / "sample.wav").write_bytes(b"")
    with pytest.raises(ValueError, match="empty"):
        validate(rows[0], root)


def test_database_failure_is_reported_without_credentials(catalog):
    manifest, root, _ = catalog
    broken = create_engine("sqlite://")  # Deliberately omit the tracks table.
    report = import_tracks(broken, manifest, root)
    assert report["imported"] == 0
    assert report["errors"] == [
        "Record 1: database write failed; check database availability and schema"
    ]
    broken.dispose()


@pytest.mark.parametrize("header", ["id,title", "id,id,title"])
def test_bad_csv_header(engine, catalog, header):
    _, root, _ = catalog
    manifest = root / "bad.csv"
    manifest.write_text(header + "\n")
    report = import_tracks(engine, manifest, root)
    assert report["read"] == 0
    assert report["errors"]


def test_track_matches_er_diagram():
    assert list(Track.__table__.columns.keys()) == [
        "id", "title", "artist", "album", "genre", "duration_ms", "audio_key", "cover_url"
    ]


def test_license_and_track_are_atomic(engine, catalog):
    manifest, root, rows = catalog
    rows[0]["attribution"] = ""
    manifest.write_text(json.dumps(rows))
    assert import_tracks(engine, manifest, root)["errors"]
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(Track)) == 0


def test_same_id_does_not_overwrite_metadata(engine, catalog):
    manifest, root, rows = catalog
    import_tracks(engine, manifest, root)
    rows[0]["title"] = "Changed title"
    manifest.write_text(json.dumps(rows))
    assert import_tracks(engine, manifest, root)["skipped"] == 1
    with Session(engine) as session:
        assert session.get(Track, UUID(rows[0]["id"])).title == "Synthetic test track"


def test_concurrent_imports(engine, catalog):
    if engine.dialect.name != "postgresql":
        pytest.skip("Concurrency guarantee is checked on PostgreSQL")
    from concurrent.futures import ThreadPoolExecutor
    manifest, root, _ = catalog
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: import_tracks(engine, manifest, root), range(2)))
    assert sum(result["imported"] for result in results) == 1
    assert sum(result["skipped"] for result in results) == 1
    assert all(not result["errors"] for result in results)
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(TrackLicense)) == 1


def test_public_track_attribution_and_optional_cover(engine, catalog):
    manifest, root, rows = catalog
    row = {**rows[0], "creator": "Recording author", "album": "", "cover_url": None, "license_url": None}
    manifest.write_text(json.dumps([row]))

    assert import_tracks(engine, manifest, root)["imported"] == 1
    with Session(engine) as session:
        track = session.get(Track, UUID(row["id"]))
        credit = session.get(TrackLicense, track.id)
        response = TrackResponse.from_catalog(track, credit).model_dump(mode="json")
    assert response == {
        "id": row["id"],
        "title": row["title"],
        "artist": row["artist"],
        "album": row["title"],
        "genre": row["genre"],
        "duration_ms": row["duration_ms"],
        "cover_url": None,
        "attribution": {
            "creator": "Recording author",
            "source_url": row["source_url"],
            "license": row["license"],
            "license_url": None,
        },
    }


def test_same_audio_key_with_different_id_is_rejected(engine, catalog):
    manifest, root, rows = catalog
    manifest.write_text(json.dumps([
        rows[0], {**rows[0], "id": "a252f38d-377e-4aa9-95a8-cf63bd54cc2a"},
    ]))
    report = import_tracks(engine, manifest, root)
    assert report["imported"] == 1
    assert report["skipped"] == 0
    assert len(report["errors"]) == 1
    if engine.dialect.name == "postgresql":
        assert "audio_key already belongs to another track" in report["errors"][0]
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(TrackLicense)) == 1


@pytest.mark.parametrize("field,value,error", [
    ("audio_key", None, IntegrityError),
    ("album", None, IntegrityError),
    ("genre", None, IntegrityError),
    ("genre", "x" * 101, DataError),
    ("duration_ms", 0, IntegrityError),
])
def test_database_enforces_track_constraints(engine, catalog, field, value, error):
    if engine.dialect.name != "postgresql":
        pytest.skip("Production schema is checked on PostgreSQL")
    manifest, root, _ = catalog
    assert import_tracks(engine, manifest, root)["imported"] == 1
    with pytest.raises(error), engine.begin() as connection:
        connection.execute(update(Track).values({field: value}))


def test_cover_refresh_only_updates_artwork(engine, catalog):
    manifest, root, rows = catalog
    import_tracks(engine, manifest, root)
    original_title = rows[0]["title"]
    rows[0].update(cover_url="/covers/new-cover.jpg", title="Should not replace title")
    manifest.write_text(json.dumps(rows))
    # Normal imports retain their existing skip-on-conflict behavior.
    import_tracks(engine, manifest, root)
    with Session(engine) as session:
        assert session.get(Track, UUID(rows[0]["id"])).cover_url != "/covers/new-cover.jpg"
    result = import_tracks(engine, manifest, root, update_covers=True)
    assert result["covers_updated"] == 1
    assert result["imported"] == 0
    assert not result["errors"]
    with Session(engine) as session:
        track = session.get(Track, UUID(rows[0]["id"]))
        assert track.cover_url == "/covers/new-cover.jpg"
        assert track.title == original_title
        assert session.get(TrackLicense, track.id).license == rows[0]["license"]
    assert import_tracks(engine, manifest, root, update_covers=True)["covers_updated"] == 0
