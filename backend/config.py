import os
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


class Config:
    """Base application configuration loaded from environment variables."""

    # Server settings
    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    DEBUG = os.getenv("FLASK_DEBUG", "1").lower() in ("1", "true", "yes")
    HOST = os.getenv("HOST", "127.0.0.1")
    PORT = int(os.getenv("PORT", "5000"))

    # CORS origins
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]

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
