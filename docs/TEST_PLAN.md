# SpendSense AR - Verification & Test Plan

## 1. Testing Philosophy & Strict Principles
SpendSense AR adheres to rigorous engineering verification rules:
1. **Never claim a test passed unless it was actually executed** and verified via system output.
2. **Test incrementally**: Verify unit components in isolation before running integration tests.
3. **Deterministic assertions**: Avoid flaky assertions dependent on network conditions or unseeded random values.
4. **Audit trail for CV & OCR**: Computer vision and OCR routines must be verified against synthetic and real sample datasets with explicit accuracy metrics.

---

## 2. Test Suites & Coverage Matrix

### 2.1 Backend Unit & Integration Tests (`backend/tests/`)
| Test ID | Test Case | Target Component | Success Criteria |
| :--- | :--- | :--- | :--- |
| **BE-01** | `test_root_endpoint` | Flask Root (`/`) | Returns HTTP 200, valid JSON with `status: online`. |
| **BE-02** | `test_health_endpoint_schema` | Health Route (`/api/health`) | Returns HTTP 200, valid JSON containing `service`, `timestamp`, and `database` status. |
| **BE-03** | `test_not_found_returns_json` | Error Handler (404) | Returns HTTP 404 with JSON schema `{error, message, status_code}`. |
| **BE-04** | `test_db_probe_graceful_handling` | `services/db.py` | Does not raise unhandled exception when MySQL is unauthenticated; reports structured diagnosis. |
| **BE-05** | `test_budget_threshold_calculation` | Budget Engine (Phase 2) | Correctly flags when spending exceeds warning threshold percentage and hard monthly limit. |

### 2.2 Frontend Diagnostics & Bundle Verification (`frontend/`)
| Test ID | Test Case | Target Component | Success Criteria |
| :--- | :--- | :--- | :--- |
| **FE-01** | `test_vite_production_build` | Vite Bundler | `npm run build` completes with exit code 0 without bundling syntax errors. |
| **FE-02** | `test_threejs_initialization` | Three.js WebGL Scene | WebGL context successfully created; renders 3D budget torus and icosahedron. |
| **FE-03** | `test_jsqr_module_load` | jsQR Library | `typeof jsQR === 'function'`, successfully decodes standard test matrix bytes. |
| **FE-04** | `test_tesseract_worker_init` | Tesseract.js | Web Worker engine initializes without CORS or script loading blockage. |
| **FE-05** | `test_backend_fetch_integration` | API Client | Browser fetch requests `http://127.0.0.1:5000/api/health` and displays JSON. |

### 2.3 Computer Vision & OCR Test Matrix (Phase 3)
| Test ID | Test Scenario | Input Data | Expected Behavior |
| :--- | :--- | :--- | :--- |
| **CV-01** | Standard UPI QR Code | Clean 256x256 QR code | Decodes `pa`, `pn`, and `am` with 100% precision. |
| **CV-02** | Skewed / Angled QR Code | QR tilted at 35-degree angle | Accurately localizes position markers without data corruption. |
| **CV-03** | Damaged / Unreadable QR | QR with > 40% occlusion | Returns `null` without crashing; prompts user for realignment. |
| **CV-04** | Clear Printed Receipt OCR | High-contrast thermal receipt | Extracts total amount with >= 90% confidence. |
| **CV-05** | Blurry / Low-Light Receipt | Blurry camera capture | Returns low confidence warning (< 70%); prompts user for manual entry without fabricating numbers. |

### 2.4 Augmented Reality & WebXR Device Verification (Phase 4)
| Test ID | Test Scenario | Environment | Target Metric |
| :--- | :--- | :--- | :--- |
| **AR-01** | WebXR Support Detection | Android Chrome | `navigator.xr.isSessionSupported('immersive-ar')` returns `true`. |
| **AR-02** | ARCore Service Validation | Android Device | Google Play Services for AR detected and initialized. |
| **AR-03** | Plane Hit-Testing | Physical Desk / Countertop | `XRSession.requestHitTestSource` returns valid raycast intersections on physical plane. |
| **AR-04** | Spatial Anchor Stability | User moving 1 meter around anchor | Projected 3D budget halo stays anchored within <= 2cm visual drift. |
| **AR-05** | Framerate & Thermal Stability | Continuous 5-minute AR session | Maintains >= 30 FPS without thermal throttling or severe frame drops. |

---

## 3. How to Execute Test Suites

### Running Backend Unit Tests
```bash
cd D:\SpendSenseAR\backend
.\.venv\Scripts\python.exe tests\test_health.py
```

### Running Frontend Build & Verification
```bash
cd D:\SpendSenseAR\frontend
npm.cmd run build
```

