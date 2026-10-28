import logging
from typing import Dict, Any, Optional
import mysql.connector
from mysql.connector import Error as MySQLError
from config import Config

logger = logging.getLogger(__name__)


def get_db_connection(use_database: bool = True):
    """
    Establishes and returns a MySQL connection using the configured parameters.
    Uses pure Python socket connection for compatibility.
    """
    params = Config.get_db_config(include_database=use_database)
    return mysql.connector.connect(**params)


def check_db_connection() -> Dict[str, Any]:
    """
    Probes MySQL server availability and checks whether the configured database exists.
    Returns a status dictionary suitable for health checks and diagnostics.
    """
    status: Dict[str, Any] = {
        "server_reachable": False,
        "database_exists": False,
        "database_name": Config.DB_NAME,
        "user": Config.DB_USER,
        "host": Config.DB_HOST,
        "port": Config.DB_PORT,
        "details": "",
        "error_code": None,
    }

    # Step 1: Probe server connection (without selecting database)
    try:
        conn = get_db_connection(use_database=False)
        status["server_reachable"] = True
        
        # Step 2: Check if target database exists
        cursor = conn.cursor()
        cursor.execute("SHOW DATABASES LIKE %s", (Config.DB_NAME,))
        result = cursor.fetchone()
        cursor.close()
        conn.close()

        if result:
            status["database_exists"] = True
            status["details"] = f"Connected successfully to MySQL server. Database '{Config.DB_NAME}' is ready."
        else:
            status["details"] = f"MySQL server reachable, but database '{Config.DB_NAME}' has not been initialized yet."

    except MySQLError as err:
        status["error_code"] = err.errno
        if err.errno == 1045:
            status["details"] = (
                f"MySQL authentication failed for user '{Config.DB_USER}'. "
                "Please configure DB_PASSWORD in backend/.env."
            )
        elif err.errno == 2003:
            status["details"] = (
                f"Cannot connect to MySQL server at {Config.DB_HOST}:{Config.DB_PORT}. "
                "Ensure the MySQL service is running."
            )
        else:
            status["details"] = f"MySQL error [{err.errno}]: {err.msg}"
        logger.warning("Database probe failed: %s", status["details"])

    except Exception as exc:
        status["details"] = f"Unexpected error during database probe: {str(exc)}"
        logger.exception("Unexpected error connecting to MySQL")

    return status
