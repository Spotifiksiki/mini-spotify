FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv
FROM python:3.12.16-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14 AS base
RUN python -m pip uninstall -y pip
COPY --from=uv /uv /bin/uv

WORKDIR /app
ENV UV_PROJECT_ENVIRONMENT=/opt/venv
ENV UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
COPY src ./src
ARG SOURCE_DATE_EPOCH=315532800
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev
ENV PATH="/opt/venv/bin:${PATH}"

FROM base AS runtime
RUN rm /bin/uv
CMD ["uvicorn", "music_discovery.text_service:app", "--host", "0.0.0.0", "--port", "8090", "--no-access-log"]
