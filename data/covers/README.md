# Catalogue artwork

`default.svg` is the repository's original geometric CC0 placeholder.

25 artwork images serve 237 of the 250 catalogue tracks:

- 23 unchanged original images from the pinned Internet Archive releases,
  including the static one-frame `rfa004.gif` front cover for 11 ASUP tracks.
- 2 exact single/remix covers verified through Apple Music / iTunes metadata.
  The artist, remix title and duration match; the duration differences are
  3 and 34 milliseconds. These covers apply to individual track IDs, never
  to every recording in their shared Archive item.

`manifest.json` maps every track ID once, in 37 artwork groups for 36 Archive
source items. A source may have multiple track-specific artwork groups.
The static `track-artwork-overrides.json` pins the store metadata, image URL,
exact catalogue match and SHA-256 for reproducible collection. Store images
have no separate licence stated by the provider: the Archive audio licence
is not asserted for those images. Original Archive image provenance remains
separate. No image bytes are modified.

13 tracks from 12 source items retain the explicit placeholder because no
matching original image was verified. Waveforms, artist portraits and
artwork from other performers or different remixes are not substituted.
See [the Internet search report](../../docs/cover-search.md).

Regenerate with `python scripts/collect_covers.py` from the repository root.
The script downloads images only and never requests audio. It supports JPEG,
PNG, GIF and WebP. Serve this directory at `/covers` (the production backend
already does so).
