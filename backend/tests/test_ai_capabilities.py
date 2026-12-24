"""Feature discovery exposes configured UI actions without contacting inference."""
import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_current_user
from app.core.config import settings
from app.main import app


@pytest.mark.parametrize('discovery,search,for_you,url,expected', [
    (False, True, True, 'http://private-inference', (False, False, False)),
    (True, True, True, None, (True, False, True)),
    (True, True, False, 'http://private-inference', (True, True, False)),
    (True, False, True, 'http://private-inference', (True, False, True)),
])
def test_capabilities_match_backend_configuration(monkeypatch, discovery, search, for_you, url, expected):
    monkeypatch.setattr(settings, 'ai_discovery_enabled', discovery)
    monkeypatch.setattr(settings, 'ai_search_enabled', search)
    monkeypatch.setattr(settings, 'ai_for_you_enabled', for_you)
    monkeypatch.setattr(settings, 'ai_text_inference_url', url)
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_current_user] = lambda: object()
    try:
        response = TestClient(app).get('/api/v1/ai/capabilities')
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
    assert response.status_code == 200
    assert response.json() == dict(zip(('similarity', 'search', 'for_you'), expected, strict=True))
    assert 'private-inference' not in response.text


def test_capabilities_require_authentication():
    assert TestClient(app).get('/api/v1/ai/capabilities').status_code == 401
