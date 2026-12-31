"""Application configuration loaded from environment variables."""

import os
from urllib.parse import urlparse
from dotenv import load_dotenv

load_dotenv()


def _clean_origin(value: str) -> str:
    return value.strip().strip("'\"").rstrip("/").lower()


def _resolve_db_name(mongo_uri: str, explicit_name: str) -> str:
    if explicit_name.strip():
        return explicit_name.strip()
    if mongo_uri:
        parsed = urlparse(mongo_uri)
        path_name = (parsed.path or "").lstrip("/").split("?")[0].strip()
        if path_name:
            return path_name
    return "gymguard"


class Config:
    MONGO_URI: str = os.getenv("MONGO_URI", "").strip()
    MONGO_DB_NAME: str = _resolve_db_name(MONGO_URI, os.getenv("MONGO_DB_NAME", ""))
    ADMIN_PASSCODE: str = os.getenv("ADMIN_PASSCODE", "").strip()
    JWT_SECRET: str = os.getenv("JWT_SECRET", "").strip()
    JWT_TTL_SECONDS: int = int(os.getenv("JWT_TTL_SECONDS", str(60 * 60 * 12)))
    PORT: int = int(os.getenv("PORT", "5000"))
    DEBUG: bool = os.getenv("FLASK_DEBUG", "false").lower() in ("1", "true", "yes")

    # Explicit CORS allowlist (never wildcard '*' on authenticated endpoints)
    _DEFAULT_ORIGINS = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    _ENV_ORIGINS = [
        _clean_origin(o)
        for o in os.getenv("ALLOWED_ORIGINS", "").split(",")
        if o.strip()
    ]
    ALLOWED_ORIGINS: list[str] = list(dict.fromkeys(_DEFAULT_ORIGINS + _ENV_ORIGINS))
