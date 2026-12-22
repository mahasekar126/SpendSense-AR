import os
import re
from pathlib import Path
from dotenv import load_dotenv

# Base backend directory
BASE_DIR = Path(__file__).resolve().parent

# Load .env file if it exists
ENV_PATH = BASE_DIR / ".env"
if ENV_PATH.exists():
    load_dotenv(dotenv_path=ENV_PATH)
else:
    # Attempt loading from system environment
    load_dotenv()


def parse_cors_origins() -> list:
    """
    Parses CORS origins from environment and adds safe patterns for remote port forwarding.
    Allows local development origins, explicit user-configured origins, and official
    VS Code Dev Tunnels / GitHub Codespaces domains without opening access to every origin (*).
    """
    configured = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]

    # Additional safe regex patterns for VS Code Dev Tunnels and GitHub Codespaces
    patterns = [
        re.compile(r"^https://[a-zA-Z0-9.-]+\.app\.github\.dev(:\d+)?$"),
        re.compile(r"^https://[a-zA-Z0-9.-]+\.devtunnels\.ms(:\d+)?$"),
        re.compile(r"^https://[a-zA-Z0-9.-]+\.githubpreview\.dev(:\d+)?$"),
        re.compile(r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"),
    ]

    return configured + patterns


class Config:
    """Base application configuration loaded from environment variables."""

    # Secret key for token signing & sessions
    SECRET_KEY = os.getenv("SECRET_KEY", "spendsense_ar_default_secret_dev_key_2026")

    # Server settings (0.0.0.0 binds to all interfaces, enabling VS Code tunnels and LAN access)
    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    DEBUG = os.getenv("FLASK_DEBUG", "1").lower() in ("1", "true", "yes")
    HOST = os.getenv("HOST", "0.0.0.0")
    PORT = int(os.getenv("PORT", "5000"))

    # CORS origins
    CORS_ORIGINS = parse_cors_origins()

    # Database settings (never store defaults with real production secrets)
    DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_USER = os.getenv("DB_USER", "root")
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_NAME = os.getenv("DB_NAME", "spendsense_ar")
    # use_pure is vital on Python 3.14 to ensure pure Python socket connection
    DB_USE_PURE = os.getenv("DB_USE_PURE", "true").lower() in ("1", "true", "yes")
    DB_CONNECTION_TIMEOUT = int(os.getenv("DB_CONNECTION_TIMEOUT", "5"))

    @classmethod
    def get_db_config(cls, include_database: bool = True) -> dict:
        """Returns database connection parameters as a dictionary."""
        config = {
            "host": cls.DB_HOST,
            "port": cls.DB_PORT,
            "user": cls.DB_USER,
            "password": cls.DB_PASSWORD,
            "use_pure": cls.DB_USE_PURE,
            "connection_timeout": cls.DB_CONNECTION_TIMEOUT,
        }
        if include_database and cls.DB_NAME:
            config["database"] = cls.DB_NAME
        return config

    @classmethod
    def sanitize_for_logging(cls) -> dict:
        """Safe configuration dictionary excluding sensitive credentials."""
        return {
            "FLASK_ENV": cls.FLASK_ENV,
            "DEBUG": cls.DEBUG,
            "HOST": cls.HOST,
            "PORT": cls.PORT,
            "CORS_ORIGINS": cls.CORS_ORIGINS,
            "DB_HOST": cls.DB_HOST,
            "DB_PORT": cls.DB_PORT,
            "DB_USER": cls.DB_USER,
            "DB_NAME": cls.DB_NAME,
            "DB_USE_PURE": cls.DB_USE_PURE,
            "DB_PASSWORD_CONFIGURED": bool(cls.DB_PASSWORD),
        }

