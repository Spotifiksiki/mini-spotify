"""Compatibility imports for the CLI. Backend owns the catalog mappings."""
from pathlib import Path
import sys

# Support `python -m scripts.import_tracks` from a source checkout.
_backend = Path(__file__).resolve().parents[1] / "backend"
if _backend.is_dir() and str(_backend) not in sys.path:
    sys.path.insert(0, str(_backend))

from app.db.base import Base as CatalogBase  # noqa: E402,F401
from app.models.track import Track, TrackLicense  # noqa: E402,F401
