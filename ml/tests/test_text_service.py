"""Internal text service behavior without downloading the model in CI."""

from types import SimpleNamespace
import asyncio
from threading import Event

import numpy as np
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from music_discovery import text_service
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


def test_timed_out_workers_keep_capacity_until_thread_finishes(monkeypatch):
    started = Event()
    release = Event()

    class BlockingEncoder(FakeEncoder):
        def text(self, texts):
            started.set()
            release.wait(timeout=5)
            return super().text(texts)

    monkeypatch.setattr(app.state, "encoder", BlockingEncoder())
    monkeypatch.setattr(text_service, "_capacity", text_service.asyncio.Semaphore(2))
    monkeypatch.setattr(text_service, "ADMISSION_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(text_service, "INFERENCE_TIMEOUT_SECONDS", 0.15)
    async def scenario():
        first = asyncio.create_task(text_service.embed_text(text_service.TextRequest(query="one")))
        second = asyncio.create_task(text_service.embed_text(text_service.TextRequest(query="two")))
        try:
            assert await asyncio.to_thread(started.wait, 2)
            while text_service._capacity._value != 0:
                await asyncio.sleep(0.005)
            with pytest.raises(HTTPException, match="timed out"):
                await first
            with pytest.raises(HTTPException, match="timed out"):
                await second
            with pytest.raises(HTTPException, match="overloaded"):
                await text_service.embed_text(text_service.TextRequest(query="three"))
        finally:
            release.set()
            await asyncio.sleep(0.1)
        assert text_service._capacity._value == 2

    asyncio.run(scenario())


def test_tokenizer_instances_are_isolated_between_workers():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    barrier = Barrier(2)
    identities = []

    class Encoder(FakeEncoder):
        def text(self, texts):
            identities.append(id(self.processor))
            barrier.wait(timeout=3)
            return super().text(texts)

    encoder = Encoder()
    with ThreadPoolExecutor(2) as pool:
        futures = [pool.submit(text_service._infer, encoder, "music") for _ in range(2)]
        for future in futures:
            assert future.result(timeout=5).shape == (512,)
    assert len(set(identities)) == 2
