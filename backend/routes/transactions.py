import logging
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Optional
from flask import Blueprint, request, jsonify, g
from services.auth_service import login_required
from services.db import get_db_connection
from services.budget_service import calculate_purchase_impact, get_user_budget_overview

logger = logging.getLogger(__name__)
transactions_bp = Blueprint("transactions", __name__, url_prefix="/api/transactions")


@transactions_bp.route("/impact", methods=["POST"])
@login_required
def preview_purchase_impact():
    """
    Simulates purchase impact against user's budget WITHOUT recording a transaction.
    Authoritative calculation returned to frontend for preview/AR display.
    """
    user = g.current_user
    data = request.get_json(silent=True) or {}
    raw_amount = data.get("amount")
    category_id = data.get("category_id")

    try:
        amount = Decimal(str(raw_amount))
        if amount <= 0:
            return jsonify({
                "error": "Bad Request",
                "message": "Purchase amount must be greater than zero."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid purchase amount."
        }), 400

    cat_id_int = int(category_id) if category_id else None

    try:
        impact = calculate_purchase_impact(user["id"], amount, cat_id_int)
        return jsonify({
            "status": "success",
            "impact": impact
        }), 200
    except Exception as exc:
        logger.exception("Error calculating purchase impact: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to calculate purchase impact."
        }), 500


@transactions_bp.route("", methods=["POST"])
@login_required
def create_transaction():
    """
    Records a purchase ONLY after explicit user confirmation.
    Idempotency key prevents accidental duplicate submissions.
    """
    user = g.current_user
    data = request.get_json(silent=True) or {}

    raw_amount = data.get("amount")
    merchant_name = str(data.get("merchant_name", "")).strip()
    category_id = data.get("category_id")
    transaction_type = str(data.get("transaction_type", "MANUAL")).strip().upper()
    notes = data.get("notes")
    idempotency_key = data.get("idempotency_key")

    # Validate amount
    try:
        amount = Decimal(str(raw_amount))
        if amount <= 0:
            return jsonify({
                "error": "Bad Request",
                "message": "Amount must be strictly greater than zero."
            }), 400
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({
            "error": "Bad Request",
            "message": "Invalid transaction amount."
        }), 400

    # Validate merchant name
    if not merchant_name:
        return jsonify({
            "error": "Bad Request",
            "message": "Merchant name or item description is required."
        }), 400

    # Validate transaction type
    if transaction_type not in ["MANUAL", "QR_SCAN", "RECEIPT_OCR"]:
        transaction_type = "MANUAL"

    cat_id_val = int(category_id) if category_id else None

    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)

        # Step 1: Duplicate check via idempotency_key
        if idempotency_key:
            cursor.execute(
                "SELECT id, amount, merchant_name, transaction_date FROM transactions WHERE idempotency_key = %s",
                (idempotency_key,)
            )
            existing = cursor.fetchone()
            if existing:
                cursor.close()
                conn.close()
                return jsonify({
                    "status": "duplicate",
                    "message": "This transaction was already recorded (idempotency key matched).",
                    "transaction_id": existing["id"],
                    "amount": float(existing["amount"]),
                    "merchant_name": existing["merchant_name"]
                }), 200

        # Step 2: Rapid duplicate submission prevention (same user, merchant, amount within 30 seconds)
        cursor.execute(
            """
            SELECT id FROM transactions
            WHERE user_id = %s 
              AND merchant_name = %s 
              AND amount = %s 
              AND status = 'CONFIRMED'
              AND created_at >= NOW() - INTERVAL 30 SECOND
            """,
            (user["id"], merchant_name, amount)
        )
        recent_duplicate = cursor.fetchone()
        if recent_duplicate and not data.get("force_duplicate"):
            cursor.close()
            conn.close()
            return jsonify({
                "status": "warning_duplicate",
                "message": "An identical purchase was recorded seconds ago. If this is intentional, confirm again.",
                "existing_id": recent_duplicate["id"]
            }), 409

        # Step 3: Insert confirmed transaction
        cursor.execute(
            """
            INSERT INTO transactions (
                user_id, category_id, amount, merchant_name,
                transaction_type, status, idempotency_key, notes
            ) VALUES (%s, %s, %s, %s, %s, 'CONFIRMED', %s, %s)
            """,
            (
                user["id"],
                cat_id_val,
                amount,
                merchant_name,
                transaction_type,
                idempotency_key,
                notes
            )
        )
        tx_id = cursor.lastrowid
        conn.commit()

        # Step 4: Fetch created transaction
        cursor.execute(
            """
            SELECT t.id, t.user_id, t.category_id, t.amount, t.merchant_name,
                   t.transaction_type, t.status, t.notes, t.transaction_date,
                   c.name as category_name, c.color_hex, c.icon_name
            FROM transactions t
            LEFT JOIN budget_categories c ON t.category_id = c.id
            WHERE t.id = %s
            """,
            (tx_id,)
        )
        tx = cursor.fetchone()
        cursor.close()
        conn.close()

        if tx and tx.get("amount") is not None:
            tx["amount"] = float(tx["amount"])
        if tx and tx.get("transaction_date"):
            tx["transaction_date"] = tx["transaction_date"].isoformat()

        # Get fresh budget summary
        budget_summary = get_user_budget_overview(user["id"])

        return jsonify({
            "status": "success",
            "message": "Purchase recorded successfully.",
            "transaction": tx,
            "budget_overview": budget_summary
        }), 201

    except Exception as exc:
        logger.exception("Error creating transaction: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to save transaction."
        }), 500


@transactions_bp.route("", methods=["GET"])
@login_required
def list_transactions():
    """
    Retrieve transaction history for the authenticated user with optional filtering:
    - category_id
    - start_date (YYYY-MM-DD)
    - end_date (YYYY-MM-DD)
    - limit (default 100)
    """
    user = g.current_user
    category_id = request.args.get("category_id")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    limit = min(int(request.args.get("limit", 100)), 500)

    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)

        query = """
            SELECT t.id, t.user_id, t.category_id, t.amount, t.merchant_name,
                   t.transaction_type, t.status, t.notes, t.transaction_date,
                   c.name as category_name, c.color_hex, c.icon_name
            FROM transactions t
            LEFT JOIN budget_categories c ON t.category_id = c.id
            WHERE t.user_id = %s AND t.status = 'CONFIRMED'
        """
        params = [user["id"]]

        if category_id:
            query += " AND t.category_id = %s"
            params.append(int(category_id))

        if start_date:
            query += " AND t.transaction_date >= %s"
            params.append(f"{start_date} 00:00:00")

        if end_date:
            query += " AND t.transaction_date <= %s"
            params.append(f"{end_date} 23:59:59")

        query += " ORDER BY t.transaction_date DESC LIMIT %s"
        params.append(limit)

        cursor.execute(query, tuple(params))
        transactions = cursor.fetchall()
        cursor.close()
        conn.close()

        for tx in transactions:
            if tx.get("amount") is not None:
                tx["amount"] = float(tx["amount"])
            if tx.get("transaction_date"):
                tx["transaction_date"] = tx["transaction_date"].isoformat()

        return jsonify({
            "status": "success",
            "count": len(transactions),
            "transactions": transactions
        }), 200

    except Exception as exc:
        logger.exception("Error listing transactions: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to fetch transactions."
        }), 500
