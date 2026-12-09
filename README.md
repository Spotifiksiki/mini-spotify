# Mini-Spotify

**Mini-Spotify** is a music streaming web application developed by **[Spotifiksiki](https://github.com/Spotifiksiki)**. The project brings music discovery, streaming, personal collections, and listening insights together in a single web application.

> **Status:** Active development. This repository is currently being initialized; the capabilities below describe the product scope, not completed functionality.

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
| Frontend | React, TypeScript, Vite |
| Audio storage | Local volume or S3-compatible storage (decision pending) |
| Testing | pytest, httpx; frontend testing tools to be selected |
| Infrastructure | Docker, Docker Compose |
| CI | GitHub Actions |
| API contract | OpenAPI 3.1 |

Dependency versions will be pinned in lockfiles as the applications are initialized.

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

The planned monorepo layout is:

```text
mini-spotify/
├── scripts/                  # Data import and maintenance scripts
├── data/                     # Dataset metadata and documentation
├── backend/                  # API, domain logic, migrations, tests
├── frontend/                 # Web application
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
| Python | 3.12.15 |
| uv | 0.13.5 |
| Node.js | 24.22.1 |
| npm | 11.19.1 |

PostgreSQL 17.11 runs in Docker and does not need to be installed locally.

## Getting started

Docker Compose starts PostgreSQL, applies backend and catalog migrations, starts FastAPI and serves the built React application with nginx. The optional `import-tracks` service imports the pinned catalog into the same database.

For the first launch, create a local environment file:

```bash
cp .env.example .env
```

On Windows Command Prompt, use `copy .env.example .env`.

Keep an existing `.env`; do not overwrite it. Set `POSTGRES_PASSWORD` to your local password before the first database initialization. Changing it later in `.env` does not update the password stored in an existing database volume. Generate `JWT_SECRET_KEY` with `openssl rand -hex 32` and put the result in `.env`; Backend refuses to start with a missing or short key. Set `FRONTEND_ORIGIN` and `BACKEND_TRUSTED_HOSTS` to the public origin and allowed hostnames when deploying behind a reverse proxy. Use an `https://` frontend origin when TLS terminates before Backend so refresh cookies are marked Secure.

```bash
mkdir -p data/audio
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
```

Create `data/audio` before starting Compose so downloaded files remain writable by your account on Linux. Backend mounts this directory read-only; download the catalog and run the importer using the instructions below.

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

Stop the services with `docker compose down`. This preserves database data. `docker compose down -v` also deletes the database volume and its contents.

## Continuous integration

GitHub Actions runs on pull requests and pushes to `main`. It checks frontend lint,
types, tests and build, runs Ruff and pytest with PostgreSQL, and verifies Compose
configuration, migrations, database persistence, authentication and repeated catalog
imports using fixture files. It also checks the React entry point at `/login` and
the proxied JSON response at `/health` before and after recreating the backend.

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

- [ ] Initialize backend, frontend, database, and local development environment.
- [ ] Implement account management and the searchable music catalog.
- [ ] Deliver authenticated audio streaming and a persistent web player.
- [ ] Add playlists, favorites, and listening history.
- [ ] Implement popular and similar-track recommendations.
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
