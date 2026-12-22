import json
import logging
from flask import Blueprint, request, jsonify, g
from services.auth_service import login_required
from services.db import get_db_connection
from services.qr_analyzer import analyze_qr_content, extract_product_from_qr

logger = logging.getLogger(__name__)
qr_bp = Blueprint("qr", __name__, url_prefix="/api/qr")


@qr_bp.route("/extract-product", methods=["POST"])
@login_required
def extract_product():
    """
    Module 2: Product QR Code Price Extraction endpoint.
    Attempts to extract product name and price from a QR code payload.
    Does NOT invent prices when missing, and does NOT treat QR risk results as proof of price.
    """
    data = request.get_json(silent=True) or {}
    raw_payload = data.get("raw_payload", "")

    result = extract_product_from_qr(str(raw_payload))
    return jsonify({
        "status": "success",
        "product_data": result
    }), 200


@qr_bp.route("/analyze", methods=["POST"])
@login_required
def analyze_qr():
    """Analyze scanned QR payload for security risks and save to user's audit log."""
    user = g.current_user
    data = request.get_json(silent=True) or {}
    raw_payload = data.get("raw_payload", "")

    if not raw_payload or not str(raw_payload).strip():
        return jsonify({
            "error": "Bad Request",
            "message": "raw_payload is required."
        }), 400

    analysis = analyze_qr_content(str(raw_payload))

    # Map risk_level to verification_status
    if analysis["risk_level"] == "HIGH":
        ver_status = "SUSPICIOUS"
    elif analysis["risk_level"] == "CAUTION":
        ver_status = "UNVERIFIED"
    else:
        ver_status = "VALID"

    parsed = analysis.get("parsed_details", {})
    merchant_name = parsed.get("payee_name") or parsed.get("hostname")
    parsed_amount = parsed.get("amount")

    record_id = None
    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor()

        cursor.execute(
            """
            INSERT INTO qr_verification_records (
                user_id, raw_qr_payload, payload_format,
                parsed_merchant_name, parsed_amount,
                verification_status, risk_level, risk_score,
                risk_reasons, verification_notes
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                user["id"],
                analysis["raw_payload"],
                analysis["payload_format"],
                merchant_name,
                parsed_amount,
                ver_status,
                analysis["risk_level"],
                analysis["risk_score"],
                json.dumps(analysis["risk_reasons"]),
                analysis["recommended_action"]
            )
        )
        record_id = cursor.lastrowid
        conn.commit()
        cursor.close()
        conn.close()
    except Exception as exc:
        logger.error("Failed to persist QR verification record: %s", exc)

    analysis["record_id"] = record_id
    return jsonify({
        "status": "success",
        "analysis": analysis
    }), 200


@qr_bp.route("/history", methods=["GET"])
@login_required
def get_qr_history():
    """Retrieve scanned QR history for the current user."""
    user = g.current_user
    try:
        conn = get_db_connection(use_database=True)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, raw_qr_payload, payload_format, parsed_merchant_name, parsed_amount,
                   verification_status, risk_level, risk_score, risk_reasons, verification_notes, scanned_at
            FROM qr_verification_records
            WHERE user_id = %s
            ORDER BY scanned_at DESC
            LIMIT 50
            """,
            (user["id"],)
        )
        records = cursor.fetchall()
        cursor.close()
        conn.close()

        # Parse JSON risk_reasons
        for r in records:
            if r.get("scanned_at"):
                r["scanned_at"] = r["scanned_at"].isoformat()
            if r.get("parsed_amount") is not None:
                r["parsed_amount"] = float(r["parsed_amount"])
            if r.get("risk_reasons"):
                try:
                    r["risk_reasons"] = json.loads(r["risk_reasons"])
                except Exception:
                    pass

        return jsonify({
            "status": "success",
            "history": records
        }), 200
    except Exception as exc:
        logger.exception("Error retrieving QR history: %s", exc)
        return jsonify({
            "error": "Internal Server Error",
            "message": "Failed to fetch QR scan history."
        }), 500

