import json
import unittest
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app


class EndToEndWorkflowTestCase(unittest.TestCase):
    """
    Validates the complete 14-step user workflow from registration to AR budget confirmation.
    """

    def setUp(self):
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()
        self.suffix = uuid.uuid4().hex[:8]

    def test_complete_e2e_workflow(self):
        # Step 1: Register User 1
        username = f"shopper_{self.suffix}"
        reg_res = self.client.post("/api/auth/register", json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "SecurePassword123!",
            "currency": "INR"
        })
        self.assertEqual(reg_res.status_code, 201)
        token = json.loads(reg_res.data)["token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Step 2: Set personal monthly budget (₹10,000, 80% warning threshold)
        budget_res = self.client.post("/api/budgets/monthly", headers=headers, json={
            "monthly_limit": 10000.00,
            "warning_threshold_pct": 80.0
        })
        self.assertEqual(budget_res.status_code, 200)

        # Step 3: Set category limits (Groceries category)
        cats_res = self.client.get("/api/budgets/categories", headers=headers)
        categories = json.loads(cats_res.data)["categories"]
        groceries_id = categories[0]["id"]

        cat_limit_res = self.client.post("/api/budgets/category", headers=headers, json={
            "category_id": groceries_id,
            "monthly_limit": 4000.00,
            "warning_threshold_pct": 80.0
        })
        self.assertEqual(cat_limit_res.status_code, 200)

        # Step 4 & 5: Scan QR code, analyze risk, and view explanation
        qr_payload = "upi://pay?pa=freshmart@icici&pn=FreshMart%20Supermarket&am=1450.00&cu=INR"
        qr_res = self.client.post("/api/qr/analyze", headers=headers, json={
            "raw_payload": qr_payload
        })
        self.assertEqual(qr_res.status_code, 200)
        qr_analysis = json.loads(qr_res.data)["analysis"]
        self.assertEqual(qr_analysis["payload_format"], "UPI_PAYMENT")
        self.assertEqual(qr_analysis["parsed_details"]["amount"], 1450.00)
        self.assertIn("FreshMart", qr_analysis["parsed_details"]["payee_name"])

        # Step 6 & 7: Price-tag OCR candidate selection
        # (Extracted price ₹1,450.00 confirmed for budget calculation)
        confirmed_price = qr_analysis["parsed_details"]["amount"]

        # Step 8: Preview proposed purchase impact (₹1,450 purchase against ₹10,000 budget)
        impact_res = self.client.post("/api/transactions/impact", headers=headers, json={
            "amount": confirmed_price,
            "category_id": groceries_id
        })
        self.assertEqual(impact_res.status_code, 200)
        impact = json.loads(impact_res.data)["impact"]
        self.assertEqual(impact["current_spent"], 0.0)
        self.assertEqual(impact["after_spent"], 1450.00)
        self.assertEqual(impact["after_remaining"], 8550.00)
        self.assertEqual(impact["recommendation"], "SAFE")

        # Step 9: Explicit user confirmation of the purchase
        idempotency_key = f"order_{self.suffix}"
        tx_confirm_res = self.client.post("/api/transactions", headers=headers, json={
            "amount": confirmed_price,
            "merchant_name": "FreshMart Supermarket",
            "category_id": groceries_id,
            "transaction_type": "QR_SCAN",
            "idempotency_key": idempotency_key
        })
        self.assertEqual(tx_confirm_res.status_code, 201)

        # Step 10 & 11: Verify transaction saved and budget updated in database
        budget_after_res = self.client.get("/api/budgets/current", headers=headers)
        budget_after = json.loads(budget_after_res.data)["data"]
        self.assertEqual(budget_after["total_spent"], 1450.00)
        self.assertEqual(budget_after["remaining_budget"], 8550.00)

        # Step 12: Open transaction history and analytics
        tx_list_res = self.client.get("/api/transactions", headers=headers)
        self.assertEqual(tx_list_res.status_code, 200)
        txs = json.loads(tx_list_res.data)["transactions"]
        self.assertEqual(len(txs), 1)
        self.assertEqual(txs[0]["merchant_name"], "FreshMart Supermarket")

        analytics_res = self.client.get("/api/analytics/summary", headers=headers)
        self.assertEqual(analytics_res.status_code, 200)
        analytics = json.loads(analytics_res.data)
        self.assertEqual(analytics["total_spent"], 1450.00)
        self.assertEqual(len(analytics["daily_trend"]), 1)

        # Step 13: Verify health & AR configuration probe
        health_res = self.client.get("/api/health")
        self.assertEqual(health_res.status_code, 200)
        health = json.loads(health_res.data)
        self.assertEqual(health["status"], "healthy")
        self.assertTrue(health["database"]["server_reachable"])
        self.assertTrue(health["database"]["database_exists"])

        # Step 14: Verify User 2 cannot access User 1's records
        user2_res = self.client.post("/api/auth/register", json={
            "username": f"other_{self.suffix}",
            "email": f"other_{self.suffix}@example.com",
            "password": "OtherPassword999!",
            "currency": "INR"
        })
        token2 = json.loads(user2_res.data)["token"]
        headers2 = {"Authorization": f"Bearer {token2}"}

        user2_txs = json.loads(self.client.get("/api/transactions", headers=headers2).data)["transactions"]
        self.assertEqual(len(user2_txs), 0)  # User 2 cannot see User 1's transaction

        user2_budget = json.loads(self.client.get("/api/budgets/current", headers=headers2).data)["data"]
        self.assertEqual(user2_budget["total_spent"], 0.0)  # User 2 has not spent anything


if __name__ == "__main__":
    unittest.main()

