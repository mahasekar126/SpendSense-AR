# SpendSense AR - Architecture Specification

## 1. High-Level Architecture Overview

```
+-----------------------------------------------------------------------------------+
|                                PHYSICAL WORLD                                     |
|           [Merchant QR Code]              [Physical Paper Receipt]                |
+-----------------------------------------------------------------------------------+
                                  | (Camera Optics)
                                  v
+-----------------------------------------------------------------------------------+
|                        ANDROID CLIENT HARDWARE & BROWSER                          |
|                                                                                   |
|  +----------------------------------+  +---------------------------------------+  |
|  |     Camera Feed / MediaStream    |  |     ARCore / Google Play AR Services  |  |
|  +----------------------------------+  +---------------------------------------+  |
|                  |                                         |                      |
|                  v                                         v                      |
|  +----------------------------------+  +---------------------------------------+  |
|  |      Computer Vision Layer       |  |          WebXR Device API             |  |
|  |  - jsQR (Frame-by-frame scanner) |  |  - Session: 'immersive-ar'           |  |
|  |  - Tesseract.js (Worker OCR)     |  |  - WebXR Hit-Test & Plane Detection   |  |
|  +----------------------------------+  +---------------------------------------+  |
|                  |                                         |                      |
|                  +--------------------+ +------------------+                      |
|                                       | |                                         |
|                                       v v                                         |
|  +-----------------------------------------------------------------------------+  |
|  |                     Three.js WebGL Rendering Engine                         |  |
|  |  - 3D Dynamic Budget Halo (Green / Amber / Red)                             |  |
|  |  - Real-world 6DoF Spatial Anchoring (No fixed 2D screens)                  |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
                                         |
                                         | JSON / REST via HTTPS
                                         v
+-----------------------------------------------------------------------------------+
|                            FLASK BACKEND REST API                                 |
|                                                                                   |
|  +----------------------------------+  +---------------------------------------+  |
|  |        Routes & Controllers      |  |         Business Logic Services       |  |
|  |  - GET /api/health               |  |  - Budget Engine (spent vs limit)     |  |
|  |  - POST /api/transactions        |  |  - QR Cryptographic & Format Verifier |  |
|  |  - GET /api/budgets/status       |  |  - User Authentication & Auth Tokens  |  |
|  +----------------------------------+  +---------------------------------------+  |
|                                         |                                         |
|                                         v                                         |
|  +-----------------------------------------------------------------------------+  |
|  |         Database Service (mysql-connector-python with pure-Python mode)      |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
                                         |
                                         | MySQL Protocol (Port 3306)
                                         v
+-----------------------------------------------------------------------------------+
|                          MYSQL 8.0 RELATIONAL DATABASE                            |
|                                                                                   |
|  [users] <--- [user_budgets] ---> [budget_categories] <--- [transactions]         |
|                                                                   |               |
|                                                    [qr_verification_records]      |
+-----------------------------------------------------------------------------------+
```

---

## 2. Augmented Reality: Critical Technical Distinction

### 2.1 The Common Fallacy: Three.js Is Not AR
A frequent mistake in web projects is utilizing Three.js in front of an HTML `<video>` element and claiming it constitutes "Augmented Reality". 
- Three.js is exclusively a **3D WebGL rendering pipeline and scene graph**.
- Three.js by itself has **no spatial perception, no SLAM (Simultaneous Localization and Mapping), no metric scale calibration, no feature-point tracking, and no plane detection**.
- Placing a 3D object at static viewport coordinates `(x, y, -2)` on top of camera video is simply a **2D HUD (Heads-Up Display)**, not authentic AR.

### 2.2 Genuine AR Architecture for SpendSense AR
SpendSense AR requires true 6-Degree-of-Freedom (6DoF) spatial anchoring anchored to physical surfaces.

