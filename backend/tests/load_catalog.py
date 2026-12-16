"""Exercise the catalog through nginx on a running Compose stack."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import math
import os
import re
import secrets
import subprocess
import sys
from threading import Event
from time import perf_counter, sleep

os.environ.setdefault("SMOKE_BASE_URL", "http://127.0.0.1:8080")
from smoke_catalog_compose import request  # noqa: E402 -- reads SMOKE_BASE_URL at import


def sample_resources(stop):
    containers = subprocess.check_output(
        ["docker", "compose", "ps", "--status", "running", "-q", "backend", "db", "frontend"],
        text=True,
        timeout=15,
    ).splitlines()
    if len(containers) != 3:
        raise RuntimeError("Expected running backend, db and frontend containers in the selected Compose project")
    while not stop.is_set():
        result = subprocess.run(
            ["docker", "stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemUsage}}", *containers],
            capture_output=True, text=True, timeout=15, check=True,
        )
        print(datetime.now().astimezone().isoformat(timespec="seconds"), result.stdout.strip(), flush=True)
        stop.wait(3)


def valid_range_response(headers, body):
    match = re.fullmatch(r"bytes 0-(\d+)/(\d+)", headers.get("Content-Range", ""))
    if match is None:
        return False
    end, total = map(int, match.groups())
    expected = min(65536, total)
    return (
        total > 0 and end == expected - 1 and len(body) == expected
        and headers.get("Content-Length") == str(expected)
    )


def user_flow(deadline):
    results = []

    def measure(name, status, *args, check_range=False, **kwargs):
        start = perf_counter()
        try:
            actual, headers, body = request(*args, **kwargs)
            if check_range and actual == status and not valid_range_response(headers, body):
                actual = "invalid-range"
        except OSError as exc:
            actual, body = type(exc).__name__, b""
        results.append((name, round(1000 * (perf_counter() - start), 1), actual, actual == status))
        if actual != status:
            raise ValueError(f"{name} returned {actual}")
        return body

    suffix = secrets.token_hex(6)
    user = {"email": f"load-{suffix}@example.com", "login": f"load_{suffix}", "password": secrets.token_hex(16)}
    try:
        measure("register", 201, "/api/v1/auth/register", "POST", user)
        login = {key: user[key] for key in ("email", "password")}
        token = json.loads(measure("login", 200, "/api/v1/auth/login", "POST", login))["access_token"]
        cycles = 0
        while (cycles < 10 if deadline is None else perf_counter() < deadline):
            page = json.loads(measure("catalog", 200, "/api/v1/tracks?page_size=10", token=token))
            track = page["items"][0]["id"]
            grant = json.loads(measure("audio-url", 200, f"/api/v1/tracks/{track}/audio-url", "POST", token=token))
            measure("audio-range", 206, grant["url"], headers={"Range": "bytes=0-65535"}, check_range=True)
            cycles += 1
            if deadline is not None:
                sleep(0.25)
    except (ValueError, KeyError, IndexError) as exc:
        return results, type(exc).__name__
    return results, None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--minute", action="store_true", help="Run for 60 seconds and record Docker resource samples.")
    args = parser.parse_args()
    start = perf_counter()
    deadline = start + 60 if args.minute else None
    stop = Event()
    with ThreadPoolExecutor(max_workers=6) as pool:
        sampler = pool.submit(sample_resources, stop) if args.minute else None
        try:
            flows = list(pool.map(user_flow, [deadline] * 5))
            elapsed = perf_counter() - start
        finally:
            stop.set()
    rows = [row for batch, _ in flows for row in batch]
    print(datetime.now().astimezone().isoformat(timespec="seconds"), "workers=5", f"seconds={elapsed:.2f}", f"requests/s={len(rows)/elapsed:.1f}")
    for name in sorted({row[0] for row in rows}):
        group = [row for row in rows if row[0] == name]
        times = sorted(row[1] for row in group)
        print(name, f"requests={len(times)}", f"p95_ms={times[math.ceil(.95*len(times))-1]}", "errors=", [row[2] for row in group if not row[3]])
    failed = sum(error is not None for _, error in flows)
    print("incomplete_scenarios=", failed)
    if sampler:
        sampler.result()
    sys.exit(bool(failed))
