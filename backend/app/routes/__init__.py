"""Blueprint registration helper for GymGuard Flask routes."""

from flask import Flask

from app.routes.alert_routes import alerts_bp
from app.routes.attendance_routes import attendance_bp
from app.routes.auth_routes import auth_bp
from app.routes.dashboard_routes import dashboard_bp
from app.routes.health_routes import health_bp
from app.routes.member_routes import members_bp
from app.routes.membership_routes import memberships_bp
from app.routes.prediction_routes import predictions_bp
from app.routes.report_routes import reports_bp
from app.routes.settings_routes import settings_bp


def register_blueprints(app: Flask) -> None:
    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(members_bp)
    app.register_blueprint(attendance_bp)
    app.register_blueprint(memberships_bp)
    app.register_blueprint(predictions_bp)
    app.register_blueprint(alerts_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(settings_bp)
