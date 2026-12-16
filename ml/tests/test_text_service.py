"""Internal text service behavior without downloading the model in CI."""

from types import SimpleNamespace

import numpy as np
from fastapi.testclient import TestClient

from music_discovery.text_service import app


class FakeEncoder:
    processor = SimpleNamespace(tokenizer=lambda text, truncation: {"input_ids": list(text)})
    model = SimpleNamespace(config=SimpleNamespace(text_config=SimpleNamespace(max_position_embeddings=20)))

    def text(self, texts):
        vector = np.zeros(512, dtype=np.float32)
        vector[0] = 1
        return np.stack([vector for _ in texts])


def test_text_service_validates_and_returns_projected_vector(monkeypatch):
    monkeypatch.setattr(app.state, "encoder", FakeEncoder())
    client = TestClient(app)
    assert client.get("/internal/health/ready").status_code == 200
    result = client.post("/internal/v1/embed/text", json={"query": "  calm guitar  "})
    assert result.status_code == 200
    assert len(result.json()["embedding"]) == 512
    assert result.json()["embedding"][0] == 1
    assert client.post("/internal/v1/embed/text", json={"query": "   "}).status_code == 422
    assert client.post("/internal/v1/embed/text", json={"query": "x" * 21}).status_code == 422
    assert client.post("/internal/v1/embed/text", json={"query": "x" * 501}).status_code == 422


def test_text_service_unavailable_without_model(monkeypatch):
    monkeypatch.setattr(app.state, "encoder", None)
    client = TestClient(app)
    assert client.get("/internal/health/ready").status_code == 503
    assert client.post("/internal/v1/embed/text", json={"query": "music"}).status_code == 503
