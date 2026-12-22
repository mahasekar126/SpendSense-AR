import re
import logging
from flask import Blueprint, request, jsonify, g
from services.db import get_db_connection
from services.auth_service import (
    hash_password,
    verify_password,
    generate_auth_token,
    login_required,
)

logger = logging.getLogger(__name__)
auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
USERNAME_REGEX = re.compile(r"^[a-zA-Z0-9_.-]{3,50}$")


@auth_bp.route("/register", methods=["POST"])
def register():
    """Register a new user account."""
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    currency = str(data.get("currency", "INR")).strip().upper()[:3] or "INR"

    # Validation
    if not USERNAME_REGEX.match(username):
        return jsonify({
            "error": "Bad Request",
            "message": "Username must be 3-50 alphanumeric characters (letters, numbers, dot, dash, underscore)."
        }), 400

    if not EMAIL_REGEX.match(email) or len(email) > 100:
        return jsonify({
            "error": "Bad Request",
            "message": "Please provide a valid email address."
        }), 400

    if len(password) < 6:
        return jsonify({
            "error": "Bad Request",
            "message": "Password must be at least 6 characters long."
        }), 400

    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)

        # Check unique constraint
        cursor.execute(
            "SELECT id, username, email FROM users WHERE username = %s OR email = %s",
            (username, email),
        )
        existing = cursor.fetchone()
        if existing:
            cursor.close()
            conn.close()
            if existing["username"].lower() == username.lower():
                return jsonify({
                    "error": "Conflict",
                    "message": "This username is already registered. Please choose another."
                }), 409
            else:
                return jsonify({
                    "error": "Conflict",
                    "message": "An account with this email already exists."
                }), 409

        # Create user
        pwd_hash = hash_password(password)
        cursor.execute(
            """
            INSERT INTO users (username, email, password_hash, currency, is_active)
            VALUES (%s, %s, %s, %s, TRUE)
            """,
            (username, email, pwd_hash, currency),
        )
        user_id = cursor.lastrowid
        conn.commit()

        # Fetch created user
        cursor.execute(
            "SELECT id, username, email, currency, created_at FROM users WHERE id = %s",
            (user_id,),
        )
        user = cursor.fetchone()
        cursor.close()
        conn.close()

        token = generate_auth_token(user["id"], user["username"])

        return jsonify({
            "message": "Account created successfully.",
            "token": token,
            "user": {
                "id": user["id"],
                "username": user["username"],
                "email": user["email"],
                "currency": user["currency"],
                "created_at": user["created_at"].isoformat() if user.get("created_at") else None,
            }
        }), 201

    except Exception as exc:
        logger.exception("Error during user registration: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Unable to complete registration. Please try again later."
        }), 500


@auth_bp.route("/login", methods=["POST"])
def login():
    """Authenticate an existing user and return a secure token."""
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("username", "") or data.get("email", "")).strip()
    password = str(data.get("password", ""))

    if not identifier or not password:
        return jsonify({
            "error": "Bad Request",
            "message": "Username/email and password are required."
        }), 400

    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id, username, email, password_hash, currency, is_active, created_at
            FROM users
            WHERE (username = %s OR email = %s)
            """,
            (identifier, identifier.lower()),
        )
        user = cursor.fetchone()
        cursor.close()
        conn.close()

        if not user or not user.get("is_active"):
            return jsonify({
                "error": "Unauthorized",
                "message": "Invalid username or password."
            }), 401

        if not verify_password(password, user["password_hash"]):
            return jsonify({
                "error": "Unauthorized",
                "message": "Invalid username or password."
            }), 401

        token = generate_auth_token(user["id"], user["username"])

        return jsonify({
            "message": "Login successful.",
            "token": token,
            "user": {
                "id": user["id"],
                "username": user["username"],
                "email": user["email"],
                "currency": user["currency"],
                "created_at": user["created_at"].isoformat() if user.get("created_at") else None,
            }
        }), 200

    except Exception as exc:
        logger.exception("Error during login: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Authentication failed due to a server error."
        }), 500


@auth_bp.route("/me", methods=["GET"])
@login_required
def get_current_user_profile():
    """Retrieve profile of the currently authenticated user."""
    user = g.current_user
    return jsonify({
        "user": {
            "id": user["id"],
            "username": user["username"],
            "email": user["email"],
            "currency": user["currency"],
            "created_at": user["created_at"].isoformat() if user.get("created_at") else None,
        }
    }), 200


@auth_bp.route("/logout", methods=["POST"])
def logout():
    """Logout endpoint acknowledging session termination."""
    return jsonify({"message": "Logout successful."}), 200
