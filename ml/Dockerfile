FROM ghcr.io/astral-sh/uv:python3.12-bookworm@sha256:85d4cb1afa769a7338e095b927bee941cf5ec92266c7424b3f6c0f2748567248

WORKDIR /app
ENV UV_PROJECT_ENVIRONMENT=/opt/venv
ENV UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
COPY src ./src
RUN uv sync --locked --no-dev
ENV PATH="/opt/venv/bin:${PATH}"

CMD ["uvicorn", "music_discovery.text_service:app", "--host", "0.0.0.0", "--port", "8090", "--no-access-log"]
