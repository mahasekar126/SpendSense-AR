import json
import unittest
import sys
import uuid
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app
from services.budget_service import calculate_purchase_impact


class FinancialRegressionTestCase(unittest.TestCase):
    """
    Mandatory regression tests for core financial calculations,
    idempotency protection, and single-purchase impact isolation.
    """

    def setUp(self):
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        # Create isolated test user
        suffix = uuid.uuid4().hex[:8]
        reg_res = self.client.post("/api/auth/register", json={
            "username": f"fin_user_{suffix}",
            "email": f"fin_user_{suffix}@example.com",
            "password": "SecurePassword123!",
            "currency": "INR"
        })
        self.assertEqual(reg_res.status_code, 201)
        data = json.loads(reg_res.data)
        self.token = data["token"]
        self.user_id = data["user"]["id"]
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def test_scenario_a_multiple_purchases_cumulative_spending(self):
        """
        Scenario A — Multiple purchases
        - Initial recorded spending: ₹29,300
        - Purchase 1: ₹300
        - Purchase 2: ₹999
        - Expected cumulative spending: ₹29,300 + ₹300 + ₹999 = ₹30,599
        - The application must NEVER produce ₹29,701!
        """
        # Set monthly budget of ₹35,000
        budget_res = self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 35000.00,
            "warning_threshold_pct": 80.0
        })
        self.assertEqual(budget_res.status_code, 200)

        # Initial recorded spending: ₹29,300
        init_tx = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 29300.00,
            "merchant_name": "Prior Recorded Expenses",
            "transaction_type": "MANUAL",
            "idempotency_key": f"init_{uuid.uuid4().hex}"
        })
        self.assertEqual(init_tx.status_code, 201)

        # Verify spending is exactly ₹29,300
        overview1 = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview1["total_spent"], 29300.00)
        self.assertEqual(overview1["remaining_budget"], 5700.00)

        # Purchase 1: ₹300
        tx1 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 300.00,
            "merchant_name": "Clothing Store",
            "transaction_type": "RECEIPT_OCR",
            "idempotency_key": f"p1_{uuid.uuid4().hex}"
        })
        self.assertEqual(tx1.status_code, 201)

        # Verify intermediate spending is exactly ₹29,600
        overview2 = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview2["total_spent"], 29600.00)
        self.assertEqual(overview2["remaining_budget"], 5400.00)

        # Purchase 2: ₹999
        tx2 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 999.00,
            "merchant_name": "Grocery Supermarket",
            "transaction_type": "RECEIPT_OCR",
            "idempotency_key": f"p2_{uuid.uuid4().hex}"
        })
        self.assertEqual(tx2.status_code, 201)

        # Final cumulative spending must be ₹30,599 (29,300 + 300 + 999)
        overview3 = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview3["total_spent"], 30599.00)
        self.assertEqual(overview3["remaining_budget"], 4401.00)

        # Must never be ₹29,701
        self.assertNotEqual(overview3["total_spent"], 29701.00)
        self.assertNotEqual(overview3["total_spent"], 29700.00)

    def test_scenario_b_current_purchase_impact_isolation(self):
        """
        Scenario B — Current purchase impact
        - Previous spending: ₹29,300
        - Current purchase: ₹300
        - Displayed current purchase impact: ₹300 (not confused with historical ₹29,300 or ₹29,600)
        - Spending after confirmation: ₹29,600
        """
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 30000.00,
            "warning_threshold_pct": 80.0
        })

        self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 29300.00,
            "merchant_name": "Historical Outlays",
            "transaction_type": "MANUAL",
            "idempotency_key": f"base_{uuid.uuid4().hex}"
        })

        # Request impact for proposed ₹300
        impact_res = self.client.post("/api/transactions/impact", headers=self.headers, json={
            "amount": 300.00
        })
        self.assertEqual(impact_res.status_code, 200)
        impact = json.loads(impact_res.data)["impact"]

        # Crucial: proposed_amount must be the CURRENT purchase impact (₹300), NOT historical total!
        self.assertEqual(impact["proposed_amount"], 300.00)
        self.assertEqual(impact["current_spent"], 29300.00)
        self.assertEqual(impact["current_remaining"], 700.00)
        self.assertEqual(impact["after_spent"], 29600.00)
        self.assertEqual(impact["after_remaining"], 400.00)
        self.assertEqual(impact["after_utilization_pct"], 98.7)  # 29600 / 30000 * 100

        # Now confirm purchase
        conf_res = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 300.00,
            "merchant_name": "Shirt Purchase",
            "transaction_type": "RECEIPT_OCR",
            "idempotency_key": f"confirm_{uuid.uuid4().hex}"
        })
        self.assertEqual(conf_res.status_code, 201)

        # Verify spending updated to ₹29,600
        curr = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(curr["total_spent"], 29600.00)
        self.assertEqual(curr["remaining_budget"], 400.00)

    def test_scenario_c_preview_without_confirmation(self):
        """
        Scenario C — Preview without confirmation
        - Previous spending: ₹29,300
        - Preview a purchase of ₹300
        - Spending must remain ₹29,300 until explicit confirmation.
        """
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 30000.00
        })
        self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 29300.00,
            "merchant_name": "Base Expense",
            "idempotency_key": f"sc_c_{uuid.uuid4().hex}"
        })

        # Preview 1
        p1 = self.client.post("/api/transactions/impact", headers=self.headers, json={"amount": 300.00})
        self.assertEqual(p1.status_code, 200)

        # Preview 2 (different amount)
        p2 = self.client.post("/api/transactions/impact", headers=self.headers, json={"amount": 500.00})
        self.assertEqual(p2.status_code, 200)

        # Spending must still be unchanged at ₹29,300
        overview = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview["total_spent"], 29300.00)
        self.assertEqual(overview["remaining_budget"], 700.00)

    def test_scenario_d_duplicate_submission_prevention(self):
        """
        Scenario D — Duplicate submission
        - Submit the same purchase confirmation twice using the same idempotency key.
        - Only one transaction may be created.
        """
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 10000.00
        })

        shared_key = f"idemp_{uuid.uuid4().hex}"

        # First submission
        res1 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 500.00,
            "merchant_name": "Electronic Item",
            "transaction_type": "RECEIPT_OCR",
            "idempotency_key": shared_key
        })
        self.assertEqual(res1.status_code, 201)

        # Duplicate submission with identical key
        res2 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 500.00,
            "merchant_name": "Electronic Item",
            "transaction_type": "RECEIPT_OCR",
            "idempotency_key": shared_key
        })
        self.assertEqual(res2.status_code, 200)
        data2 = json.loads(res2.data)
        self.assertEqual(data2["status"], "duplicate")

        # Verify spending is only ₹500 (added once, not twice!)
        overview = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview["total_spent"], 500.00)
        self.assertEqual(overview["remaining_budget"], 9500.00)

    def test_scenario_e_failed_or_invalid_ocr_rejection(self):
        """
        Scenario E — Failed OCR
        - If the detected amount is uncertain, zero, negative, or invalid,
          do not invent a price or update spending.
        """
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 5000.00
        })

        # Zero amount rejected
        r1 = self.client.post("/api/transactions/impact", headers=self.headers, json={"amount": 0})
        self.assertEqual(r1.status_code, 400)

        # Negative amount rejected
        r2 = self.client.post("/api/transactions/impact", headers=self.headers, json={"amount": -45.00})
        self.assertEqual(r2.status_code, 400)

        # String / non-numeric rejected
        r3 = self.client.post("/api/transactions/impact", headers=self.headers, json={"amount": "invalid_price"})
        self.assertEqual(r3.status_code, 400)

        # Transaction creation with invalid amount rejected
        r4 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": "unrecognized",
            "merchant_name": "Test"
        })
        self.assertEqual(r4.status_code, 400)

        # Spending remains 0
        overview = json.loads(self.client.get("/api/budgets/current", headers=self.headers).data)["data"]
        self.assertEqual(overview["total_spent"], 0.00)

    def test_scenario_f_budget_exceeded_deficit_calculation(self):
        """
        Scenario F — Budget exceeded
        - Correctly calculate negative remaining budget when a valid purchase takes spending beyond the budget.
        - Show clear budget-exceeded status.
        """
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 30000.00,
            "warning_threshold_pct": 80.0
        })
        self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 29300.00,
            "merchant_name": "Prior Spending",
            "idempotency_key": f"f_init_{uuid.uuid4().hex}"
        })

        # Proposed purchase: ₹999 takes total to ₹30,299 (budget: ₹30,000)
        impact_res = self.client.post("/api/transactions/impact", headers=self.headers, json={
            "amount": 999.00
        })
        self.assertEqual(impact_res.status_code, 200)
        impact = json.loads(impact_res.data)["impact"]

        self.assertEqual(impact["proposed_amount"], 999.00)
        self.assertEqual(impact["after_spent"], 30299.00)
        self.assertEqual(impact["after_remaining"], -299.00)  # Deficit of ₹299
        self.assertEqual(impact["after_utilization_pct"], 101.0)
        self.assertEqual(impact["recommendation"], "OVER_BUDGET")
        self.assertTrue(any("exceed your remaining monthly budget" in w for w in impact["warnings"]))


if __name__ == "__main__":
    unittest.main()

