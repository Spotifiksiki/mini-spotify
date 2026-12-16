"""Private CPU text inference service for CLAP audio-text retrieval."""

import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
import numpy as np
from pydantic import BaseModel, Field, field_validator

from .config import EMBEDDING_DIMENSION, MODEL_ID, MODEL_REVISION, EncodeConfig
from .encoder import ClapEncoder

_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="clap-text")
_slots = asyncio.Semaphore(2)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.encoder = await asyncio.to_thread(
        ClapEncoder, EncodeConfig(batch_size=1),
        local_files_only=os.environ.get("ML_OFFLINE", "false").lower() == "true",
    )
    yield
    _executor.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="Mini-Spotify private CLAP inference", lifespan=lifespan, docs_url=None, redoc_url=None)
app.state.encoder = None


class TextRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)

    @field_validator("query", mode="before")
    @classmethod
    def strip_query(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class TextEmbedding(BaseModel):
    model_id: str
    model_revision: str
    model_version: str
    embedding: list[float]


@app.get("/internal/health/ready")
def ready() -> dict[str, str]:
    if app.state.encoder is None:
        raise HTTPException(503, "CLAP model is not loaded")
    return {"status": "ready"}


@app.post("/internal/v1/embed/text", response_model=TextEmbedding)
async def embed_text(request: TextRequest) -> TextEmbedding:
    encoder = app.state.encoder
    if encoder is None:
        raise HTTPException(503, "CLAP model is not loaded")
    tokenizer = encoder.processor.tokenizer
    token_count = len(tokenizer(request.query, truncation=False)["input_ids"])
    if token_count > encoder.model.config.text_config.max_position_embeddings:
        raise HTTPException(422, "Text exceeds the CLAP tokenizer limit")
    try:
        async with _slots:
            loop = asyncio.get_running_loop()
            vector = await asyncio.wait_for(
                loop.run_in_executor(_executor, lambda: encoder.text([request.query])[0]),
                timeout=30,
            )
    except TimeoutError as error:
        raise HTTPException(503, "CLAP inference timed out") from error
    if (vector.shape != (EMBEDDING_DIMENSION,) or not np.all(np.isfinite(vector))
            or abs(float(np.linalg.norm(vector)) - 1) > 1e-4):
        raise HTTPException(503, "CLAP produced an invalid vector")
    return TextEmbedding(
        model_id=MODEL_ID, model_revision=MODEL_REVISION, model_version=MODEL_REVISION,
        embedding=vector.tolist(),
    )
