from pathlib import Path

from pydantic import SecretStr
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

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
