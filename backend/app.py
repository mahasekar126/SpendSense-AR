import logging
from flask import Flask, jsonify
from flask_cors import CORS
from config import Config
from routes.health import health_bp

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

    @app.route("/", methods=["GET"])
    def root():
        return jsonify({
            "service": "SpendSense AR Backend API",
            "version": "0.1.0",
            "status": "online",
            "endpoints": {
                "health": "/api/health"
            }
        }), 200

    # JSON error handlers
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
