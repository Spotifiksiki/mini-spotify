# Cross-team HTTP review for Issue 65

Status as of 2026-12-08 is **waiting for the opponent image and the authorized
review window**. Issue #64 has not provided the image or startup instructions.
No cross-team HTTP requests have been made and no opponent defects are claimed.
The local API regression suite is recorded separately in the catalog integration
verification document.

## Required handoff

Record the opponent image digest or archive checksum, startup instructions,
fixture/reset instructions, published OpenAPI version, permitted load profile,
start/end of the review window and the curator's reporting destination. Run the
image locally and use its published HTTP interface for this review.

## HTTP scenarios

Use two newly registered fixture accounts and the supplied test tracks.
Run individual requests sequentially unless the published load profile specifies
otherwise. Record exact request method/path, sanitized headers and body, status,
response headers and body. Replace tokens and passwords in shared evidence with
placeholders and explain how to obtain fresh credentials.

- Register/login, invalid or expired credentials and access without a token.
- Catalog paging boundaries, empty search/filter results, invalid track UUIDs
  and missing tracks. Check deterministic pagination and metadata attribution.
- Own/public/private playlists, other-account writes, favorites and listening
  history isolation against the supplied contract.
- Temporary audio URLs, wrong-track/changed/expired grants, repeated ranges,
  bounded/open-ended/suffix ranges and 416 headers using the known file size.
- Restart and request-failure behavior only within the published test window
  and allowed load profile.

## Defect record

For each finding record an ID, tested image digest, time, setup and fixture IDs,
minimal repeatable curl commands, expected behavior with a contract reference,
actual response, impact and reproducibility. Severity remains **unconfirmed**
until the curator confirms it. Keep a section for the curator's decision and a
link to any follow-up Issue for confirmed defects in our own application.

## Completion

The report is ready to submit after requests have been repeated on the supplied
image and evidence is attached. Curator confirmation and the published process
complete severity classification. Issue #65 stays open until those steps occur.
