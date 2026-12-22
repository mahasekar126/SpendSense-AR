# SpendSense AR - Project Plan & Roadmap

## 1. Executive Summary
SpendSense AR is a personal financial intelligence and budget enforcement system utilizing augmented reality (AR) and computer vision (CV). The system bridges real-world consumer transactions (such as scanning merchant QR codes or physical receipts) with real-time budget analytics, projecting contextual financial health metrics directly into the user's physical field of view before a spending decision is executed.

---

## 2. Core Architectural Tenets
1. **Separation of Concerns**: Strict decoupling across frontend visualization, backend calculation/validation, computer vision processing, and database persistence.
2. **Authentic AR**: Zero simulation of AR on arbitrary fixed 2D screens. WebXR Device API with ARCore tracking or native Android ARCore bridges are required for plane detection and 6DoF spatial anchors.
3. **No Fabricated Data**: If an OCR scan cannot decipher prices or a QR payload is corrupted, the system surfaces human-in-the-loop fallback confirmation rather than guessing.
4. **Explicit Authorization**: Transactions are never silently committed to the ledger without deliberate user confirmation.
5. **Robust Audit Trails**: Scanned QR codes and receipts maintain verifiable cryptographic and structural audit records.

---

## 3. Project Delivery Milestones

```
+--------------------------------------------------------------------------------+
| SpendSense AR Delivery Roadmap                                                 |
+--------------------------------------------------------------------------------+
| Phase 1: Project Foundation & Baseline Verification                            |
|          [COMPLETED: Monorepo, Flask API, Vite, Three.js, DB Schema, Git]      |
+--------------------------------------------------------------------------------+
                                      |
                                      v
+--------------------------------------------------------------------------------+
| Phase 2: Relational Database & Financial Engine                                |
|          - MySQL database setup & table provisioning                           |
|          - Secure user authentication (Argon2 / bcrypt password hashing)       |
|          - Budget calculation engine: category thresholds & period rollups     |
+--------------------------------------------------------------------------------+
                                      |
                                      v
+--------------------------------------------------------------------------------+
| Phase 3: Computer Vision Pipeline (QR & OCR)                                   |
|          - Client-side camera stream capture with permissions negotiation      |
|          - jsQR pipeline for instant UPI & EMVCo QR code extraction            |
|          - Tesseract.js worker thread for client-side receipt amount OCR       |
|          - Backend verification & merchant registry cross-referencing          |
+--------------------------------------------------------------------------------+
                                      |
                                      v
+--------------------------------------------------------------------------------+
| Phase 4: Augmented Reality & Spatial UI (Android / WebXR)                      |
|          - Device capability negotiation (WebXR `immersive-ar` session)        |
|          - ARCore plane detection & hit-testing integration                    |
|          - Three.js 3D spatial anchor placement for budget status indicators   |
|          - Native Android fallback bridge evaluation                           |
+--------------------------------------------------------------------------------+
                                      |
                                      v
+--------------------------------------------------------------------------------+
| Phase 5: Transaction Lifecycle & Decision Confirmation                         |
|          - Interactive AR spending recommendation (Safe / Caution / Over-limit)|
|          - User transaction confirmation & receipt logging                     |
|          - Real-time budget update synchronization                             |
+--------------------------------------------------------------------------------+
                                      |
                                      v
+--------------------------------------------------------------------------------+
| Phase 6: Hardware Testing, Validation & Hardening                              |
|          - Physical Android device field testing                               |
|          - Lighting variations, OCR noise, and QR scan angle tolerance tests   |
|          - Performance profiling (target >= 30 FPS in AR camera mode)          |
+--------------------------------------------------------------------------------+
```

---

## 4. Phase-by-Phase Technical Specifications

### Phase 1: Project Foundation & Baseline Verification (Current)
- Establish monorepo structure at `D:\SpendSenseAR`.
- Isolate Python backend in `.venv` with `Flask`, `Flask-CORS`, `mysql-connector-python`, `python-dotenv`.
- Scaffold vanilla JavaScript Vite application with `Three.js`, `jsQR`, `Tesseract.js`.
- Design relational database schema in `database/schema.sql` covering users, categories, budgets, transactions, and QR logs.
- Provide automated health endpoint testing and setup documentation.

### Phase 2: Relational Database & Financial Engine
- Apply `database/schema.sql` into local MySQL server.
- Implement REST API endpoints:
  - `POST /api/auth/register` & `POST /api/auth/login` (JWT token issuance).
  - `GET /api/budgets/status` (computes total spent vs category limit for the active period).
  - `POST /api/budgets` (define / update category limits).
  - `GET /api/transactions` & `POST /api/transactions` (manual and verified additions).

### Phase 3: Computer Vision Pipeline
- WebRTC camera video capture feed (`navigator.mediaDevices.getUserMedia`).
- Zero-allocation canvas image sampling for real-time QR detection with `jsQR`.
- Regex and structural parsers for standard QR formats:
  - UPI payment strings (`upi://pay?pa=...&pn=...&am=...`)
  - EMVCo QR merchant strings
  - Plain URLs and merchant payment tokens
- WebWorker-backed `Tesseract.js` OCR engine to extract amounts from photographed receipts without freezing the UI thread.

### Phase 4: AR Tracking & Spatial Visualization
- Target platform: Google Chrome on ARCore-supported Android devices.
- Feature detection for `navigator.xr.isSessionSupported('immersive-ar')`.
- Establish WebXR hit-test source (`XRSession.requestHitTestSource`).
- Anchor Three.js 3D budget halos (color-coded green, amber, red based on budget head-room) over the detected merchant payment counter or QR code coordinate.

### Phase 5: Transaction Lifecycle & Decision Confirmation
- Pre-purchase impact simulation: `Projected Spending = Current Category Spent + Scanned Amount`.
- Real-time alert if transaction will breach warning threshold (e.g. 80%) or maximum monthly limit.
- Modal dialog for user confirmation before writing `status = 'CONFIRMED'` to MySQL transactions table.

### Phase 6: Verification & Hardening
- Measure frame budget: WebXR render loop <= 16.6ms (60 FPS) or <= 33.3ms (30 FPS).
- Test resilience against network disconnects, invalid QR payloads, low-light receipt photography, and uncalibrated phone sensors.

