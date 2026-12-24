# Catalogue artwork

`default.svg` is the repository's original geometric CC0 placeholder.

22 source-release images are stored here unchanged and serve 224 catalogue tracks.
`manifest.json` maps all 250 track IDs to their artwork, original image URL,
source item and source-declared licence. Artwork is displayed as a circular label
and a sleeve with CSS; the image files are not modified.

14 source releases (26 tracks) have no original image in the pinned metadata.
Their Archive thumbnails are waveform previews, not album covers, so those
tracks retain the explicit default placeholder. See
[`docs/vinyl-player-review.md`](../../docs/vinyl-player-review.md) for the list.

Regenerate with `python scripts/collect_covers.py` from the repository root.
The script downloads images only and never requests audio. Serve this directory
at `/covers` (the production backend already does so).
