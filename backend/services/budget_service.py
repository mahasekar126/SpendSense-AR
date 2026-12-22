import calendar
from datetime import date, datetime
from decimal import Decimal
from typing import Dict, Any, List, Optional
from services.db import get_db_connection


def get_current_month_period():
    """Returns (start_date, end_date) for current calendar month."""
    today = date.today()
    start_date = date(today.year, today.month, 1)
    _, last_day = calendar.monthrange(today.year, today.month)
    end_date = date(today.year, today.month, last_day)
    return start_date, end_date


def get_all_categories() -> List[Dict[str, Any]]:
    """Fetches all budget categories."""
    conn = get_db_connection(use_database=True)
    cursor = conn.cursor(dictionary=True)
    cursor.execute("SELECT id, name, description, icon_name, color_hex FROM budget_categories ORDER BY id ASC")
    categories = cursor.fetchall()
    cursor.close()
    conn.close()
    return categories


def set_monthly_budget(user_id: int, limit_amount: Decimal, warning_threshold_pct: Decimal = Decimal("80.00")) -> Dict[str, Any]:
    """Sets or updates the overall monthly budget for the current period."""
    start_date, end_date = get_current_month_period()
    conn = get_db_connection(use_database=True)
    cursor = conn.cursor(dictionary=True)

    cursor.execute(
        """
        SELECT id FROM user_budgets 
        WHERE user_id = %s AND category_id IS NULL AND period_start = %s AND period_end = %s
        """,
        (user_id, start_date, end_date)
    )
    existing = cursor.fetchone()

    if existing:
        cursor.execute(
            """
            UPDATE user_budgets 
            SET monthly_limit = %s, warning_threshold_pct = %s, updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            """,
            (limit_amount, warning_threshold_pct, existing["id"])
        )
        budget_id = existing["id"]
    else:
        cursor.execute(
            """
            INSERT INTO user_budgets (user_id, category_id, monthly_limit, warning_threshold_pct, period_start, period_end)
            VALUES (%s, NULL, %s, %s, %s, %s)
            """,
            (user_id, limit_amount, warning_threshold_pct, start_date, end_date)
        )
        budget_id = cursor.lastrowid

    conn.commit()
    cursor.close()
    conn.close()

    return {
        "budget_id": budget_id,
        "monthly_limit": float(limit_amount),
        "warning_threshold_pct": float(warning_threshold_pct),
        "period_start": start_date.isoformat(),
        "period_end": end_date.isoformat()
    }


