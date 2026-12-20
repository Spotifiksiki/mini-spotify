# Integration readiness, 20 December 2026

The integrations are prepared for independent review; they have not been merged
into main. Both PRs target **main**, rather than an intermediate feature branch.

| Order | PR and published branch | Original source | Included work |
| --- | --- | --- | --- |
| 1 | [#103](https://github.com/Spotifiksiki/mini-spotify/pull/103), `integration/listening-to-main` | `feat/58-listening-events` at `cb9c53b` | #87 history, #92 profile, all existing core features |
| 2 | [#104](https://github.com/Spotifiksiki/mini-spotify/pull/104), `integration/ai-to-main` | `feat/53-ai-discovery-integration` at `c360bd4` | #95 pgvector/AI Similar, #96 For You, #98 AI UI/Search, #99 evaluation |

Main at `9fbcd74` is the integration baseline. New integration branches preserve
the original source refs. All six original PR HEADs are ancestors of their
integration branches. The AI integration also includes the history/profile
integration, resolving their shared navigation before review.

Merge #103 first, then refresh #104 against main and recheck its CI if the base
changes. A previous PR being marked merged into a feature branch did not mean
its functionality was available on main. No PR merge, approve, issue closure or
push to main was performed by the preparation agent.

## Preserved behavior and fixes

Both integrations retain registration/login, refresh/logout/session generation,
catalog search/genre/pagination, signed Range streaming, the global player and
queue, playlist CRUD/ordering/visibility, favorites, and mandatory Popular/Similar.
History and profile use protected routes and clear stale account data on account
changes while preserving data across token refresh.

Route, navbar, client and type conflicts were resolved by retaining both core
and extension operations. AI uses the existing TrackCard actions slot and
preference/history notifications. A duplicated navbar wrapping declaration was
removed. The implementation and pinned checkpoint were not replaced.

A real contract failure was found with AI disabled: the 503 body contained
`ai_unavailable`, but its declared core ApiError enum rejected that value.
The fix adds an AI-only AiUnavailableError schema to the three extension routes
and their YAML contract. The mandatory OpenAPI file remains byte-equivalent to
main. Three route/schema regression cases failed before the fix and pass after it.

## Verification

Fresh checks used the actual integration worktrees and separately built Compose
images, rather than the earlier assembled integration snapshot.

| Check | #103 core integration | #104 complete integration |
| --- | --- | --- |
| Frontend | lint, typecheck, 2 auth validation tests, 304 Vitest, production build | lint, typecheck, 2 auth validation tests, 309 Vitest, production build |
| Backend, Linux / real PostgreSQL | 361 passed | 380 passed, including 3 new unavailable-response regressions |
| Catalog importer tests | 54 passed, 6 intentional SQLite-only skips | 54 passed, 6 intentional SQLite-only skips |
| ML | 9 passed in CI | 26 passed in CI, including real concurrent pgvector import tests |
| Python lint | Ruff backend/scripts/tests passed | Ruff backend/scripts/tests and ML passed |
| npm audit | 0 findings | 0 findings; this does not audit Python/container dependencies |
| OpenAPI | 24 documented operations matched runtime; 19 real request/response validations | 27 operations; 22 real validations in each AI-on and AI-off mode |
| Alembic | one head `c0d3a47e1201`, no schema drift | one head `71e8a4c620d9`, no schema drift |
| CI | [current #103 checks](https://github.com/Spotifiksiki/mini-spotify/pull/103/checks) | [current #104 checks](https://github.com/Spotifiksiki/mini-spotify/pull/104/checks) |

The six intentional catalog skips are SQLite variants of checks also executed
against PostgreSQL: concurrent import and five database-constraint cases.
Backend and AI importer tests were run on dedicated test databases.

Both CI pipelines contain six jobs. The AI ML job now creates its own pgvector
database, applies the real backend migrations and runs the importer cases that
previously skipped without a database. Final PR checks are authoritative for
the published HEAD, including documentation-only follow-ups.

OpenAPI checks cover unique YAML keys and operationIds, local and cross-file
references, runtime methods/paths/statuses/parameters, and JSON Schema validation
of real auth, catalog, playback, collections, history and recommendation
requests/responses. The AI error modes were validated separately from success.

### Real browser and Compose checks

- Core Chromium E2E: navigation, profile/F5, history 20+1, Popular, real MP3,
  listening event creation and widths 320/768/1440.
- Collections E2E on both stacks: create, rename, two tracks, reorder, visibility,
  favorites, account switch, public read-only access, private 404, track removal
  and playlist deletion. HTTP checks cover 401/403/404/409/422, idempotent favorites
  and rejection of all foreign mutations.
- Classic Similar UI: actual nonempty results from a created public playlist.
- AI Chromium E2E with real CLAP/PostgreSQL: For You, AI Similar and experimental
  Search each returned 20 cards; attribution, queue, MP3 and responsive layout
  worked. These are functionality checks, not relevance measurements.
- AI-off E2E: the core still works, AI navigation is hidden and AI endpoints
  return the documented 503. The local AI deployment was returned to defaults.
- Both clean Compose setups imported 250 tracks; repeating the import inserted
  0. Real artifact import validated/inserted 250 vectors and repeating inserted
  0 with the same immutable active release.

### Populated database upgrade

The AI stack was first started on the core PostgreSQL 17.11 image and schema,
with 250 tracks/licenses, an account/session, a private playlist with two tracks,
a favorite and a completed event. A custom-format pg_dump was restored into a
separate database and verified before upgrading the original test volume.

The same volume was upgraded to PostgreSQL 17.12 / pgvector 0.8.7 and the AI
Alembic head. Counts and SHA-256 of every core row matched before and after:
`c39010e1b8ef9760ee48d051392509543371e044d09ad03ebe8bdc4a681a12ee`.
Login, private playlist, favorite and history still worked. No existing workspace
deployment or volume was deleted. This validates the tested local upgrade; it
does not replace backup/restore verification for another deployment.

## Limits and production review

AI Search is experimental and disabled by default. AI Discovery itself also
defaults off. For You weights remain heuristic. No independent labels or real
held-out histories were added: Precision/NDCG and personalization quality remain
**NOT EVALUATED**. Functional test events are not quality metrics. The checkpoint
audit's text-collapse finding is not declared solved; model weights and
published artifact vectors were not changed.

GitHub reports 18 open Dependabot alerts across manifests: 9 unique advisories
(10 high, 4 medium, 4 low alert entries). They concern pinned torch,
transformers and pytest dependencies inherited from main, not new integration
dependencies. Counts include duplicate manifest/lockfile entries. Frontend npm
audit being clean does not establish that the repository is vulnerability-free.
Production AI enablement requires applicability/security review and a compatible
patch strategy that is validated against the pinned model.

Relevant advisories:
[torch loading](https://github.com/advisories/GHSA-63cw-57p8-fm3p),
[transformers](https://github.com/advisories/GHSA-x9r9-c232-4q39),
[transformers](https://github.com/advisories/GHSA-xrqw-3rrv-vx5w),
[transformers](https://github.com/advisories/GHSA-fgcw-684q-jj6r),
[transformers](https://github.com/advisories/GHSA-29pf-2h5f-8g72),
[transformers](https://github.com/advisories/GHSA-69w3-r845-3855),
[torch](https://github.com/advisories/GHSA-rrmf-rvhw-rf47),
[torch](https://github.com/advisories/GHSA-qfhq-4f3w-5fph),
[pytest](https://github.com/advisories/GHSA-6w46-j5rx-g56g).

Cross-tab authentication requires Web Locks in a secure context; its fallback
coordinates one tab. See [authentication concurrency](../frontend/auth-concurrency.md).
Independent code review and the final green PR checks remain prerequisites
for merge. Functional integration readiness is not production security approval.

## Evidence and tools

PR descriptions link the CI runs and summarize the final HEAD checks. Detailed
local logs, OpenAPI validation JSON, migration snapshots, the verified test
backup, E2E harnesses and screenshots are retained under
`.audit/final-integration/` in the preparation workspace; credentials and backups
are excluded from Git. No media or weights were committed.

Graphify was used to trace shared session, route, player and collection
dependencies; actual git merges and fresh tests are the integration evidence.
Ponytail guided reuse of the existing client, generation and card interfaces.
