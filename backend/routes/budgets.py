import logging
from decimal import Decimal, InvalidOperation
from flask import Blueprint, request, jsonify, g
from services.auth_service import login_required
from services.budget_service import (
    get_user_budget_overview,
    set_monthly_budget,
    set_category_budget,
    get_all_categories,
)

logger = logging.getLogger(__name__)
budgets_bp = Blueprint("budgets", __name__, url_prefix="/api/budgets")


@budgets_bp.route("/current", methods=["GET"])
@login_required
def get_current_budget():
    """Retrieve the current month's budget, spending summary, and alerts for current user."""
    user = g.current_user
    try:
        overview = get_user_budget_overview(user["id"])
        return jsonify({
            "status": "success",
            "data": overview
        }), 200
    except Exception as exc:
        logger.exception("Error fetching budget overview: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to fetch budget details."
        }), 500


@budgets_bp.route("/categories", methods=["GET"])
@login_required
def list_categories():
    """List all available spending categories."""
    try:
        categories = get_all_categories()
        return jsonify({
            "status": "success",
            "categories": categories
        }), 200
    except Exception as exc:
        logger.exception("Error listing categories: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to retrieve categories."
        }), 500


@budgets_bp.route("/monthly", methods=["POST"])
@login_required
def update_monthly_budget():
    """Set or update the overall monthly budget limit and warning threshold."""
    user = g.current_user
    data = request.get_json(silent=True) or {}

    raw_limit = data.get("monthly_limit")
    raw_threshold = data.get("warning_threshold_pct", 80.0)

    try:
        monthly_limit = Decimal(str(raw_limit))
        if monthly_limit < 0:
            return jsonify({
                "error": "Bad Request",
                "message": "Monthly budget limit cannot be negative."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid monthly budget limit amount."
        }), 400

    try:
        warning_threshold_pct = Decimal(str(raw_threshold))
        if warning_threshold_pct < 1 or warning_threshold_pct > 100:
            return jsonify({
                "error": "Bad Request",
                "message": "Warning threshold must be between 1% and 100%."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid warning threshold percentage."
        }), 400

    try:
        result = set_monthly_budget(user["id"], monthly_limit, warning_threshold_pct)
        # Fetch fresh overview
        overview = get_user_budget_overview(user["id"])
        return jsonify({
            "status": "success",
            "message": "Monthly budget updated successfully.",
            "budget": result,
            "overview": overview
        }), 200
    except Exception as exc:
        logger.exception("Error updating monthly budget: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to update monthly budget."
        }), 500


@budgets_bp.route("/category", methods=["POST"])
@login_required
def update_category_budget():
    """Set or update spending limit for a specific category."""
    user = g.current_user
    data = request.get_json(silent=True) or {}

    category_id = data.get("category_id")
    raw_limit = data.get("monthly_limit")
    raw_threshold = data.get("warning_threshold_pct", 80.0)

    if not category_id:
        return jsonify({
            "error": "Bad Request",
            "message": "category_id is required."
        }), 400

    try:
        limit_amount = Decimal(str(raw_limit))
        if limit_amount < 0:
            return jsonify({
                "error": "Bad Request",
                "message": "Category limit cannot be negative."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid category limit amount."
        }), 400

    try:
        warning_threshold_pct = Decimal(str(raw_threshold))
        if warning_threshold_pct < 1 or warning_threshold_pct > 100:
            return jsonify({
                "error": "Bad Request",
                "message": "Warning threshold must be between 1% and 100%."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid warning threshold percentage."
        }), 400

    try:
        result = set_category_budget(user["id"], int(category_id), limit_amount, warning_threshold_pct)
        overview = get_user_budget_overview(user["id"])
        return jsonify({
            "status": "success",
            "message": "Category budget updated successfully.",
            "budget": result,
            "overview": overview
        }), 200
    except Exception as exc:
        logger.exception("Error updating category budget: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to update category budget."
        }), 500