def set_category_budget(user_id: int, category_id: int, limit_amount: Decimal, warning_threshold_pct: Decimal = Decimal("80.00")) -> Dict[str, Any]:
    """Sets or updates a specific category spending limit for the current period."""
    start_date, end_date = get_current_month_period()
    conn = get_db_connection(use_database=True)
    cursor = conn.cursor(dictionary=True)

    cursor.execute(
        """
        SELECT id FROM user_budgets 
        WHERE user_id = %s AND category_id = %s AND period_start = %s AND period_end = %s
        """,
        (user_id, category_id, start_date, end_date)
    )
    existing = cursor.fetchone()

    if existing:
        cursor.execute(
            """
            UPDATE user_budgets 
            SET monthly_limit = %s, warning_threshold_pct = %s, updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            """,
            (limit_amount, warning_threshold_pct, existing["id"])
        )
        budget_id = existing["id"]
    else:
        cursor.execute(
            """
            INSERT INTO user_budgets (user_id, category_id, monthly_limit, warning_threshold_pct, period_start, period_end)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (user_id, category_id, limit_amount, warning_threshold_pct, start_date, end_date)
        )
        budget_id = cursor.lastrowid

    conn.commit()
    cursor.close()
    conn.close()

    return {
        "budget_id": budget_id,
        "category_id": category_id,
        "monthly_limit": float(limit_amount),
        "warning_threshold_pct": float(warning_threshold_pct),
        "period_start": start_date.isoformat(),
        "period_end": end_date.isoformat()
    }


def get_user_budget_overview(user_id: int) -> Dict[str, Any]:
    """
    Computes authoritative budget overview for the current month:
    - Overall monthly budget limit, spent, remaining, utilization percentage
    - Category-by-category breakdown with spent, limit, and utilization
    - Actionable alerts and warnings
    """
    start_date, end_date = get_current_month_period()
    conn = get_db_connection(use_database=True)
    cursor = conn.cursor(dictionary=True)

    # 1. Fetch overall monthly budget
    cursor.execute(
        """
        SELECT id, monthly_limit, warning_threshold_pct
        FROM user_budgets
        WHERE user_id = %s AND category_id IS NULL AND period_start = %s AND period_end = %s
        """,
        (user_id, start_date, end_date)
    )
    monthly_budget_row = cursor.fetchone()

    has_budget = monthly_budget_row is not None
    monthly_limit = Decimal(str(monthly_budget_row["monthly_limit"])) if has_budget else Decimal("0.00")
    warning_threshold_pct = Decimal(str(monthly_budget_row["warning_threshold_pct"])) if has_budget else Decimal("80.00")

    # 2. Fetch category budgets for user
    cursor.execute(
        """
        SELECT b.id, b.category_id, b.monthly_limit, b.warning_threshold_pct, c.name, c.icon_name, c.color_hex
        FROM user_budgets b
        JOIN budget_categories c ON b.category_id = c.id
        WHERE b.user_id = %s AND b.category_id IS NOT NULL AND b.period_start = %s AND b.period_end = %s
        """,
        (user_id, start_date, end_date)
    )
    category_budget_rows = cursor.fetchall()
    category_limits = {row["category_id"]: row for row in category_budget_rows}

    # 3. Fetch all active categories
    cursor.execute("SELECT id, name, description, icon_name, color_hex FROM budget_categories ORDER BY id ASC")
    all_categories = cursor.fetchall()

    # 4. Fetch actual spending in current month for CONFIRMED transactions
    # Note: PENDING transactions are not spent until confirmed
    cursor.execute(
        """
        SELECT COALESCE(SUM(amount), 0.00) as total_spent
        FROM transactions
        WHERE user_id = %s 
          AND status = 'CONFIRMED'
          AND transaction_date >= %s 
          AND transaction_date <= %s
        """,
        (user_id, f"{start_date} 00:00:00", f"{end_date} 23:59:59")
    )
    total_spent_row = cursor.fetchone()
    total_spent = Decimal(str(total_spent_row["total_spent"])) if total_spent_row else Decimal("0.00")

    # 5. Fetch spending per category
    cursor.execute(
        """
        SELECT category_id, COALESCE(SUM(amount), 0.00) as category_spent, COUNT(id) as transaction_count
        FROM transactions
        WHERE user_id = %s 
          AND status = 'CONFIRMED'
          AND transaction_date >= %s 
          AND transaction_date <= %s
        GROUP BY category_id
        """,
        (user_id, f"{start_date} 00:00:00", f"{end_date} 23:59:59")
    )
    category_spent_rows = cursor.fetchall()
    category_spent_map = {row["category_id"]: Decimal(str(row["category_spent"])) for row in category_spent_rows}
    category_count_map = {row["category_id"]: row["transaction_count"] for row in category_spent_rows}

    cursor.close()
    conn.close()

    # Calculations
    remaining_budget = monthly_limit - total_spent
    if monthly_limit > 0:
        utilization_pct = round(float((total_spent / monthly_limit) * 100), 1)
    else:
        utilization_pct = 0.0

    # Build alerts
    alerts = []
    if has_budget and monthly_limit > 0:
        if remaining_budget < 0:
            alerts.append({
                "type": "DANGER",
                "code": "OVER_BUDGET",
                "title": "Monthly Budget Exceeded!",
                "message": f"You have overspent by ₹{abs(float(remaining_budget)):,.2f} ({utilization_pct}% of your ₹{float(monthly_limit):,.2f} limit)."
            })
        elif utilization_pct >= float(warning_threshold_pct):
            alerts.append({
                "type": "WARNING",
                "code": "THRESHOLD_REACHED",
                "title": "Budget Alert Threshold Reached",
                "message": f"You have utilized {utilization_pct}% of your ₹{float(monthly_limit):,.2f} monthly budget. Remaining: ₹{float(remaining_budget):,.2f}."
            })
    elif not has_budget:
        alerts.append({
            "type": "INFO",
            "code": "NO_BUDGET_SET",
            "title": "Welcome to SpendSense AR",
            "message": "Set your monthly budget limit to unlock real-time spending insights and AR impact visualisations."
        })

    # Build category breakdown
    categories_detail = []
    for cat in all_categories:
        cat_id = cat["id"]
        c_spent = category_spent_map.get(cat_id, Decimal("0.00"))
        c_budget_info = category_limits.get(cat_id)
        c_limit = Decimal(str(c_budget_info["monthly_limit"])) if c_budget_info else None
        
        c_remaining = None
        c_utilization = None
        if c_limit is not None and c_limit > 0:
            c_remaining = float(c_limit - c_spent)
            c_utilization = round(float((c_spent / c_limit) * 100), 1)
            
            # Category alerts
            if c_remaining < 0:
                alerts.append({
                    "type": "WARNING",
                    "code": "CATEGORY_OVERSPENT",
                    "category_id": cat_id,
                    "title": f"{cat['name']} Limit Exceeded",
                    "message": f"You have exceeded your {cat['name']} budget by ₹{abs(c_remaining):,.2f}."
                })
            elif c_utilization >= float(c_budget_info.get("warning_threshold_pct", 80.0)):
                alerts.append({
                    "type": "INFO",
                    "code": "CATEGORY_THRESHOLD",
                    "category_id": cat_id,
                    "title": f"{cat['name']} Approaching Limit",
                    "message": f"{cat['name']} spending is at {c_utilization}% of ₹{float(c_limit):,.2f}."
                })

        categories_detail.append({
            "id": cat_id,
            "name": cat["name"],
            "description": cat["description"],
            "icon_name": cat["icon_name"],
            "color_hex": cat["color_hex"],
            "spent": float(c_spent),
            "limit": float(c_limit) if c_limit is not None else None,
            "remaining": c_remaining,
            "utilization_pct": c_utilization,
            "transaction_count": category_count_map.get(cat_id, 0)
        })

    return {
        "period": {
            "start": start_date.isoformat(),
            "end": end_date.isoformat(),
            "month_name": start_date.strftime("%B %Y")
        },
        "has_budget": has_budget,
        "monthly_limit": float(monthly_limit),
        "total_spent": float(total_spent),
        "remaining_budget": float(remaining_budget),
        "utilization_pct": utilization_pct,
        "warning_threshold_pct": float(warning_threshold_pct),
        "categories": categories_detail,
        "alerts": alerts
    }


def calculate_purchase_impact(user_id: int, proposed_amount: Decimal, category_id: Optional[int] = None) -> Dict[str, Any]:
    """
    Authoritative calculation of purchase impact BEFORE confirmation:
    - Current remaining budget
    - Remaining budget AFTER purchase
    - Category remaining before and after
    - Warnings if purchase causes or deepens overspending
    - Does NOT record any transaction
    """
    overview = get_user_budget_overview(user_id)
    monthly_limit = Decimal(str(overview["monthly_limit"]))
    current_spent = Decimal(str(overview["total_spent"]))
    current_remaining = Decimal(str(overview["remaining_budget"]))

    proposed_amount = Decimal(str(proposed_amount))
    after_spent = current_spent + proposed_amount
    after_remaining = monthly_limit - after_spent

    if monthly_limit > 0:
        after_utilization = round(float((after_spent / monthly_limit) * 100), 1)
    else:
        after_utilization = 0.0

    # Impact assessment
    will_exceed_budget = after_remaining < 0
    causes_overspending = current_remaining >= 0 and after_remaining < 0
    deepens_overspending = current_remaining < 0

    category_impact = None
    if category_id:
        target_cat = next((c for c in overview["categories"] if c["id"] == category_id), None)
        if target_cat and target_cat["limit"] is not None:
            c_limit = Decimal(str(target_cat["limit"]))
            c_spent = Decimal(str(target_cat["spent"]))
            c_rem_before = c_limit - c_spent
            c_spent_after = c_spent + proposed_amount
            c_rem_after = c_limit - c_spent_after
            category_impact = {
                "category_id": category_id,
                "category_name": target_cat["name"],
                "limit": float(c_limit),
                "spent_before": float(c_spent),
                "remaining_before": float(c_rem_before),
                "spent_after": float(c_spent_after),
                "remaining_after": float(c_rem_after),
                "will_exceed_category": c_rem_after < 0
            }

    warnings = []
    if monthly_limit > 0:
        if causes_overspending:
            warnings.append(
                f"This purchase of ₹{float(proposed_amount):,.2f} will exceed your remaining monthly budget by ₹{abs(float(after_remaining)):,.2f}."
            )
        elif deepens_overspending:
            warnings.append(
                f"Your budget is already exceeded. This purchase will increase your deficit to ₹{abs(float(after_remaining)):,.2f}."
            )
        elif after_utilization >= overview["warning_threshold_pct"]:
            warnings.append(
                f"This purchase will push your budget utilization to {after_utilization}%, exceeding your warning threshold."
            )

    if category_impact and category_impact["will_exceed_category"]:
        warnings.append(
            f"This purchase will exceed your limit for {category_impact['category_name']} by ₹{abs(category_impact['remaining_after']):,.2f}."
        )

    recommendation = "SAFE"
    if will_exceed_budget or (category_impact and category_impact["will_exceed_category"]):
        recommendation = "OVER_BUDGET"
    elif after_utilization >= overview["warning_threshold_pct"]:
        recommendation = "CAUTION"

    return {
        "proposed_amount": float(proposed_amount),
        "monthly_limit": float(monthly_limit),
        "current_spent": float(current_spent),
        "current_remaining": float(current_remaining),
        "after_spent": float(after_spent),
        "after_remaining": float(after_remaining),
        "after_utilization_pct": after_utilization,
        "recommendation": recommendation,
        "warnings": warnings,
        "category_impact": category_impact
    }
