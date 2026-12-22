import functools
import logging
from typing import Optional, Dict, Any
from flask import request, jsonify, g
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, SignatureExpired, BadSignature
from config import Config
from services.db import get_db_connection

logger = logging.getLogger(__name__)

# Token serializer with cryptographic salt
_serializer = URLSafeTimedSerializer(Config.SECRET_KEY, salt="spendsense-auth-salt")
TOKEN_MAX_AGE_SECONDS = 7 * 24 * 3600  # 7 days


def hash_password(password: str) -> str:
    """Hashes a plaintext password using Werkzeug's secure hash (scrypt/pbkdf2)."""
    return generate_password_hash(password, method="scrypt")


def verify_password(password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against the stored hash."""
    return check_password_hash(hashed_password, password)


def generate_auth_token(user_id: int, username: str) -> str:
    """Generates a cryptographically signed auth token."""
    payload = {"user_id": user_id, "username": username}
    return _serializer.dumps(payload)


def decode_auth_token(token: str) -> Optional[Dict[str, Any]]:
    """Decodes and validates a signed auth token, checking signature and expiration."""
    try:
        data = _serializer.loads(token, max_age=TOKEN_MAX_AGE_SECONDS)
        return data
    except (SignatureExpired, BadSignature) as err:
        logger.debug("Token validation failed: %s", err)
        return None
    except Exception as exc:
        logger.warning("Unexpected error validating token: %s", exc)
        return None


def get_current_user_from_request() -> Optional[Dict[str, Any]]:
    """Extracts Bearer token from Authorization header and queries database for user."""
    auth_header = request.headers.get("Authorization", "")
    token = None
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
    elif "token" in request.args:
        token = request.args.get("token")

    if not token:
        return None

    payload = decode_auth_token(token)
    if not payload or "user_id" not in payload:
        return None

    user_id = payload["user_id"]
    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            "SELECT id, username, email, currency, is_active, created_at FROM users WHERE id = %s",
            (user_id,),
        )
        user = cursor.fetchone()
        cursor.close()
        conn.close()

        if user and user.get("is_active"):
            return user
        return None
    except Exception as exc:
        logger.error("Error retrieving user %s from database: %s", user_id, exc)
        return None


def login_required(f):
    """Decorator ensuring that request contains a valid authenticated user."""
    @functools.wraps(f)
    def decorated_function(*args, **kwargs):
        user = get_current_user_from_request()
        if not user:
            return jsonify({
                "error": "Unauthorized",
                "message": "Valid authentication token is required to access this resource.",
                "status_code": 401
            }), 401
        g.current_user = user
        return f(*args, **kwargs)
    return decorated_function
