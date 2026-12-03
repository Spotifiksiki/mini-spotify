"""Run a full auth flow against the Backend exposed by Docker Compose."""

import json
import secrets
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener


BASE_URL = "http://127.0.0.1:8000/api/v1"
ORIGIN = "http://127.0.0.1:8000"
cookies = CookieJar()
client = build_opener(HTTPCookieProcessor(cookies))


def request(path: str, method: str, body: dict | None = None, token: str | None = None):
    headers = {"Content-Type": "application/json", "Origin": ORIGIN}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    response = client.open(Request(BASE_URL + path, data=data, headers=headers, method=method), timeout=10)
    return response.status, json.load(response) if response.status != 204 else None


suffix = secrets.token_hex(6)
user = {"email": f"smoke-{suffix}@example.com", "login": f"smoke_{suffix}", "password": "test-password-123"}

assert request("/auth/register", "POST", user)[0] == 201
status, login = request("/auth/login", "POST", {"email": user["email"], "password": user["password"]})
assert status == 200 and login["expires_in"] == 28800
assert len(cookies) == 1, "login did not return a refresh cookie"
assert request("/users/me", "GET", token=login["access_token"])[1]["login"] == user["login"]
status, refreshed = request("/auth/refresh", "POST")
assert status == 200 and refreshed["expires_in"] == 28800
assert request("/users/me", "GET", token=refreshed["access_token"])[1]["login"] == user["login"]
assert request("/auth/logout", "POST")[0] == 204
try:
    request("/auth/refresh", "POST")
except HTTPError as error:
    assert error.code == 401
else:
    raise AssertionError("revoked refresh session was accepted")
