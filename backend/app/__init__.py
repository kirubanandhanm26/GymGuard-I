"""Flask application factory for GymGuard."""

import re


def _build_cors_origins(allowed_origins: list[str]) -> list:
    """Convert ALLOWED_ORIGINS strings into exact strings or compiled wildcard regexes."""
    origins: list = []
    for entry in allowed_origins:
        if "*" in entry:
            escaped = re.escape(entry).replace(r"\*", r"[a-z0-9-]+")
            origins.append(re.compile(rf"^{escaped}$"))
        else:
            origins.append(entry)
    return origins


def create_app():
    from flask import Flask, jsonify
    from flask_cors import CORS

    from app.database import init_db
    from app.routes import register_blueprints
    from config import Config

    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5 MB limit

    # Explicit CORS allowlist (never wildcard '*' on authenticated routes)
    CORS(
        app,
        resources={r"/api/*": {"origins": _build_cors_origins(Config.ALLOWED_ORIGINS)}},
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        max_age=86400,
    )

    init_db()
    register_blueprints(app)

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify({"error": "API endpoint not found."}), 404

    @app.errorhandler(RuntimeError)
    def runtime_error(err):
        return jsonify({"error": str(err)}), 503

    @app.errorhandler(Exception)
    def unexpected_error(_err):
        return jsonify({"error": "Internal server error."}), 500

    return app
