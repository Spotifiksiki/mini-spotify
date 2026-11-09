# Contributing to Mini-Spotify

Thanks for contributing to **Mini-Spotify**, a music streaming platform developed by [Spotifiksiki](https://github.com/Spotifiksiki).

This document explains how we plan, implement, review, and merge changes. The same rules apply to all contributors, including maintainers.

> **Current setup:** The repository is being initialized. Development commands and automated checks will be documented when the corresponding applications and CI workflows are added. Do not assume that commands described as planned are available yet.

## 1. Before you begin

1. Make sure you have the required repository permissions.
2. Read the [README](README.md) to understand the product scope and planned architecture.
3. Find or create a GitHub Issue before starting a substantial change.
4. Agree on the acceptance criteria and any API or database changes before implementation.
5. Prefer small, independent contributions that can be reviewed and tested easily.

We use a **single monorepo** with a modular FastAPI backend and a React/TypeScript frontend. Code ownership is shared: no folder belongs exclusively to one developer.

## 2. Issues and project planning

Use the appropriate Issue template:

- **Task:** a scoped implementation or maintenance item.
- **Feature request:** a proposed product capability or change in behavior.
- **Bug report:** a reproducible defect in existing behavior.

Each implementation Issue should include:

- A clear problem statement and expected outcome.
- Concrete acceptance criteria, preferably verifiable by tests.
- Dependencies, constraints, or relevant API contracts.
- An assignee before work starts, when applicable.

A useful task should normally fit into **1–3 days**. Split larger work into smaller Issues. Move work through the project board as it progresses.

## 3. Branching strategy

We use **GitHub Flow**. The default branch, `main`, should always contain reviewed, integrated work.

**Create a new branch for each Issue.** Do not keep permanent personal branches such as `john` or `anna`.

| Change | Branch naming | Example |
| --- | --- | --- |
| New functionality | `feature/<issue>-<description>` | `feature/24-track-search` |
| Bug fix | `fix/<issue>-<description>` | `fix/41-audio-range` |
| Documentation | `docs/<description>` | `docs/api-conventions` |
| Tests | `test/<description>` | `test/playlist-permissions` |
| Maintenance or tooling | `chore/<description>` | `chore/python-tooling` |
| CI configuration | `ci/<description>` | `ci/backend-checks` |

Use lowercase English names with hyphens. Reference an Issue number when there is one.

### Working with Git

```bash
git clone https://github.com/Spotifiksiki/mini-spotify.git
cd mini-spotify

git switch main
git pull --ff-only origin main
git switch -c feature/24-track-search
```

After making changes:

```bash
git add <changed-files>
git commit -m "feat(catalog): add track search"
git push -u origin feature/24-track-search
```

Prefer staging the files relevant to your task rather than blindly staging unrelated changes. Open a Pull Request from your branch into `main`.

When `main` changes while you are working, update your branch and resolve any conflicts **in your branch**, never directly in `main`.

## 4. Commit messages

Use a consistent form inspired by Conventional Commits:

```text
<type>(<scope>): <short imperative description>
```

Common types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`, `perf`.

Examples:

```text
feat(catalog): add title and artist search
fix(streaming): return 416 for unsatisfiable ranges
test(playlists): cover private playlist access
ci(backend): add Python lint job
docs(api): clarify playback event payloads
```

Write commit titles in English. Avoid vague messages such as `update`, `fix stuff`, or `final`.

## 5. Pull Requests

Each Pull Request should:

1. Address one coherent change; aim for **approximately 400 changed lines or fewer**, where practical (generated files and lockfiles are exceptions).
2. Use a clear English title that summarizes the change.
3. Link the relevant Issue (for example, `Closes #24` when the PR fully resolves it).
4. Explain **what** changed, **why**, and **how to verify it**.
5. Describe API changes, migrations, environment variables, or compatibility implications.
6. Include screenshots or short recordings when changing visible UI behavior.
7. Include relevant tests, or explain clearly why tests are not applicable yet.
8. Pass the automated checks once CI is available.

Draft Pull Requests are encouraged for early feedback, but they must be marked ready for review before merging.

**Never push directly to `main`.** The repository ruleset requires a Pull Request and at least one approving review. Only **squash merges** are allowed.

### Review expectations

- At least one other contributor must approve the Pull Request.
- The author cannot approve their own changes.
- Resolve review threads and requested changes before merging.
- Any new push after approval invalidates previous approvals under the current ruleset.
- Review for behavior, security, tests, readability, maintainability, and compatibility with agreed contracts.
- Reviewers should suggest concrete improvements and explain the reasoning behind requests.

Do not use force push on `main` and do not bypass branch protection rules.

**Initial team setup:** Until another contributor has repository access, PRs may remain open awaiting independent approval. This is intentional; do not weaken the ruleset to merge the initial templates.

## 6. Quality standards

- **Language:** use English for source code, identifiers, code comments, API schemas, commit messages, and PR titles. Technical documentation, GitHub Issues, PR descriptions, and code reviews may be written in Russian or English. Public-facing documentation, including README.md, should be maintained in English.
- **Formatting and linting:** follow the formatter/linter configured for each application once initialized (planned: Ruff for Python, ESLint for frontend).
- **Testing:** cover behavior, failures, authorization boundaries, and regressions. Prefer deterministic tests.
- **Types:** use Python type hints and TypeScript types where appropriate.
- **Dependencies:** use `uv` for the backend and `npm` for the frontend, and commit their lockfiles (`uv.lock`, `package-lock.json`).
  - Install exactly what the lockfile pins: `uv sync --locked` and `npm ci`.
  - Change a lockfile only together with its manifest (`pyproject.toml`, `package.json`) in the same PR, and never edit it by hand.
  - Do not upgrade dependencies without explaining the reason.
- **Line endings:** text files are stored with LF, enforced by `.gitattributes`.
- **Configuration:** keep credentials out of Git. Commit example variable names to `.env.example`, never real passwords or tokens.
- **Documentation:** update the README, API contract, and development docs when behavior or setup changes.

### API and data changes

- Discuss changes to public API endpoints and response formats before implementation. Keep the OpenAPI contract aligned with the code.
- Document and review database schema changes. Once Alembic is initialized, all schema changes must use migrations.
- Keep seed data and import processes reproducible.
- Verify authorization and object-level permissions for every user-owned resource.
- For audio streaming, test HTTP Range handling including full responses (`200`), partial content (`206`), and unsatisfiable ranges (`416`).
- Keep core recommendation outputs deterministic where required by the API contract; experimental ranking methods should not silently alter existing behavior.

## 7. Security and licensed media

- Never commit passwords, API keys, `.env` secrets, private user information, or production database exports.
- Validate user-supplied input and avoid exposing other users' private playlists or listening history.
- Do not add audio files or cover artwork unless the project is allowed to redistribute them; preserve required attribution and license metadata.
- Do not publish exploit details or sensitive credentials in public Issues. Contact repository maintainers privately about security-sensitive findings.

## 8. Definition of Done

An Issue can be marked **Done** when:

- [ ] Its agreed acceptance criteria are met.
- [ ] Relevant tests have been added or updated, when applicable.
- [ ] Documentation and API contracts are accurate.
- [ ] CI is green, when configured.
- [ ] At least one other contributor has approved the PR.
- [ ] All review discussions are resolved.
- [ ] Changes are squash-merged into `main` and the working branch is deleted.

If a check cannot yet be satisfied because project infrastructure is still being set up, state that explicitly in the Pull Request.
