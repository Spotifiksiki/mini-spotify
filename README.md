<div align="center">

<h1>Mini-Spotify</h1>

<strong>Music discovery, reimagined around the sound.</strong>

A self-hosted music streaming application with a vinyl-inspired player, personal collections,<br />Music DNA listening portraits and optional AI-powered discovery. Built by <a href="https://github.com/Spotifiksiki">Spotifiksiki</a>.

[![CI](https://github.com/Spotifiksiki/mini-spotify/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Spotifiksiki/mini-spotify/actions/workflows/ci.yml)
![Backend](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat&logo=fastapi&logoColor=white)
![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-149eca?style=flat&logo=react&logoColor=white)
![Database](https://img.shields.io/badge/Database-PostgreSQL%20%2B%20pgvector-4169E1?style=flat&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Deployment-Docker%20Compose-2496ED?style=flat&logo=docker&logoColor=white)

[Product tour](#product-tour) · [Music DNA](#music-dna) · [Quick start](#getting-started) · [Architecture](#architecture) · [AI discovery](#optional-ai-discovery) · [Development](#development-and-testing)

<img src="docs/screenshots/vinyl-ambient.png" alt="Mini-Spotify ambient vinyl player with a rotating album label and adaptive playback controls" width="100%" />

</div>

## Product tour

Mini-Spotify takes a music library beyond a conventional track list. Discover something new by title, genre or sound, start playback from the artwork, and keep the experience personal with playlists, favorites, listening history and a visual portrait of your music taste.

| **250** | **512D** | **6** |
| :---: | :---: | :---: |
| Licensed catalog tracks | CLAP audio embeddings | GitHub Actions CI jobs |

### Music DNA

<img src="docs/screenshots/music-dna.png" alt="Music DNA dashboard with an animated green and silver listening portrait, listening time, favorite artist, genre shares and PNG export" width="100%" />

**Your listening history, turned into a visual signature.** Music DNA brings the listening portrait, personalized For You, description search, sound-based similarity and classic recommendations into one workspace.

| Insight | What it represents |
| --- | --- |
| Listening time | Recorded playback duration from the latest 50 finalized listening events |
| Favorite artist | The artist with the most listened or completed events in that history window |
| Genre breakdown | Share of recorded listening time by genre, excluding skipped events from the taste profile |
| Musical portrait | Deterministic green and silver vector ribbons shaped by the profile; animated with reduced-motion support |

Save a **PNG portrait** with the summary statistics, or open a friend's PNG locally to compare portraits. The comparison image is never sent to the server. With no listening history, a clearly labeled preview is shown instead. The portrait uses listening statistics and does not require the optional AI model.

### Browse and discover

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/catalog.png" alt="Searchable music catalog with original artwork, icon actions, and the compact player" width="100%" /><br /><strong>Music catalog</strong><br />Search by title or artist, filter by genre, and play directly from a track cover.</td>
    <td width="50%"><img src="docs/screenshots/discovery.png" alt="AI Discovery showing a natural-language music query and returned tracks" width="100%" /><br /><strong>Search by sound</strong><br />Describe a sound in English and retrieve relevant catalog tracks directly inside Music DNA.</td>
  </tr>
</table>

<img src="docs/screenshots/track-picker.png" alt="Music DNA compact similar-track selection with cover thumbnails, artist and title, two-column layout and pagination" width="100%" />

**Find similar music:** select a reference track from the compact, searchable cover catalog, from a recommendation card, or directly from the current player.

### Make it yours

<img src="docs/screenshots/playlists.png" alt="A private After Hours playlist with ordered tracks and playlist management controls" width="100%" />

- **Vinyl player:** album artwork rotates with playback, realistic grooves catch independent reflections, and both freeze on pause. Expand, resize with the grip or slider, or enter ambient fullscreen mode.
- **Playback:** authenticated, seekable audio streaming, volume and mute, next/previous, queue management, and continuous playback across app navigation.
- **Collections:** create playlists, reorder tracks and control public/private visibility; save favorites in a personal library.
- **Listening insights & Music DNA:** record skipped, listened and completed events; revisit your history, visualize your listening preferences and export your musical portrait.
- **Recommendations:** seven-day Popular, public-playlist co-occurrence Similar, and optional AI-based sound similarity, semantic search and For You.
- **Accounts:** registration, login, refresh sessions, protected routes, and user-isolated collections and history.

<sub>Actual interface screenshots from disposable local demonstration accounts; the application UI is in Russian. Music DNA statistics illustrate seeded demonstration events, not a real user's history. AI Discovery is explicitly enabled in the demonstration. Catalog artwork credits and source-declared licenses are recorded in <a href="data/covers/manifest.json">the artwork manifest</a> and <a href="data/tracks.json">track metadata</a>.</sub>

## Getting started

### 1. Clone the repository

```sh
git clone https://github.com/Spotifiksiki/mini-spotify.git
cd mini-spotify
```

Install Git and Docker with the Compose plugin (Docker Desktop is supported on Windows/macOS). For local development outside Docker, use the versions in [Technology stack](#technology-stack).

### 2. Configure the environment

Create `.env` from `.env.example` **only for a fresh installation**. Use a unique PostgreSQL password and a random JWT secret of at least 32 characters. Never commit `.env` or rotate the password of an existing volume merely by editing this file.

<details>
<summary>Generate a fresh configuration using uv (Windows, macOS or Linux)</summary>

```sh
uv run --no-project --python 3.12 python -c "from pathlib import Path; import secrets; s=Path('.env.example').read_text(encoding='utf-8'); s=s.replace('POSTGRES_PASSWORD=change-me','POSTGRES_PASSWORD='+secrets.token_hex(16)).replace('JWT_SECRET_KEY=','JWT_SECRET_KEY='+secrets.token_hex(32)); Path('.env').open('x',encoding='utf-8').write(s)"
```

The command deliberately refuses to overwrite an existing configuration.
</details>

<details>
<summary>Manual configuration</summary>

On Bash: `cp -n .env.example .env`.

On PowerShell: `if (-not (Test-Path .env)) { Copy-Item .env.example .env }`.

Edit `.env` to replace the example database password and set `JWT_SECRET_KEY` to a cryptographically random value. See [the verified setup guide](docs/readme-verification.md) for a complete Windows example.
</details>

Ensure the `data/audio` directory exists before starting Compose (`mkdir -p data/audio` in Bash or `New-Item -ItemType Directory -Force data/audio` in PowerShell).

### 3. Start the application

```sh
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
```

Compose starts PostgreSQL, runs migrations, launches FastAPI, and serves the React application through nginx. `db`, `backend` and `frontend` should be healthy; `migrate` should exit successfully.

| Service | Local address |
| --- | --- |
| Web application | [127.0.0.1:8080](http://127.0.0.1:8080) |
| REST API documentation (Swagger) | [127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |
| Proxied health check | [127.0.0.1:8080/health](http://127.0.0.1:8080/health) |

### 4. Catalog importer

Audio files and model weights are deliberately not committed to Git. Prepare the locally licensed catalog using [the catalog guide](docs/import_tracks.md#download-the-pinned-set), then import the manifest into PostgreSQL:

```sh
docker compose --profile import run --build --rm import-tracks
```

The pinned catalog contains 250 CC BY 4.0 tracks. The importer reports imported and skipped IDs, errors, and (when requested) cover updates. Import is idempotent. Register at `/register`, sign in, and start exploring.

> For an existing installation, retain the database volume. See [release and upgrade instructions](docs/release.md) for backups and the PostgreSQL Bookworm-to-Trixie collation maintenance. Do not use `docker compose down -v` unless you intend to delete the database. Configure `FRONTEND_ORIGIN` and `BACKEND_TRUSTED_HOSTS` for a reverse proxy; set an HTTPS frontend origin when TLS terminates before the backend.

## Architecture

The project uses a modular monolith for the core API, with an isolated optional inference service and an offline embedding pipeline. The frontend and backend communicate through a versioned REST API.

```mermaid
flowchart LR
    U[Listener] --> W["React + TypeScript"]
    W --> N[nginx]
    N --> A[FastAPI]
    A --> D[("PostgreSQL 17 + pgvector")]
    A --> M["Read-only audio & artwork"]
    A -. optional text inference .-> T[Private CLAP service]
    M --> E[Offline encoder / importer]
    E --> D
```

### Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, nginx |
| Backend | Python 3.12, FastAPI, Pydantic, SQLAlchemy 2.x, Alembic |
| Data | PostgreSQL 17, pgvector; local read-only media volumes |
| AI | CLAP, PyTorch; separate CPU inference service and offline encoder |
| Authentication | JWT access tokens, rotating HttpOnly refresh cookies, Argon2 |
| Testing | pytest, httpx, Vitest, Chromium end-to-end checks |
| Infrastructure | Docker, Docker Compose, GitHub Actions |
| API contract | OpenAPI 3.1 |

Local development versions are pinned: Python 3.12.16, uv 0.14.0, Node.js 24.22.1 and npm 11.19.1. Use the committed `uv.lock`, `backend/uv.lock`, `ml/uv.lock` and `frontend/package-lock.json` with `uv sync --locked` and `npm ci`.

### Repository layout

```text
mini-spotify/
├── backend/       # API, business logic, database migrations, tests
├── frontend/      # React application and player
├── ml/            # CLAP embeddings, importer and evaluation
├── scripts/       # Catalog import and maintenance
├── data/          # Track metadata, artwork and local audio directory
├── docs/          # OpenAPI contracts, architecture, verification and screenshots
├── .github/       # CI workflows and contribution templates
├── compose.yaml   # Local service orchestration
└── .env.example   # Configuration template without secrets
```

## Optional AI discovery

Classic recommendations remain available without any model runtime: Popular ranks listening completions over the last seven days; Similar uses public playlist co-occurrence. These classic rankings and optional AI features share the Music DNA workspace; the listening portrait itself works without an AI model.

| Capability | How it works |
| --- | --- |
| Similar by sound | Cosine similarity over versioned 512-dimensional CLAP audio embeddings stored in pgvector |
| For You | Heuristic personalization from favorites, playlists and listening history, with popularity fallback and diversity selection |
| Search by description | A private text inference service encodes an English query into the same embedding space and retrieves nearby tracks |

AI is **disabled by default**. Follow [the ML guide](ml/README.md) to encode the catalog and [the operations guide](docs/ai-discovery-operations.md) to validate, import and activate an immutable embedding release before enabling it.

For AI Similar and For You, set `AI_DISCOVERY_ENABLED=true` in `.env` and recreate the backend. The frontend's `/recommendations` (Music DNA) route uses the backend capabilities endpoint; the previous `/discover` URL redirects there. No frontend AI build flags are required.

For experimental text search only, prepare the pinned model cache and start the private service:

```sh
docker compose --profile ai run --rm ml-text music-discovery download-model
docker compose --profile ai up --build -d --wait ml-text
```

Then set `AI_SEARCH_ENABLED=true` and `AI_TEXT_INFERENCE_URL=http://ml-text:8090` and recreate the backend. The ML service has no published host port; after the model cache is prepared it can run with `ML_OFFLINE=true`.

> **Evaluation status:** Functional AI integration has been verified, but retrieval relevance and personalization quality have not been independently evaluated with held-out histories and labels. Text search is experimental and remains off by default. See [ML evaluation](docs/ml-evaluation.md), [checkpoint audit](docs/clap-checkpoint-audit.md), and the [AI OpenAPI contract](docs/ai-openapi.yaml).

## Development and testing

GitHub Actions runs six jobs covering the frontend, backend, catalog importer, ML, and Compose service/database integration. CI includes linting, types, unit and PostgreSQL integration tests, migrations, authenticated streaming, and database persistence checks. The application also has browser-based functional checks with a real API and database.

```sh
# Frontend (run from frontend/)
npm ci
npm run lint
npm run typecheck
npm test
npm run build

# Backend (run from backend/, with a dedicated test database)
uv sync --locked
uv run --locked pytest

# Catalog tooling (run from repository root)
uv sync --locked
uv run --locked ruff check backend scripts tests
```

Use a dedicated test database, not an existing personal or production volume. See [backend local development](docs/backend_local_development.md), [frontend architecture](docs/frontend-architecture.md), and [end-to-end verification](docs/e2e-verification.md) for setup and test context.

### Documentation and contracts

| Area | Reference |
| --- | --- |
| REST API | [Core OpenAPI](docs/openapi.yaml) · [AI extension](docs/ai-openapi.yaml) |
| Playback and history | [Audio storage](docs/audio-storage.md) · [Listening events](docs/listening-events.md) |
| Collections and auth | [Playlists & favorites API](docs/playlists-api.md) · [Session concurrency](frontend/auth-concurrency.md) |
| Recommendations | [Ranking rules](docs/recommendations.md) · [AI operations](docs/ai-discovery-operations.md) |
| Release | [Readiness report](docs/release-readiness.md) · [Deployment and handoff](docs/release.md) |

The current release candidate includes the core application and optional AI stack. Passing CI establishes functional integration; remaining external acceptance, independent model evaluation and production security approval are separate milestones.

## Contributing

Development is organized through short-lived branches, GitHub Issues, peer review and Pull Requests. Follow [CONTRIBUTING.md](CONTRIBUTING.md), pass CI, and use squash-merge after approval. Track work in [Issues](https://github.com/Spotifiksiki/mini-spotify/issues) and the [team project board](https://github.com/orgs/Spotifiksiki/projects/1/views/1).

## Media and licensing

The project retains track and artwork attribution. Use media only under the respective source-declared licenses; consult [the catalog guide](docs/import_tracks.md), [track manifest](data/tracks.json), and [artwork manifest](data/covers/manifest.json). The source-code license will be defined separately in a `LICENSE` file; do not assume the code is licensed for reuse until then.

Mini-Spotify is an independent project and is not affiliated with Spotify.

<div align="center">

Built and maintained by <a href="https://github.com/Spotifiksiki"><strong>Spotifiksiki</strong></a>.

</div>
