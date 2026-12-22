import json
import unittest
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app


class BudgetAndTransactionsTestCase(unittest.TestCase):
    """Test suite for budget calculations, purchase impact simulation, transactions, and duplicate prevention."""

    def setUp(self):
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        # Create isolated user for this test
        suffix = uuid.uuid4().hex[:8]
        reg_res = self.client.post("/api/auth/register", json={
            "username": f"budget_user_{suffix}",
            "email": f"budget_user_{suffix}@example.com",
            "password": "Password123!",
            "currency": "INR"
        })
        self.token = json.loads(reg_res.data)["token"]
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def test_01_set_budget_and_authoritative_impact_calculation(self):
        """
        Verify authoritative calculation matching required prompt test case:
        Monthly budget: ₹5,000
        Already spent: ₹1,200
        Proposed purchase: ₹850
        Remaining after purchase: ₹2,950
        """
        # 1. Set Monthly Budget to ₹5,000
        budget_res = self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 5000.00,
            "warning_threshold_pct": 80.0
        })
        self.assertEqual(budget_res.status_code, 200)

        # 2. Record initial spending of ₹1,200
        tx1_res = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 1200.00,
            "merchant_name": "Initial Groceries",
            "transaction_type": "MANUAL",
            "idempotency_key": f"init_tx_{uuid.uuid4().hex}"
        })
        self.assertEqual(tx1_res.status_code, 201)

        # Verify current overview has spent=1200, remaining=3800
        overview_res = self.client.get("/api/budgets/current", headers=self.headers)
        overview = json.loads(overview_res.data)["data"]
        self.assertEqual(overview["monthly_limit"], 5000.00)
        self.assertEqual(overview["total_spent"], 1200.00)
        self.assertEqual(overview["remaining_budget"], 3800.00)

        # 3. Simulate proposed purchase of ₹850
        impact_res = self.client.post("/api/transactions/impact", headers=self.headers, json={
            "amount": 850.00
        })
        self.assertEqual(impact_res.status_code, 200)
        impact = json.loads(impact_res.data)["impact"]

        # Exact values:
        self.assertEqual(impact["monthly_limit"], 5000.00)
        self.assertEqual(impact["current_spent"], 1200.00)
        self.assertEqual(impact["current_remaining"], 3800.00)
        self.assertEqual(impact["proposed_amount"], 850.00)
        self.assertEqual(impact["after_spent"], 2050.00)
        self.assertEqual(impact["after_remaining"], 2950.00)  # Matches ₹2,950 requirement exactly!
        self.assertEqual(impact["recommendation"], "SAFE")

        # 4. Crucial rule: An unconfirmed purchase must NOT count as spent!
        overview_check = self.client.get("/api/budgets/current", headers=self.headers)
        ov_data = json.loads(overview_check.data)["data"]
        self.assertEqual(ov_data["total_spent"], 1200.00)
        self.assertEqual(ov_data["remaining_budget"], 3800.00)

    def test_02_transaction_confirmation_and_budget_update(self):
        """Confirming purchase updates remaining budget in database."""
        # Set budget ₹1,000
        self.client.post("/api/budgets/monthly", headers=self.headers, json={
            "monthly_limit": 1000.00,
            "warning_threshold_pct": 80.0
        })

        # Confirm purchase of ₹350
        confirm_res = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 350.00,
            "merchant_name": "Corner Cafe",
            "transaction_type": "QR_SCAN",
            "idempotency_key": f"cafe_{uuid.uuid4().hex}"
        })
        self.assertEqual(confirm_res.status_code, 201)

        # Overview should now reflect ₹350 spent and ₹650 remaining
        overview = self.client.get("/api/budgets/current", headers=self.headers)
        data = json.loads(overview.data)["data"]
        self.assertEqual(data["total_spent"], 350.00)
        self.assertEqual(data["remaining_budget"], 650.00)

    def test_03_duplicate_transaction_prevention(self):
        """Prevent accidental duplicate purchase submissions with same idempotency key."""
        idempotency_key = f"unique_order_{uuid.uuid4().hex}"

        # First submission
        res1 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 499.00,
            "merchant_name": "Book Store",
            "transaction_type": "MANUAL",
            "idempotency_key": idempotency_key
        })
        self.assertEqual(res1.status_code, 201)

        # Duplicate submission with identical idempotency key
        res2 = self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 499.00,
            "merchant_name": "Book Store",
            "transaction_type": "MANUAL",
            "idempotency_key": idempotency_key
        })
        self.assertEqual(res2.status_code, 200)
        data2 = json.loads(res2.data)
        self.assertEqual(data2.get("status"), "duplicate")
        self.assertIn("already recorded", data2.get("message"))

    def test_04_category_limits_and_filtering(self):
        """Set category limit, record categorized transaction, and verify history filter."""
        # 1. Get categories
        cats_res = self.client.get("/api/budgets/categories", headers=self.headers)
        categories = json.loads(cats_res.data)["categories"]
        cat_id = categories[0]["id"]

        # 2. Set category limit of ₹2,000
        set_cat_res = self.client.post("/api/budgets/category", headers=self.headers, json={
            "category_id": cat_id,
            "monthly_limit": 2000.00,
            "warning_threshold_pct": 75.0
        })
        self.assertEqual(set_cat_res.status_code, 200)

        # 3. Create categorized transaction
        self.client.post("/api/transactions", headers=self.headers, json={
            "amount": 600.00,
            "merchant_name": "Organic Farm Produce",
            "category_id": cat_id,
            "transaction_type": "MANUAL",
            "idempotency_key": f"cat_tx_{uuid.uuid4().hex}"
        })

        # 4. Filter transactions by category_id
        filtered_res = self.client.get(f"/api/transactions?category_id={cat_id}", headers=self.headers)
        self.assertEqual(filtered_res.status_code, 200)
        filtered_txs = json.loads(filtered_res.data)["transactions"]
        self.assertTrue(len(filtered_txs) >= 1)
        self.assertEqual(filtered_txs[0]["category_id"], cat_id)


if __name__ == "__main__":
    unittest.main()

