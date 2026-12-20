# Demonstration and independent handoff

Use the candidate archive and source revision from `manifest.json`. Record the
participant, machine/OS, Docker/Compose versions, date, archive SHA-256, commands,
result and any defect link in the relevant Issue. Never paste `.env` or passwords.

## 18 minute rehearsal agenda

| Minutes | Demonstrate |
| --- | --- |
| 0–2 | Architecture, fixed release identity, health, defaults and remaining limitations |
| 2–5 | Register/login, search/filter/pagination, actual MP3/Range seeking and queue |
| 5–9 | Playlist create/edit/reorder, favorites, private/public access with another account |
| 9–12 | Completed listening event, history/profile, mandatory Popular and Similar |
| 12–14 | Optional audio AI/For You; explain unvalidated relevance and keep AI Search off |
| 14–16 | Restart/persistence, test/security report and reproducibility manifest |
| 16–18 | Retrospective, curator questions and explicit remaining decisions |

## Offline fallback

Preload `images.tar`, the licensed media and vectors before the meeting. Use
local Docker, the default core Compose file and two test accounts created on
that deployment. Core playback/recommendations need no Hugging Face/network.
If optional AI is unavailable, show its recorded diagnostics and limitations;
do not substitute mocked live results. Keep the prior archive and a verified
database backup; perform any restore on a separate volume first.

## Team completion record

- [ ] Independent README-only launch: participant/date/machine/result link.
- [ ] Curator AI-track decision and official acceptance-set link.
- [ ] Official control runs: revision/image, conditions, raw result and defect links.
- [ ] Independent ML judgments: annotators, frozen pool, complete labels and evaluation output.
- [ ] Other-team HTTP review: supplied image, permitted boundaries and submission receipt.
- [ ] Production owner review of unresolved upstream OS CVEs.
- [ ] Rehearsal and final meeting record, confirmed by participants.
- [ ] Retrospective agreement: integration succeeded; dependency upgrades preserved
  vectors; text relevance remains unproven; proposed follow-up is independent
  annotation and upstream security updates, with no additional frozen-core features.

These unchecked entries require real participant evidence; this document does
not assert that a meeting or independent acceptance has occurred.
