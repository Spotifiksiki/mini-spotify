# For You ranking (Issue #52)

`GET /api/v1/ai/recommendations/for-you` uses only the authenticated user's
favorites, own playlists, and listening events for their profile. The catalog
and aggregate seven-day popularity are shared data. No caller-supplied user ID
is accepted. Profiles are computed per request from the current active CLAP
release; a version switch cannot leave a stale saved profile.

The initial weights are heuristics, exposed as `AI_*` Backend settings, and
have not been learned or optimized. Favorite and own playlist membership are
durable signals with weights +3 and +2. Completed, listened, and skipped events
have weights +1.5, +0.5, and −1 respectively. Event weights decay exponentially
with a 30-day half-life. The service reads up to 2,000 events from the past
180 days, rejects future events, and caps each track's positive event weight
at 3 and skipped weight at 2. Current favorite and playlist contributions are
capped at 5 per track. This limits repeated actions without treating one early
skip as permanent dislike. `listen_ratio` is already reflected in the
Backend-validated event type; it is not multiplied in again.

Positive and negative CLAP vector sums are normalized separately. The user
profile is the normalized positive vector minus 0.25 times the normalized
negative vector. Without a positive vector, the endpoint uses cold start.

For the current small catalog, candidate generation loads at most 5,000 active
vectors and unions the top 160 by profile cosine, top 40 by seven-day completed
event count, and up to 20 neighbors of each of the three most recent positive
tracks. The resulting pool is capped at 240. The hybrid relevance score uses
normalized cosine, a direct penalty for previously skipped candidate tracks,
and log-normalized popularity. With skip evidence the weights are 0.75, 0.15,
and 0.10. Without skip evidence, the constant behavior term is omitted and
weights become 0.85 audio plus 0.15 popularity. A deterministic MMR pass with
lambda 0.85 reduces near-duplicates; equal scores use track UUID ascending.

This endpoint returns tracks and a strategy label, not a purported probability.
It does not automatically exclude previously played songs. With no positive
signals, cold start ranks by seven-day completed event count, then UUID; with
no events it ranks by UUID. If no active vectors exist, it returns an empty
list and `fallback_reason=no_embeddings`. These fallback choices are explicit
so the UI can explain them.

The implementation is exact and designed for the current 250-track catalog.
At larger scale, candidate generation and latency must be measured again
before lifting the 5,000-vector safeguard. Recommendation quality and MMR
effects are evaluated separately in Issue #53.

In the isolated local PostgreSQL test environment with 250 real vectors, a
20-item personalized request took 1,710 ms before vectorizing MMR and then
86.83, 84.89, and 102.36 ms across three requests after the change (median
86.83 ms). These are local service measurements, not end-to-end browser latency
or a production p95.
