"""Run the real catalog and audio HTTP flow against an isolated Compose stack."""
import json
import os
from pathlib import Path
import secrets
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE_URL = os.environ.get("SMOKE_BASE_URL", "http://127.0.0.1:8000")


def request(path, method="GET", data=None, token=None, headers=None):
    fields = dict(headers or {})
    payload = None
    if data is not None:
        fields["Content-Type"] = "application/json"
        payload = json.dumps(data).encode()
    if token:
        fields["Authorization"] = f"Bearer {token}"
    req = Request(BASE_URL + path, data=payload, headers=fields, method=method)
    try:
        response = urlopen(req, timeout=30)
    except HTTPError as exc:
        response = exc
    with response:
        return response.status, response.headers, response.read()


def main(data_dir=Path(__file__).resolve().parents[2] / "data"):
    suffix = secrets.token_hex(8)
    credentials = {"email": f"catalog-{suffix}@example.com", "login": f"catalog_{suffix}",
                   "password": secrets.token_urlsafe(24)}
    status, _, _ = request("/api/v1/auth/register", "POST", credentials)
    assert status == 201, "Fixture registration failed"
    status, _, body = request("/api/v1/auth/login", "POST", {"email": credentials["email"], "password": credentials["password"]})
    assert status == 200, "Fixture login failed"
    token = json.loads(body)["access_token"]
    assert request("/api/v1/tracks")[0] == 401
    assert request("/api/v1/ai/capabilities")[0] == 401
    status, _, body = request("/api/v1/ai/capabilities", token=token)
    capabilities = json.loads(body)
    assert status == 200 and set(capabilities) == {"similarity", "search", "for_you"}
    assert all(type(value) is bool for value in capabilities.values())
    status, _, body = request("/api/v1/tracks?page_size=100", token=token)
    page = json.loads(body)
    assert status == 200 and page["total"] == 250 and len(page["items"]) == 100
    row = page["items"][0]
    assert "audio_key" not in row and row["attribution"]["creator"]
    path = f'/api/v1/tracks/{row["id"]}'
    assert json.loads(request(path, token=token)[2]) == row
    search = urlencode({"q": row["title"], "genre": row["genre"]})
    assert any(item["id"] == row["id"] for item in json.loads(request("/api/v1/tracks?" + search, token=token)[2])["items"])
    status, headers, body = request(path + "/audio-url", "POST", token=token)
    assert status == 200 and headers["Cache-Control"] == "no-store"
    grant = json.loads(body)
    assert grant["expires_in"] == 900
    assert request(path + "/audio")[0] == 401
    manifest = json.loads((data_dir / "tracks.json").read_text(encoding="utf-8"))
    source = next(item for item in manifest if item["id"] == row["id"])
    expected = (data_dir / "audio" / source["audio_key"]).read_bytes()
    assert expected, "Fixture audio must not be empty"
    range_length = min(100, len(expected))
    for _ in range(2):
        status, headers, body = request(grant["url"], headers={"Range": "bytes=0-99"})
        assert status == 206 and body == expected[:range_length]
        assert headers["Content-Range"] == f"bytes 0-{range_length - 1}/{len(expected)}"
        assert headers["Content-Length"] == str(range_length)
        assert headers["Cache-Control"] == "private, no-store"
    status, _, body = request(grant["url"])
    assert status == 200 and body == expected
    status, headers, body = request(grant["url"], headers={"Range": f"bytes={len(expected)}-"})
    assert status == 416 and headers["Content-Range"] == f"bytes */{len(expected)}"
    assert json.loads(body)["code"] == "range_not_satisfiable"
    # Verify both the database URLs and the actual bytes served by backend/nginx.
    # One representative per image covers every distinct release and the fallback.
    covers = {item["cover_url"]: item for item in manifest}
    for cover_url, item in covers.items():
        status, _, body = request(f'/api/v1/tracks/{item["id"]}', token=token)
        assert status == 200 and json.loads(body)["cover_url"] == cover_url
        status, headers, body = request(cover_url)
        assert status == 200 and headers.get_content_type().startswith("image/"), cover_url
        assert body == (data_dir / cover_url.lstrip("/")).read_bytes(), cover_url
    print("Catalog HTTP smoke passed: 250 tracks, authenticated metadata, private audio, repeated Range, full file, 416 and all cover images.")


if __name__ == "__main__":
    main()
