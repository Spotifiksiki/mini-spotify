from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    audio_root: Path = BASE_DIR.parent / "data" / "audio"
    covers_root: Path = BASE_DIR.parent / "data" / "covers"
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5433
    postgres_db: str = "mini_spotify"
    postgres_user: str = "spotify"
    postgres_password: SecretStr
    jwt_secret_key: SecretStr | None = None
    frontend_origin: str | None = None
    backend_trusted_hosts: str = "localhost,127.0.0.1,backend"
    ai_discovery_enabled: bool = False
    ai_search_enabled: bool = False
    ai_for_you_enabled: bool = True
    ai_favorite_weight: float = Field(default=3.0, ge=0)
    ai_playlist_weight: float = Field(default=2.0, ge=0)
    ai_completed_weight: float = Field(default=1.5, ge=0)
    ai_listened_weight: float = Field(default=0.5, ge=0)
    ai_skipped_weight: float = Field(default=1.0, ge=0)
    ai_half_life_days: float = Field(default=30.0, gt=0)
    ai_negative_lambda: float = Field(default=0.25, ge=0, le=1)
    ai_mmr_lambda: float = Field(default=0.85, ge=0, le=1)
    ai_text_inference_url: str | None = None

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
