import json
import unittest
import sys
from pathlib import Path

# Ensure backend root is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app


class HealthEndpointTestCase(unittest.TestCase):
    """Verifies the health endpoint returns valid JSON and status 200."""

    def setUp(self):
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

    def test_root_endpoint(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content_type, "application/json")
        data = json.loads(response.data)
        self.assertEqual(data.get("status"), "online")
        self.assertIn("health", data.get("endpoints", {}))

    def test_health_endpoint_schema(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content_type, "application/json")

        data = json.loads(response.data)
        self.assertEqual(data.get("status"), "healthy")
        self.assertEqual(data.get("service"), "SpendSense AR Backend API")
        self.assertIn("timestamp", data)
        self.assertIn("database", data)

        db = data["database"]
        self.assertIn("server_reachable", db)
        self.assertIn("database_exists", db)
        self.assertIn("details", db)

    def test_not_found_returns_json(self):
        response = self.client.get("/api/non-existent-route-404")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.content_type, "application/json")
        data = json.loads(response.data)
        self.assertEqual(data.get("status_code"), 404)

    def test_cors_configuration(self):
        """Verifies CORS headers for localhost, VS Code remote tunnels, and rejection of untrusted origins."""
        # 1. Localhost origin allowed
        r_local = self.client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        self.assertEqual(r_local.headers.get("Access-Control-Allow-Origin"), "http://localhost:5173")

        # 2. VS Code GitHub Dev Tunnel allowed
        r_gh = self.client.get("/api/health", headers={"Origin": "https://workspace-5173.app.github.dev"})
        self.assertEqual(r_gh.headers.get("Access-Control-Allow-Origin"), "https://workspace-5173.app.github.dev")

        # 3. VS Code DevTunnels.ms allowed
        r_dt = self.client.get("/api/health", headers={"Origin": "https://workspace-5173.inc1.devtunnels.ms"})
        self.assertEqual(r_dt.headers.get("Access-Control-Allow-Origin"), "https://workspace-5173.inc1.devtunnels.ms")

        # 4. Untrusted origin blocked (no Allow-Origin header returned)
        r_evil = self.client.get("/api/health", headers={"Origin": "https://unauthorized-evil-site.com"})
        self.assertIsNone(r_evil.headers.get("Access-Control-Allow-Origin"))


if __name__ == "__main__":
    unittest.main()

