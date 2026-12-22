import json
import unittest
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app
from services.db import get_db_connection


class AuthAndIsolationTestCase(unittest.TestCase):
    """Test suite for authentication, tokens, protected endpoints, and user data isolation."""

    def setUp(self):
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        # Generate unique test usernames & emails to isolate test records
        unique_suffix = uuid.uuid4().hex[:8]
        self.user1_data = {
            "username": f"user1_{unique_suffix}",
            "email": f"user1_{unique_suffix}@example.com",
            "password": "Password123!",
            "currency": "INR"
        }
        self.user2_data = {
            "username": f"user2_{unique_suffix}",
            "email": f"user2_{unique_suffix}@example.com",
            "password": "Password456!",
            "currency": "INR"
        }

    def test_01_user_registration(self):
        """User registration with valid data returns 201 and token."""
        response = self.client.post("/api/auth/register", json=self.user1_data)
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.data)
        self.assertIn("token", data)
        self.assertIn("user", data)
        self.assertEqual(data["user"]["username"], self.user1_data["username"])
        self.assertNotIn("password", data["user"])
        self.assertNotIn("password_hash", data["user"])

        # Duplicate username rejection
        dup_res = self.client.post("/api/auth/register", json=self.user1_data)
        self.assertEqual(dup_res.status_code, 409)

    def test_02_login_and_password_validation(self):
        """Valid login returns 200 and token; invalid login returns 401."""
        # Register user
        reg_res = self.client.post("/api/auth/register", json=self.user1_data)
        self.assertEqual(reg_res.status_code, 201)

        # Login with valid credentials
        login_res = self.client.post("/api/auth/login", json={
            "username": self.user1_data["username"],
            "password": self.user1_data["password"]
        })
        self.assertEqual(login_res.status_code, 200)
        data = json.loads(login_res.data)
        self.assertIn("token", data)

        # Login with incorrect password
        bad_res = self.client.post("/api/auth/login", json={
            "username": self.user1_data["username"],
            "password": "WrongPassword999"
        })
        self.assertEqual(bad_res.status_code, 401)

    def test_03_protected_endpoints_require_token(self):
        """Protected endpoints reject requests without a valid Bearer token."""
        # Budgets current endpoint without token
        res = self.client.get("/api/budgets/current")
        self.assertEqual(res.status_code, 401)

        # Transactions endpoint without token
        tx_res = self.client.get("/api/transactions")
        self.assertEqual(tx_res.status_code, 401)

        # Me endpoint without token
        me_res = self.client.get("/api/auth/me")
        self.assertEqual(me_res.status_code, 401)

    def test_04_user_data_isolation(self):
        """Verify User B cannot see or access User A's private transactions or budgets."""
        # 1. Register User A and create a transaction
        reg_a = self.client.post("/api/auth/register", json=self.user1_data)
        token_a = json.loads(reg_a.data)["token"]

        headers_a = {"Authorization": f"Bearer {token_a}"}

        # Set User A budget
        self.client.post("/api/budgets/monthly", headers=headers_a, json={
            "monthly_limit": 5000,
            "warning_threshold_pct": 80
        })

        # User A transaction
        self.client.post("/api/transactions", headers=headers_a, json={
            "amount": 750.00,
            "merchant_name": "User A Private Store",
            "transaction_type": "MANUAL",
            "idempotency_key": f"tx_user_a_{uuid.uuid4().hex}"
        })

        # 2. Register User B
        reg_b = self.client.post("/api/auth/register", json=self.user2_data)
        token_b = json.loads(reg_b.data)["token"]
        headers_b = {"Authorization": f"Bearer {token_b}"}

        # User B queries transactions
        txs_b_res = self.client.get("/api/transactions", headers=headers_b)
        self.assertEqual(txs_b_res.status_code, 200)
        txs_b = json.loads(txs_b_res.data)["transactions"]

        # Ensure User B sees ZERO transactions from User A
        user_a_stores = [tx for tx in txs_b if tx["merchant_name"] == "User A Private Store"]
        self.assertEqual(len(user_a_stores), 0)

        # User B queries their own budget overview
        budget_b_res = self.client.get("/api/budgets/current", headers=headers_b)
        self.assertEqual(budget_b_res.status_code, 200)
        budget_b = json.loads(budget_b_res.data)["data"]

        # User B has spent 0
        self.assertEqual(budget_b["total_spent"], 0.0)


if __name__ == "__main__":
    unittest.main()

