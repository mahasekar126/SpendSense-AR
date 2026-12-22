import logging
from pathlib import Path
from typing import Dict, Any, List, Optional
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


def init_db(schema_path: Optional[str] = None) -> Dict[str, Any]:
    """
    Safely initialises the MySQL database and tables from schema.sql.
    Uses CREATE IF NOT EXISTS and INSERT IGNORE to prevent data loss.
    """
    result = {"success": False, "messages": [], "tables_created": []}
    
    if schema_path is None:
        # Resolve project root database/schema.sql
        base_dir = Path(__file__).resolve().parent.parent.parent
        schema_path = str(base_dir / "database" / "schema.sql")

    schema_file = Path(schema_path)
    if not schema_file.exists():
        msg = f"Schema file not found at: {schema_path}"
        logger.error(msg)
        result["messages"].append(msg)
        return result

    try:
        # Step 1: Connect to server without database selection to create database if needed
        conn = get_db_connection(use_database=False)
        cursor = conn.cursor()

        with open(schema_file, "r", encoding="utf-8") as f:
            sql_script = f.read()

        # Split SQL statements safely
        # Note: mysql.connector cursor.execute with multi=True or splitting by semicolon
        # Comments and empty statements are filtered
        statements: List[str] = []
        current_stmt: List[str] = []
        for line in sql_script.splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("--") or stripped.startswith("/*"):
                continue
            current_stmt.append(line)
            if stripped.endswith(";"):
                stmt_text = "\n".join(current_stmt).rstrip(";")
                if stmt_text.strip():
                    statements.append(stmt_text.strip())
                current_stmt = []

        for stmt in statements:
            try:
                cursor.execute(stmt)
            except MySQLError as err:
                logger.warning("Statement warning/error during init: %s", err)

        conn.commit()
        cursor.close()
        conn.close()

        # Step 2: Verify tables created in target database
        conn_verify = get_db_connection(use_database=True)
        cursor_verify = conn_verify.cursor()
        cursor_verify.execute("SHOW TABLES")
        tables = [row[0] for row in cursor_verify.fetchall()]
        cursor_verify.close()
        conn_verify.close()

        result["success"] = True
        result["tables_created"] = tables
        result["messages"].append(f"Database schema initialized successfully. Tables present: {tables}")
        logger.info("Database schema initialized. Tables: %s", tables)

    except MySQLError as err:
        err_msg = f"MySQL error during schema initialization [{err.errno}]: {err.msg}"
        logger.error(err_msg)
        result["messages"].append(err_msg)
    except Exception as exc:
        err_msg = f"Unexpected error during schema initialization: {str(exc)}"
        logger.exception("Unexpected init error")
        result["messages"].append(err_msg)

    return result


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
        "tables": [],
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
            
            # Step 3: Check tables
            try:
                conn_db = get_db_connection(use_database=True)
                cur_tables = conn_db.cursor()
                cur_tables.execute("SHOW TABLES")
                status["tables"] = [row[0] for row in cur_tables.fetchall()]
                cur_tables.close()
                conn_db.close()
                status["details"] = (
                    f"Connected successfully to MySQL server. Database '{Config.DB_NAME}' is ready "
                    f"with {len(status['tables'])} tables."
                )
            except Exception as e:
                status["details"] = f"Database exists but could not list tables: {e}"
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
