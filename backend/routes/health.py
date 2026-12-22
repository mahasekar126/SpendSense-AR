from datetime import datetime, timezone
from flask import Blueprint, jsonify
from services.db import check_db_connection
from config import Config

health_bp = Blueprint("health", __name__)


@health_bp.route("/api/health", methods=["GET"])
def health_check():
    """
    Health check endpoint returning JSON status of the backend API and database connection.
    Accurately reflects database connectivity and readiness.
    """
    db_status = check_db_connection()
    is_healthy = db_status["server_reachable"] and db_status["database_exists"]

    response = {
        "status": "healthy" if is_healthy else "degraded",
        "service": "SpendSense AR Backend API",
        "version": "1.0.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "environment": Config.FLASK_ENV,
        "database": {
            "server_reachable": db_status["server_reachable"],
            "database_exists": db_status["database_exists"],
            "target_database": db_status["database_name"],
            "host": db_status["host"],
            "port": db_status["port"],
            "tables": db_status["tables"],
            "details": db_status["details"],
        },
    }

    status_code = 200 if is_healthy else 503
    return jsonify(response), status_code
