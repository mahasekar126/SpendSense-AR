import logging
from flask import Blueprint, jsonify, g
from services.auth_service import login_required
from services.db import get_db_connection
from services.budget_service import get_user_budget_overview, get_current_month_period

logger = logging.getLogger(__name__)
analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")


@analytics_bp.route("/summary", methods=["GET"])
@login_required
def get_analytics_summary():
    """
    Returns spending summary, category breakdown, budget utilization,
    daily spending timeline, and alerts for current authenticated user.
    """
    user = g.current_user
    start_date, end_date = get_current_month_period()

    try:
        # Base budget overview
        overview = get_user_budget_overview(user["id"])

        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)

        # 1. Daily spending timeline for current month
        cursor.execute(
            """
            SELECT DATE(transaction_date) as tx_date,
                   SUM(amount) as daily_total,
                   COUNT(id) as tx_count
            FROM transactions
            WHERE user_id = %s 
              AND status = 'CONFIRMED'
              AND transaction_date >= %s 
              AND transaction_date <= %s
            GROUP BY DATE(transaction_date)
            ORDER BY tx_date ASC
            """,
            (user["id"], f"{start_date} 00:00:00", f"{end_date} 23:59:59")
        )
        daily_rows = cursor.fetchall()

        daily_trend = [
            {
                "date": str(row["tx_date"]),
                "amount": float(row["daily_total"]),
                "count": row["tx_count"]
            }
            for row in daily_rows
        ]

        # 2. Transaction method breakdown (MANUAL vs QR_SCAN vs RECEIPT_OCR)
        cursor.execute(
            """
            SELECT transaction_type, COUNT(id) as count, SUM(amount) as total
            FROM transactions
            WHERE user_id = %s 
              AND status = 'CONFIRMED'
              AND transaction_date >= %s 
              AND transaction_date <= %s
            GROUP BY transaction_type
            """,
            (user["id"], f"{start_date} 00:00:00", f"{end_date} 23:59:59")
        )
        method_rows = cursor.fetchall()
        methods = [
            {
                "type": row["transaction_type"],
                "count": row["count"],
                "total": float(row["total"])
            }
            for row in method_rows
        ]

        # 3. Recent 5 transactions
        cursor.execute(
            """
            SELECT t.id, t.amount, t.merchant_name, t.transaction_type, t.transaction_date,
                   c.name as category_name, c.color_hex
            FROM transactions t
            LEFT JOIN budget_categories c ON t.category_id = c.id
            WHERE t.user_id = %s AND t.status = 'CONFIRMED'
            ORDER BY t.transaction_date DESC
            LIMIT 5
            """,
            (user["id"],)
        )
        recent_txs = cursor.fetchall()
        for r in recent_txs:
            r["amount"] = float(r["amount"])
            if r.get("transaction_date"):
                r["transaction_date"] = r["transaction_date"].isoformat()

        cursor.close()
        conn.close()

        return jsonify({
            "status": "success",
            "period": overview["period"],
            "monthly_limit": overview["monthly_limit"],
            "total_spent": overview["total_spent"],
            "remaining_budget": overview["remaining_budget"],
            "utilization_pct": overview["utilization_pct"],
            "has_budget": overview["has_budget"],
            "categories": overview["categories"],
            "alerts": overview["alerts"],
            "daily_trend": daily_trend,
            "methods": methods,
            "recent_transactions": recent_txs
        }), 200

    except Exception as exc:
        logger.exception("Error generating analytics summary: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to compile spending analytics."
        }), 500

