# Integration readiness, 20 December 2026

This report follows two integration PRs targeting `main`:

1. `feat/58-listening-events`: restore the history and profile screens from
   #87 and #92, preserving the catalog, player, collections and classic
   recommendations already in `main`.
2. `feat/53-ai-discovery-integration`: integrate pgvector, AI Similar, For You,
   AI Discovery and evaluation from #95, #96, #98 and #99, after the first PR.

The baseline is `main` at `9fbcd74`. A PR marked merged into an intermediate
branch does not establish that its functionality has reached `main`.
Both integration PRs must target `main`; merging one is a separate maintainer
action. No integration PR has been merged by the preparation agent.

## Verification status

Fresh integration checks are in progress. Previous branch-level results are
not treated as proof for these integration commits. The final update will
record frontend/backend/ML tests, migration and OpenAPI checks, real API and
PostgreSQL E2E, and the CI links of both integration PRs.

AI Search remains experimental and disabled by default. Independent relevance
labels and real held-out listening histories are unavailable; Precision/NDCG
and personalization quality must remain NOT EVALUATED. Synthetic test events
may validate behavior but must not be reported as quality measurements.

Cross-tab authentication requires Web Locks in a secure context; the queue
fallback only coordinates one tab. See
[authentication concurrency](../frontend/auth-concurrency.md).
