"""Build a clean, revision-tagged Linux release bundle; verify it without Docker."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def command(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def checksum(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def verify(bundle):
    manifest = json.loads((bundle / "manifest.json").read_text())
    for name, expected in manifest["files"].items():
        path = (bundle / name).resolve()
        if not path.is_relative_to(bundle.resolve()) or checksum(path) != expected:
            raise ValueError(f"Integrity check failed: {name}")
    print(f"Verified {len(manifest['files'])} files for {manifest['revision']}")


def build(output, catalog, embeddings):
    if command("git", "status", "--porcelain"):
        raise ValueError("Commit the complete release source before building")
    revision = command("git", "rev-parse", "HEAD")
    epoch = command("git", "show", "-s", "--format=%ct", "HEAD")
    output.mkdir(parents=True, exist_ok=False)
    images = {}
    for service, context, dockerfile in [
        ("backend", "backend", "backend/Dockerfile"),
        ("frontend", "frontend", "frontend/Dockerfile"),
        ("frontend-ai", "frontend", "frontend/Dockerfile"),
        ("import-tracks", ".", "Dockerfile.import"),
        ("ml-text", "ml", "ml/Dockerfile"),
        ("db", "infra/postgres", "infra/postgres/Dockerfile"),
    ]:
        tag = f"mini-spotify/{service}:{revision[:12]}"
        args = [
            "docker", "build", "--platform", "linux/amd64", "--target", "runtime",
            "--build-arg", f"SOURCE_DATE_EPOCH={epoch}",
            "--label", f"org.opencontainers.image.revision={revision}",
            "--label", "org.opencontainers.image.source=https://github.com/Spotifiksiki/mini-spotify",
            "-f", str(ROOT / dockerfile), "-t", tag,
        ]
        if service == "frontend-ai":
            args += ["--build-arg", "VITE_AI_DISCOVERY_ENABLED=true"]
        subprocess.run(args + [str(ROOT / context)], check=True)
        images[service] = tag
    images["migrate"] = images["backend"]
    config = json.loads(command("docker", "compose", "-f", str(ROOT / "compose.yaml"),
                                "config", "--no-interpolate", "--format", "json"))
    config.pop("name", None)
    for name, service in config["services"].items():
        service.pop("build", None)
        if name in images:
            service["image"] = images[name]
        service["platform"] = "linux/amd64"
        # Compose resolves bind mounts relative to the source file during export.
        for mount in service.get("volumes", []):
            if mount["type"] == "bind":
                mount["source"] = "./data" + mount["target"].removeprefix("/catalog")
    for section in ("networks", "volumes"):
        for resource in config.get(section, {}).values():
            resource.pop("name", None)
    assert all("build" not in service for service in config["services"].values())
    assert not config["services"]["ml-text"].get("ports")
    config["services"]["import-embeddings"] = {
        "image": images["ml-text"], "platform": "linux/amd64", "profiles": ["import-ai"],
        "environment": {
            "DATABASE_URL": "postgresql://", "PGHOST": "db", "PGPORT": "5432",
            "PGUSER": "${POSTGRES_USER:?Set POSTGRES_USER}",
            "PGPASSWORD": "${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}",
            "PGDATABASE": "${POSTGRES_DB:?Set POSTGRES_DB}",
        },
        "depends_on": {"migrate": {"condition": "service_completed_successfully"}},
        "volumes": [{"type": "bind", "source": "./data", "target": "/catalog", "read_only": True}],
        "entrypoint": ["music-discovery"],
        "command": ["import-embeddings", "--audio-root", "/catalog/audio",
                    "--output-dir", "/catalog/embeddings", "--activate"],
    }
    (output / "compose.json").write_text(json.dumps(config, indent=2) + "\n")
    (output / "ai.compose.json").write_text(json.dumps({"services": {
        "frontend": {"image": images["frontend-ai"]},
        "backend": {"environment": {"AI_DISCOVERY_ENABLED": "true", "AI_SEARCH_ENABLED": "false"}},
    }}, indent=2) + "\n")
    db = config["services"]["db"]["image"]
    tags = sorted(set(images.values()) | {db})
    with subprocess.Popen(["docker", "save", *tags], stdout=subprocess.PIPE) as process:
        with (output / "images.tar.gz").open("wb") as destination:
            with gzip.GzipFile(fileobj=destination, mode="wb", filename="", mtime=int(epoch)) as archive:
                shutil.copyfileobj(process.stdout, archive)
        if process.wait():
            raise RuntimeError("Docker image export failed")
    shutil.copytree(catalog, output / "data")
    shutil.copytree(embeddings, output / "data/embeddings")
    shutil.copy(ROOT / ".env.example", output / ".env.example")
    shutil.copy(ROOT / "docs/release.md", output / "README.md")
    shutil.copytree(ROOT / "docs/release-evidence", output / "evidence")
    image_ids = {tag: json.loads(command("docker", "image", "inspect", tag))[0]["Id"] for tag in tags}
    manifest = {
        "revision": revision, "platform": "linux/amd64", "source_date_epoch": int(epoch),
        "images": image_ids,
        "files": {p.relative_to(output).as_posix(): checksum(p)
                  for p in sorted(output.rglob("*")) if p.is_file()},
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    verify(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    create = sub.add_parser("build")
    create.add_argument("--output", type=Path, required=True)
    create.add_argument("--catalog", type=Path, required=True)
    create.add_argument("--embeddings", type=Path, required=True)
    check = sub.add_parser("verify")
    check.add_argument("bundle", type=Path)
    args = parser.parse_args()
    if args.action == "verify":
        verify(args.bundle)
    else:
        build(args.output.resolve(), args.catalog.resolve(), args.embeddings.resolve())


if __name__ == "__main__":
    main()