```
+--------------------------------------------------------------------+
| Genuine AR Pipeline: WebXR + ARCore                                |
+--------------------------------------------------------------------+
| 1. Device Check: navigator.xr.isSessionSupported('immersive-ar')   |
| 2. Session Request: navigator.xr.requestSession('immersive-ar', {  |
|      requiredFeatures: ['hit-test', 'local-floor']                 |
|    })                                                              |
| 3. Hardware Interop: Browser negotiates with Google Play Services   |
|    for AR (ARCore) on Android.                                     |
| 4. Raycasting & Hit Testing: xrHitTestSource casts rays from       |
|    screen center onto real-world point clouds / detected planes.   |
| 5. Spatial Matrix: Real-world surface transform matrix is fed into |
|    Three.js camera & mesh matrix for millimeter-accurate anchoring.|
+--------------------------------------------------------------------+
```

### 2.3 Compatibility & Fallback Matrix
| Capability | WebXR Device API (Android Chrome) | Native Android Bridge (Kotlin/ARCore) |
| :--- | :--- | :--- |
| **Primary Platform** | Google Chrome for Android (v81+) | Native Android Application / WebView |
| **Underlying Engine** | Google Play Services for AR (ARCore) | Google Play Services for AR (ARCore) |
| **Tracking Quality** | 6DoF, Plane Detection, Hit-Testing | 6DoF, Plane Detection, Hit-Testing, Depth API |
| **Deployment Simplicity** | Instant web delivery, zero APK install | Requires APK compilation and installation |
| **Strategy for Rebuild** | Primary target: WebXR `immersive-ar` | Secondary fallback if browser WebXR is blocked |

---

## 3. Computer Vision & Data Extraction Architecture

### 3.1 QR Code Decoding Pipeline
- **Library**: `jsQR` (pure JavaScript, browser-native).
- **Execution**: Continuous frame grab via `CanvasRenderingContext2D.getImageData()` during scanning mode.
- **Parsing**:
  - UPI Payment Payloads: `upi://pay?pa=<vpa>&pn=<name>&am=<amount>&cu=INR`
  - EMVCo QR Code payloads (BER-TLV structured format used by payment networks).
  - Web URL payloads with parameter verification.
- **Integrity Principle**: A QR code is **never** flagged as fraudulent or invalid without structural or cryptographic evidence. If an unknown payload is scanned, it is marked as `UNVERIFIED` and presented to the user for manual inspection.

### 3.2 Receipt Text & Price Extraction Pipeline
- **Library**: `Tesseract.js` (WebAssembly-compiled OCR).
- **Execution**: Offloaded to a dedicated Web Worker thread to prevent locking the Three.js 60 FPS animation loop.
- **Integrity Principle**: If OCR cannot identify an explicit currency amount or confidence score falls below threshold (< 70%), the system prompts the user to enter the amount manually. It will **never** guess or hallucinate prices.

---

## 4. Backend & Database Architecture

### 4.1 Flask Application Layer
- Lightweight REST API structured with Blueprints.
- Application factory pattern (`create_app`) for isolated test and production environments.
- Python 3.14 compatibility: `mysql-connector-python` is explicitly configured to use `use_pure=True` socket communication to bypass C-extension runtime ABI issues on bleeding-edge Python versions.

### 4.2 Database Schema Relations
- **`users`**: Core account identity with password hash storage (using salted cryptographic hashing). Plaintext passwords are strictly forbidden.
- **`budget_categories`**: Master dictionary of spending categories (Groceries, Dining, etc.).
- **`user_budgets`**: Budget limits per category with user-configurable warning threshold percentages (default 80%).
- **`transactions`**: Immutable ledger of spending events with explicit status flags (`PENDING`, `CONFIRMED`, `CANCELLED`).
- **`qr_verification_records`**: Cryptographic payload logs preserving raw QR strings and parsed merchant identities for auditability.

---

## 5. Security & Privacy Guarantees
1. **Zero Secret Storage in Repositories**: All database credentials, JWT keys, and configuration secrets are managed via `.env` and excluded via `.gitignore`.
2. **Explicit User Confirmation**: No transaction is recorded into the persistent ledger without explicit user interaction.
3. **Camera Stream Privacy**: Camera video streams remain strictly on the client device inside memory and are never transmitted to backend servers. Only parsed textual QR strings and extracted receipt amounts are transmitted.

