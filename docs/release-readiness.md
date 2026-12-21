# Release readiness — 20 December 2026

History/profile and the AI integrations are on main at `1e49c3199ab0` through
#103/#104. This release work is prepared on `release/final-readiness` for review;
it does not merge, approve, close Issues or publish a production release.
The image bundle records its exact source revision and image IDs in `manifest.json`.
Build/run instructions are in [release.md](release.md).
Review PR: [#105](https://github.com/Spotifiksiki/mini-spotify/pull/105).
The first full [CI run](https://github.com/Spotifiksiki/mini-spotify/actions/runs/50655694340) passed all six jobs; final HEAD checks remain authoritative.

## Dependency remediation

- PyTorch CPU 2.9.1 → 2.13.0; Transformers 4.57.6 → 5.10.4;
  Hugging Face Hub 0.36.0 → 1.33.0; root/ML pytest 8.4.2 → 9.0.3.
- All locks were resolved by uv. The isolated hatchling build environment and
  its transitive requirements are pinned too; wheel timestamps use SOURCE_DATE_EPOCH. The withdrawn Transformers 5.10.0 release is
  excluded. CLAP callers now read the projected `pooler_output` returned by v5;
  two regression tests cover audio/text. The checkpoint audit handles v5 sets.
- Python 3.12.16 and uv 0.14.0 are pinned by digest. pip and uv are removed from
  delivered runtime images; uv remains in the separate build/test stages.
- nginx 1.30.9 and explicit patched Alpine busybox/zlib packages replace the
  vulnerable frontend base. PostgreSQL stays 17.12 with pgvector 0.8.7, using the
  current Debian Trixie base and gosu 1.20 rebuilt with Go 1.27.5 / x/sys 0.44.0.
- Fresh pip-audit of all resolved packages in the three Python locks: **0 known
  findings**. npm audit: **0 findings**. These checks do not imply zero OS CVEs.

Local Trivy 0.77.0 scans download the vulnerability database and inspect images
locally with `--offline-scan`; no SBOM was uploaded. Docker Scout was blocked by
automatic approval review because it could transmit image information externally.
No advisories were ignored or manually dismissed.

| Runtime image | Critical | High | Medium | Low | Unknown | With an available fix |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Frontend | 0 | 0 | 0 | 0 | 0 | 0 |
| Backend | 0 | 51 | 72 | 68 | 11 | 0 |
| ML text | 0 | 51 | 72 | 68 | 11 | 0 |
| PostgreSQL / pgvector | 1 | 73 | 167 | 150 | 14 | 0 |

These are package/CVE entries, not independently confirmed reachable attacks.
The remaining critical is `CVE-2026-6653` in Debian libxml2; the
[Debian tracker](https://security-tracker.debian.org/tracker/CVE-2026-6653)
does not provide a stable-release fix. Its presence is retained in the report;
production security clearance is **not established**. The DB port is bound to
loopback, but that is not a vulnerability fix. All findings and scanner IDs are
in [security.json](release-evidence/security.json). Review upstream updates and
the actual deployment before production enablement. Main's Dependabot alerts
can remain open until this PR is merged and rescanned.

## Verified behavior

| Check | Result |
| --- | --- |
| Frontend | lint, typecheck, 2 auth validation tests, 309 Vitest, production build; npm audit 0 |
| Backend | 380 passed on Linux with real PostgreSQL |
| Catalog/release | 56 passed; 6 intentional SQLite variants skipped, with their constraint/concurrency cases exercised on PostgreSQL |
| ML | 28 passed, including concurrent pgvector imports and v5 CLAP regressions |
| Migrations | one head `71e8a4c620d9`; upgrade and Alembic schema check passed |
| OpenAPI | 27 operations matched runtime; 22 real request/response validations in AI-on and AI-off modes; mandatory contract unchanged |
| Real catalog | 250 tracks imported; repeat import inserted 0; 250 vectors imported; repeat inserted 0 |
| Chromium E2E | registration, login, account switch, history 20+1, profile/F5, real MP3/events, player, Popular, Similar, playlist CRUD/order/visibility, favorites, foreign permissions and 320/768/1440 layouts |
| Optional AI E2E | real For You, Similar and experimental Search returned 20 cards each; queue/playback/attribution worked; defaults restored to AI/Search off |

The PostgreSQL base upgrade used an existing populated volume. All rows in its
11 public tables matched before and after the upgrade, and after restoring the
pre-upgrade pg_dump into another database. Collation changed 2.36 → 2.41;
REINDEX preceded refreshing the recorded collation. Existing deployments must
follow the maintenance instructions in [release.md](release.md). Fresh volumes
initialize with the current collation. Evidence: [upgrade](release-evidence/db-upgrade.json),
[restore](release-evidence/db-restore.json).

The stable-stack load run used five concurrent user flows for 60.22 seconds:
2,743 HTTP requests, 45.5 requests/s, zero failed requests or incomplete flows.
p95: catalog 49.7 ms, signed audio URL 45.2 ms, real 64 KiB Range 44.1 ms;
login 381.1 ms and registration 1,382.5 ms (only five samples each). This is a
local functional load check, not a capacity/SLA claim. Docker Desktop 29.7.2
on Windows/WSL2 provided 12 CPUs and 15.54 GiB RAM, without per-container limits;
see [environment](release-evidence/environment.json) and
[raw load samples](release-evidence/development-load.txt). A first attempt during
container recreation failed and was discarded as an invalid setup run.
### Final packaged candidate

The candidate was built from clean commit `2cd40a6bac8f9c0d42aca6d6a5d508a9f11c2b0b`;
subsequent commits only record the final verification. Its full six-job
[CI run](https://github.com/Spotifiksiki/mini-spotify/actions/runs/50656674778) passed.
The 554,010,410-byte `images.tar.gz` and 1,689,429,422-byte support ZIP were
verified; the manifest covers 557 files. The gzip archive was loaded, and a new
Compose project started with `--no-build`. Track and vector imports each
inserted 250, then 0 on repetition.

Fresh Chromium core/collections checks and full HTTP E2E passed on these exact
images. The separately packaged audio AI UI returned 20 For You and 20 Similar
cards; experimental Search was hidden. Core defaults were restored afterwards.
An isolated five-user 60.18-second run completed 2,650 HTTP requests at 44.0/s
with zero failed requests or incomplete flows. p95: catalog 52.8 ms, signed audio
URL 49.4 ms, real Range 56.4 ms, login 475.7 ms and registration 1,224.2 ms.
The last two have only five samples each. A preceding packaged run concurrent
with browser checks also passed; the isolated run is the reported final measure.

After restarting DB/backend/frontend, all rows in all 11 public tables matched.
The same access token still read its private playlist, favorite and history.
The six exact candidate images were rescanned with `--network none`, cached CVE
data and Docker-only image lookup: no fixable findings remained; the unresolved
OS findings listed above remain. Evidence, exact image IDs, all asset SHA-256
values, runtime/CPU/RAM samples and browser results are in
[handoff.json](release-evidence/handoff.json) and
[packaged-load.txt](release-evidence/packaged-load.txt).

### Asset delivery update ? 21 December 2026

The [draft prerelease](https://github.com/Spotifiksiki/mini-spotify/releases)
`v0.1.0-rc.1` targets the verified candidate commit and remains unpublished.
The user explicitly authorized all three prepared payloads. `manifest.json`
was uploaded and its server SHA-256 matched. The 554 MB image archive and
1.69 GB support ZIP remain local: repeated gh uploads returned EOF; a canonical
curl POST was reset after 61 seconds and about 39.6 MiB sent. No complete large
asset was accepted. This is a delivery blocker, not pending permission or a
failed application test. Its underlying network cause is not established.

The exact immutable files and checksums remain available in the preparation
workspace, with a verify-only/resume helper at
`.audit/release-final/upload-approved-assets.ps1`. Finish attaching the two
missing assets using a connection that completes the transfer, then compare
server sizes/digests with [handoff.json](release-evidence/handoff.json). The
helper checks local hashes, requires the existing draft and exact target commit,
skips matching uploaded assets and never overwrites a different asset. It does
not publish the draft, merge PRs or close Issues.

## ML evidence and limits

All 250 real MP3s were re-encoded in a separate directory by the patched runtime:
250 successes, no errors, 674.37 seconds on CPU. Existing artifacts were retained.
Maximum component delta was `3.725290298461914e-08`, minimum old/new cosine
`0.9999998807907104`; all vectors were finite/unit length. Top-10 sets matched
for all 250 sources; ordering changed in two near-tied lists. See
[runtime compatibility](release-evidence/runtime-compatibility.json).

The pinned model revision remains `a0b4534a14f58e20944452dff00a22a06ce629d1`.
Every named parameter matched the local checkpoint exactly; no missing,
unexpected or mismatched keys were reported. The diagnostic 30-track run took
29.28 seconds. Text projection pairwise cosine p50 was **0.99930656**: the
previous text-collapse finding remains unresolved. This diagnostic is not
human relevance evaluation. See [checkpoint audit](release-evidence/checkpoint-audit.json).

The fixed-catalog baseline evaluation was repeated on the 250 validated
published vectors. Top-10 catalog coverage: CLAP 0.592, CLAP+MMR 0.616,
genre 0.224, metadata 0.556. Intra-list diversity: CLAP 0.0077187,
CLAP+MMR 0.0080326, genre 0.0399367, metadata 0.0388786. Higher coverage alone
does not establish useful recommendations. See [evaluation](release-evidence/ml-evaluation.json).

Precision/NDCG and personalization quality remain **NOT EVALUATED**: there are
no complete independent labels or real held-out histories. Real popularity and
public-playlist snapshots for those baselines were not provided. Synthetic
functional-test events were not used as relevance evidence. AI Search stays
experimental and disabled by default; optional AI cannot block core acceptance.

## Work requiring other participants

| Issue | Required evidence / participant |
| --- | --- |
| #53 | Independent relevance labels, real held-out histories and another participant's code review |
| #54 | Curator confirmation of the free AI track and accepted scope |
| #59 | Record of the actual intermediate team demonstration and agreed feedback |
| #62 | Curator's official acceptance set and dated control-run acceptance |
| #64 | Independent clean-machine image handoff and official acceptance run |
| #65 | The other team's supplied image, authorized HTTP-check boundaries and curator submission process |
| #66 | Another participant's README-only launch; production risk review for remaining upstream OS advisories |
| #67 | Team rehearsal, final 15–20 minute demonstration and signed-off retrospective |

The [demo/handoff checklist](release-handoff.md) provides the prepared agenda,
offline fallback and evidence fields. Meetings, reviews and curator decisions
are not marked complete on behalf of people who have not supplied them.

## Reproducibility and evidence

Base digests, lockfiles, model revision, catalog checksums, image IDs and the
source revision are fixed. `scripts/release.py` requires a clean commit, builds
Linux/amd64 runtime images, exports `images.tar.gz`, copies the real licensed
catalog/vectors and writes a SHA-256 manifest. It also supplies an optional AI
UI image with Search disabled. Integrity/tampering/path traversal are tested.
No byte-identical independent rebuild or publisher signature is claimed.

Detailed local logs and E2E screenshots remain in `.audit/release-final/`;
credentials, backups, weights, images and media are excluded from Git. Selected
machine-readable results are committed under `docs/release-evidence/`. GitHub
PR checks are authoritative for the published HEAD. Graphify was queried for
dependencies; the older graph had no matching ML nodes and supplied no release
evidence. Ponytail guided reuse of existing tests, clients and services.
