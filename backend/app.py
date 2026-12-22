import logging
from flask import Flask, jsonify
from flask_cors import CORS
from config import Config
from routes.health import health_bp
from routes.auth import auth_bp
from routes.budgets import budgets_bp
from routes.transactions import transactions_bp
from routes.qr import qr_bp
from routes.analytics import analytics_bp

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] %(levelname)s in %(module)s: %(message)s",
)
logger = logging.getLogger("spendsense_ar")


def create_app(config_class=Config) -> Flask:
    """Application factory for SpendSense AR Flask Backend."""
    app = Flask(__name__)
    app.config.from_object(config_class)

    # Configure CORS for local development with frontend
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": config_class.CORS_ORIGINS,
                "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization"],
            }
        },
    )

    # Register blueprints
    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(budgets_bp)
    app.register_blueprint(transactions_bp)
    app.register_blueprint(qr_bp)
    app.register_blueprint(analytics_bp)

    @app.route("/", methods=["GET"])
    def root():
        return jsonify({
            "service": "SpendSense AR Backend API",
            "version": "1.0.0",
            "status": "online",
            "endpoints": {
                "health": "/api/health",
                "auth": "/api/auth",
                "budgets": "/api/budgets",
                "transactions": "/api/transactions",
                "qr": "/api/qr",
                "analytics": "/api/analytics"
            }
        }), 200

    # JSON error handlers
    @app.errorhandler(400)
    def bad_request(error):
        return jsonify({
            "error": "Bad Request",
            "message": str(error.description) if hasattr(error, "description") else "Invalid request data.",
            "status_code": 400
        }), 400

    @app.errorhandler(401)
    def unauthorized(error):
        return jsonify({
            "error": "Unauthorized",
            "message": "Authentication required.",
            "status_code": 401
        }), 401

    @app.errorhandler(403)
    def forbidden(error):
        return jsonify({
            "error": "Forbidden",
            "message": "Access denied.",
            "status_code": 403
        }), 403

    @app.errorhandler(404)
    def not_found(error):
        return jsonify({
            "error": "Not Found",
            "message": "The requested API endpoint does not exist.",
            "status_code": 404
        }), 404

    @app.errorhandler(405)
    def method_not_allowed(error):
        return jsonify({
            "error": "Method Not Allowed",
            "message": "The HTTP method is not allowed for this endpoint.",
            "status_code": 405
        }), 405

    @app.errorhandler(500)
    def internal_server_error(error):
        logger.error("Internal Server Error: %s", error)
        return jsonify({
            "error": "Internal Server Error",
            "message": "An unexpected error occurred on the server.",
            "status_code": 500
        }), 500

    logger.info("SpendSense AR backend initialized with origins: %s", config_class.CORS_ORIGINS)
    return app


app = create_app()

if __name__ == "__main__":
    logger.info("Starting SpendSense AR backend on %s:%s", Config.HOST, Config.PORT)
    app.run(host=Config.HOST, port=Config.PORT, debug=Config.DEBUG)
