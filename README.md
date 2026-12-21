# Mini-Spotify

**Mini-Spotify** is a music streaming web application developed by **[Spotifiksiki](https://github.com/Spotifiksiki)**. The project brings music discovery, streaming, personal collections, and listening insights together in a single web application.

> **Status:** History/profile and the optional AI stack are integrated into `main` through #103 and #104. The final release candidate, reproducible image bundle and remaining external acceptance steps are described in the [release readiness report](docs/release-readiness.md) and [handoff instructions](docs/release.md). AI Search remains experimental and disabled by default; recommendation relevance has not been independently validated.

## Product capabilities

- **Accounts and security** - registration, authentication, user profiles, and authorization.
- **Music catalog** - browse tracks, search by title or artist, filter by genre, and explore track metadata.
- **Audio playback** - streaming with HTTP Range support, seeking, volume control, and a persistent playback queue.
- **Playlists** - create and manage ordered collections, with public and private visibility.
- **Favorites** - save tracks to a personal library.
- **Listening history** - track playback events and revisit recently played music.
- **Recommendations** - discover popular and related tracks using reproducible ranking rules.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic |
| Database | PostgreSQL 17, SQLAlchemy 2.x, Alembic |
| Optional AI | CLAP, PyTorch, pgvector; isolated CPU text service |
| Frontend | React, TypeScript, Vite |
| Audio storage | Local read-only media volumes |
| Testing | pytest, httpx, Vitest; Chromium E2E with a real API and PostgreSQL |
| Infrastructure | Docker, Docker Compose |
| CI | GitHub Actions |
| API contract | OpenAPI 3.1 |

Dependency versions are recorded in `uv.lock`, `backend/uv.lock`, `ml/uv.lock`
and `frontend/package-lock.json`. Use `uv sync --locked` and `npm ci`.

Dependency remediation, container scan results and verification limits are
recorded in the [release report](docs/release-readiness.md).
Passing CI establishes functional integration, not production security approval.

For an existing PostgreSQL volume, follow the backup and collation/REINDEX
maintenance steps in [the release instructions](docs/release.md) before upgrading
the DB base from Bookworm to Trixie. A fresh installation needs no such maintenance.

## Architecture

The platform follows a **modular monolith** architecture, keeping the API and domain logic together while separating responsibilities into clearly defined modules.

```text
┌────────────────────────────────┐
│       Web client (React)       │
└───────────────┬────────────────┘
                │ HTTP / REST
                ▼
┌────────────────────────────────┐
│           FastAPI              │
│  Auth · Catalog · Playback     │
│  Playlists · History · Discover│
└──────────┬───────────┬─────────┘
           │           │
           ▼           ▼
   ┌─────────────┐  ┌─────────────────┐
   │ PostgreSQL  │  │  Audio storage  │
   └─────────────┘  └─────────────────┘
```

## Repository layout

The monorepo layout is:

```text
mini-spotify/
├── scripts/                  # Data import and maintenance scripts
├── data/                     # Dataset metadata and documentation
├── backend/                  # API, domain logic, migrations, tests
├── frontend/                 # Web application
├── ml/                       # Isolated offline CLAP pipeline and evaluation
├── docs/                     # API specification and technical decisions
├── .github/                  # Workflows and contribution templates
├── compose.yaml              # Local service orchestration
├── .env.example              # Example configuration without secrets
├── CONTRIBUTING.md           # Development and review conventions
└── README.md
```

## Requirements

| Tool | Version |
| --- | --- |
| Git | 2.40 or newer |
| Docker Engine | 29.9.2 |
| Docker Compose | 5.6.1 |

On Windows and macOS, Docker Desktop 4.96.2 or newer provides both Docker Engine and Docker Compose.

Local development outside Docker additionally requires:

| Tool | Version |
| --- | --- |
| Python | 3.12.16 |
| uv | 0.14.0 |
| Node.js | 24.22.1 |
| npm | 11.19.1 |

PostgreSQL 17 with pgvector runs in Docker and does not need to be installed locally.

## Getting started

Docker Compose starts PostgreSQL, applies backend and catalog migrations, starts FastAPI and serves the built React application with nginx. The optional `import-tracks` service imports the pinned catalog into the same database.

For a fresh clone, choose the instructions for your shell. Keep any existing `.env` and skip the file creation step. Create `data/audio` before starting Compose.

**Windows Command Prompt (CMD) with uv**

Run these commands from the repository root. The first command creates `.env` with a random database password and JWT key. It requires no OpenSSL and refuses to overwrite an existing file.

```cmd
uv run --no-project --python 3.12 python -c "from pathlib import Path; import secrets; s=Path('.env.example').read_text(encoding='utf-8'); s=s.replace('POSTGRES_PASSWORD=change-me','POSTGRES_PASSWORD='+secrets.token_hex(16)).replace('JWT_SECRET_KEY=','JWT_SECRET_KEY='+secrets.token_hex(32)); Path('.env').open('x',encoding='utf-8').write(s)"
if not exist data\audio mkdir data\audio
```

**Bash**

```bash
cp -n .env.example .env
mkdir -p data/audio
```

If you created `.env` with Bash, replace the example `POSTGRES_PASSWORD` in `.env` and set `JWT_SECRET_KEY` to the output of `openssl rand -hex 32`.

**Start the services in either shell**

Changing `POSTGRES_PASSWORD` in `.env` does not update the password stored in an existing database volume. Backend refuses to start with a missing or short JWT key.

When deploying behind a reverse proxy, set `FRONTEND_ORIGIN` and `BACKEND_TRUSTED_HOSTS` to the public origin and allowed hostnames. Use an `https://` frontend origin when TLS terminates before Backend so refresh cookies are marked Secure.

```sh
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
```

Creating `data/audio` before startup keeps it writable by your account on Linux. Backend mounts this directory read-only. Follow the [catalog importer instructions](#catalog-importer) to populate the empty database. See the [Windows verification report](docs/readme-verification.md) for a complete example.

The `db`, `backend` and `frontend` services should be healthy. The one-shot `migrate` service should exit with code 0 before backend starts.

- Open http://127.0.0.1:8080 in a browser. Opening or refreshing http://127.0.0.1:8080/login should load the React app.
- nginx forwards `/api/` requests to FastAPI with the original path. Check the proxy at http://127.0.0.1:8080/health and expect `{"status":"ok"}`.
- API documentation: http://127.0.0.1:8000/docs

To verify the proxy and recovery after the backend container is recreated:

```bash
curl -i http://127.0.0.1:8080/health
docker compose up -d --force-recreate --no-deps backend
curl -i http://127.0.0.1:8080/health
```

The health endpoint checks HTTP availability. Check the database connection and applied migration with `docker compose exec backend alembic current`, and view migration output with `docker compose logs migrate`.

The backend container connects to PostgreSQL at `db:5432`. A backend running directly in Python connects to the same database at `127.0.0.1:5433`. See the [local backend setup](docs/backend_local_development.md) for instructions.

The [playlists and favorites API guide](docs/playlists-api.md) documents access rules, request examples and the two-user HTTP smoke test.

## Using the application

Register at `/register`, then sign in at `/login`. Protected screens are:

| Route | Function |
| --- | --- |
| `/catalog` | Search, genre filtering, pagination, playback and queue |
| `/recommendations` | Seven-day Popular and Similar from public playlist co-occurrence |
| `/playlists` | Create playlists, edit visibility and ordered tracks, delete owned playlists |
| `/favorites` | Personal favorite tracks |
| `/history` | Personal listening history with pagination and playback updates |
| `/profile` | Current account's public profile fields |

Private playlists, favorites and listening history are user-isolated. Public
playlists can be read by other authenticated users but changed only by their
owner. Account changes invalidate outstanding requests and clear account data;
routine token refresh preserves the session generation. Cross-tab cookie
serialization requires Web Locks in a secure context; the fallback coordinates
one tab. See [authentication concurrency](frontend/auth-concurrency.md).

Audio files and model weights are not included in Git. Download the licensed
catalog before testing playback. The [offline CLAP guide](ml/README.md) describes
embedding generation and resume; it does not establish recommendation quality.

## Optional AI discovery

The AI integration adds pgvector storage, AI Similar, personalized For You and
the `/discover` screen. The mandatory Popular and Similar endpoints keep their
existing ranking rules. The backend does not load PyTorch or download a model.
The [AI contract](docs/ai-openapi.yaml) extends the
[mandatory OpenAPI contract](docs/openapi.yaml), which remains unchanged.

Core services start with `AI_DISCOVERY_ENABLED=false` and
`VITE_AI_DISCOVERY_ENABLED=false`. Before enabling AI, generate and validate
embeddings using [ml/README.md](ml/README.md), then import and activate an
immutable release using the [operations guide](docs/ai-discovery-operations.md).
Set `AI_DISCOVERY_ENABLED=true` and `VITE_AI_DISCOVERY_ENABLED=true` in the local
environment and rebuild backend/frontend to enable AI Similar and For You.
Keep `AI_SEARCH_ENABLED=false` for normal use.

Text search additionally requires the private `ml-text` service:

```bash
docker compose --profile ai up --build -d --wait ml-text
```

Only for an explicit experiment, set `AI_SEARCH_ENABLED=true` and
`AI_TEXT_INFERENCE_URL=http://ml-text:8090`, then rebuild backend/frontend.
The model service has no published host port. Keep `ML_OFFLINE=false` for the
first model download; reuse the model cache before enabling offline mode.
See the operations guide before upgrading an existing database; retain its
volume and verify a backup rather than reinitializing data.

For You uses heuristic weights. Model scores, coverage and diversity are not
proof of relevance. Precision/NDCG and personalization quality remain
**NOT EVALUATED** without independent labels and real held-out histories.
See the [evaluation report](docs/ml-evaluation.md) and
[checkpoint audit](docs/clap-checkpoint-audit.md); AI Search must stay
experimental until its quality is confirmed.

Stop the services with `docker compose down`. This preserves database data. `docker compose down -v` also deletes the database volume and its contents.

## Continuous integration

GitHub Actions runs on pull requests and pushes to `main`. It checks frontend lint,
types, tests and build, runs Ruff and pytest with PostgreSQL, and verifies Compose
configuration, migrations, database persistence, authentication and repeated catalog
imports using fixture files. It also checks the React entry point at `/login` and
the proxied JSON response at `/health` before and after recreating the backend.

The AI integration also runs the ML importer tests against a dedicated
pgvector database after applying the real backend migrations. This covers
concurrent imports, release activation and immutable published vectors.

Run Python lint locally from the repository root with Python 3.12 and uv:

```bash
uv run --locked ruff check backend scripts tests
```

## Development workflow

Development takes place in short-lived branches and is reviewed through Pull Requests:

1. Create or select a GitHub Issue with clear acceptance criteria.
2. Create a branch from `main`, for example `feature/24-track-search`.
3. Implement the change with appropriate tests and documentation.
4. Open a Pull Request referencing the Issue.
5. Obtain a peer review and pass CI checks before merging.
6. Squash-merge the change and delete the completed branch.

Commit messages follow a consistent, descriptive format:

```text
feat(catalog): add track search
fix(player): handle invalid audio ranges
test(api): cover playlist permissions
```

More detailed guidelines will be maintained in `CONTRIBUTING.md`.

## Roadmap

- [x] Initialize backend, frontend, database, and local development environment.
- [x] Implement account management and the searchable music catalog.
- [x] Deliver authenticated audio streaming and a persistent web player.
- [x] Add playlists, favorites, and listening history.
- [x] Implement popular and similar-track recommendations.
- [ ] Expand automated testing, observability, performance, and deployment documentation.

Development tasks and progress are managed through [GitHub Issues](https://github.com/Spotifiksiki/mini-spotify/issues) and [GitHub Projects](https://github.com/orgs/Spotifiksiki/projects/1/views/1).

## Media and licensing

Music and artwork must only be used according to their respective licenses. Attribution and license information are retained alongside media metadata. The source-code license will be defined separately in a `LICENSE` file; until then, do not assume the code is licensed for reuse.

## Maintainers

Built and maintained by **[Spotifiksiki](https://github.com/Spotifiksiki)**.

Contributions and technical discussions are managed through GitHub Issues and Pull Requests.

## Catalog importer

Download the pinned audio files as described in [the catalog guide](docs/import_tracks.md#download-the-pinned-set).
From the repository root, import the manifest into the same PostgreSQL database as the backend:

```sh
docker compose --profile import run --build --rm import-tracks
```

The importer waits for the backend migrations. Its JSON report lists imported tracks, skipped IDs and errors.
The pinned catalog contains 250 CC BY 4.0 tracks; audio files can be downloaded with the documented collector.
