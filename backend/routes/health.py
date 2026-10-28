from datetime import datetime, timezone
from flask import Blueprint, jsonify
from services.db import check_db_connection
from config import Config

health_bp = Blueprint("health", __name__)


@health_bp.route("/api/health", methods=["GET"])
def health_check():
    """
    Health check endpoint returning JSON status of the backend API and database connection.
    Does not expose sensitive credentials.
    """
    db_status = check_db_connection()

    response = {
        "status": "healthy",
        "service": "SpendSense AR Backend API",
        "version": "0.1.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "environment": Config.FLASK_ENV,
        "database": {
            "server_reachable": db_status["server_reachable"],
            "database_exists": db_status["database_exists"],
            "target_database": db_status["database_name"],
            "host": db_status["host"],
            "port": db_status["port"],
            "details": db_status["details"],
        },
    }

    return jsonify(response), 200
