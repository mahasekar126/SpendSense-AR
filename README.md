# SpendSense-AR

[![Python](https://img.shields.io/badge/Python-3.10%2B%20(tested%203.14)-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.1%2B-000000?logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0%2B-4479A1?logo=mysql&logoColor=white)](https://www.mysql.com/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Three.js](https://img.shields.io/badge/Three.js-0.186-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![WebXR](https://img.shields.io/badge/AR-WebXR%20%2B%203D%20Preview-blueviolet)](https://immersiveweb.dev/)
[![OCR](https://img.shields.io/badge/OCR-Tesseract.js%207-5C6BC0)](https://tesseract.projectnaptha.com/)
[![QR](https://img.shields.io/badge/QR-jsQR-10B981)](https://github.com/cozmo/jsQR)

> An interactive **Augmented Reality & Financial Safety** web application combining real-time **QR code risk assessment**, **automatic price-tag & receipt OCR**, **authoritative MySQL-backed budget tracking**, and **3D / WebXR budget-impact visualization**.

---

## 📖 Project Overview

**SpendSense-AR** connects physical point-of-sale interactions (merchant QR codes, UPI payment payloads, product price tags, and bills) with real-time personal budget intelligence. Before a user confirms a purchase or interacts with a scanned QR code, the application evaluates potential risks and computes the exact financial impact against the user's monthly and category spending limits—rendering interactive 3D visualizations directly over the live camera feed, with **WebXR `immersive-ar` surface placement** on supported ARCore-compatible Android browsers.

> [!NOTE]
> **Implementation Stack Note:** This repository is implemented as a **full-stack web application** using **Vite + Vanilla JavaScript + Three.js + WebXR + jsQR + Tesseract.js** on the frontend and **Python (Flask) + MySQL 8.0** on the backend (rather than Unity/C#/SQLite). All documentation below reflects the actual implemented codebase.

---

## ❗ Problem Statement

Everyday shoppers and digital payment users face two recurring challenges:
1. **Low financial visibility at the moment of purchase:** Users often buy items without immediately seeing how the expense affects their remaining monthly or category budget.
2. **Unsafe or deceptive QR codes:** Phishing URLs, dangerous URI schemes, raw-IP links, and incomplete UPI payment QR codes expose users to financial fraud and accidental transfers.

SpendSense-AR addresses both problems inside a single camera-first experience before money is spent.

---

## 🎯 Objectives

1. **Visualize spending and remaining budget in 3D / AR** directly over the live camera view (with WebXR surface placement where supported).
2. **Help users understand the financial impact of each individual purchase** (current purchase amount vs. cumulative monthly spending and remaining balance).
3. **Continuously scan UPI payment and URL QR codes** and evaluate heuristic risk indicators before the user interacts with them.
4. **Surface clear warnings, reasons, and precautions** for suspicious QR payloads and budget-threshold crossings.
5. **Encourage responsible spending and safer digital payments** by keeping previews non-destructive and requiring explicit user confirmation before recording transactions.

---

## ✨ Key Features

| Module / Area | Feature | Status / Details |
| :--- | :--- | :--- |
| **Module 1: QR Risk Detection** | Continuous camera QR scanning (`jsQR`) | Auto-scans live video with duplicate-frame suppression, image upload, and manual text/URL fallback. Never auto-opens URLs. |
| **QR Heuristic Analyzer** | Explainable risk scoring (`0–100`) | Inspects UPI payment fields (`pa`, `pn`, `am`), Wi-Fi payloads, dangerous URI schemes (`javascript:`, `data:`, `vbscript:`, `intent:`), HTTP vs HTTPS, raw IP hosts, embedded `@` credentials, suspicious extensions/TLDs, phishing keywords, excessive subdomains, and Punycode (`xn--`). |
| **QR 3D Risk Object** | Interactive Three.js security visualization | Renders a 3D risk object and info card over the live camera with distinct visual states for **Low Risk**, **Suspicious**, and **High Risk**, plus QR audit history persisted in MySQL. |
| **Module 2: Price-Tag & Bill OCR** | Client-side Tesseract.js scanning | Auto-processes camera frames (plus Capture Now, Retry, and Upload Image). Supports Indian currency formats (`₹300`, `Rs. 300`, `300/-`), prioritizes selling-price labels (`OUR PRICE`, `OFFER PRICE`, `SELLING PRICE`, `MRP`), isolates bill payable totals, and rejects unrelated numbers (clocks, percentages, barcodes). |
| **Authoritative Budget Engine** | Server-side calculation pipeline | Uses Python `Decimal` arithmetic on the backend against real MySQL records. Computes before/after spending, remaining balance, utilization %, category limits, and warnings without saving during preview. |
| **Category-Specific 3D Objects** | Detailed procedural Three.js models | Dedicated 3D scenes for **Groceries**, **Food & Dining**, **Shopping**, **Travel & Transportation**, **Entertainment**, **Healthcare**, **Education**, **Utilities & Bills**, and **General**, paired with a high-contrast `2048×1360` unlit Budget Impact card. |
| **WebXR AR & Fallback Preview** | Honest AR capability detection | Supports WebXR `immersive-ar` with hit-testing and placement reticle on compatible Android browsers over HTTPS. On unsupported/desktop browsers, clearly displays `3D Camera Overlay Preview — AR tracking unavailable on this device`. |
| **Transactions & Idempotency** | Explicit confirmation workflow | Records confirmed purchases (`MANUAL`, `QR_SCAN`, `RECEIPT_OCR`) only after user confirmation, using unique `idempotency_key` protection against duplicate submissions. |
| **History, Analytics & Alerts** | Financial dashboard | Category/date-filtered transaction history, monthly utilization overview, daily trend analytics, and threshold/overspending alerts. |
| **Auth & Data Isolation** | Secure user accounts | Registration/login with Werkzeug `scrypt` password hashing, signed `itsdangerous` Bearer tokens (7-day expiry), and per-user database query isolation. |
| **Remote Sharing Support** | Configurable API base URL & CORS | Frontend supports `VITE_API_BASE_URL` (defaults to `http://127.0.0.1:5000/api`), and Flask CORS securely allows localhost plus VS Code Dev Tunnels / GitHub Codespaces domains without using wildcard `*`. |

---

## 🔄 How the Application Works

1. **Authenticate:** Users register or sign in to receive a signed Bearer token. All financial and QR history data is isolated per user in MySQL.
2. **Configure Budgets:** Users set an overall monthly budget limit, a warning threshold percentage (default `80%`, customizable from `1%` to `100%`), and optional per-category spending limits.
3. **Module 1 — QR Risk Assessment:**
   - The camera starts automatically and decodes QR frames using `jsQR` (with duplicate suppression cooldown).
   - Decoded payloads are sent to `POST /api/qr/analyze`, scored using transparent heuristic rules, and saved to `qr_verification_records`.
   - A 3D risk object and high-contrast assessment panel appear directly over the live camera feed.
   - Scanned URLs are **never** opened automatically; if a QR payload contains a product price or UPI amount, users can jump into budget impact preview.
4. **Module 2 — Price-Tag / Bill Scanning & Budget Impact:**
   - Live video frames are periodically processed by a reusable `Tesseract.js` worker with bounded timeout protection and OCR candidate diagnostics.
   - Once a valid, stable selling price or final payable bill amount is extracted, the frontend calls `POST /api/transactions/impact` (read-only preview).
   - The backend computes exact `Decimal` impact metrics and returns `SAFE`, `CAUTION`, or `OVER_BUDGET` along with any warnings.
   - A category-specific 3D model and crisp `2048×1360` Budget Impact card render directly over the live camera view (or can be placed on a physical surface via WebXR hit-test on supported Android devices).
5. **Confirm & Track:** Only when the user clicks **Confirm & Save Purchase** does `POST /api/transactions` insert the transaction (protected by an `idempotency_key`), updating History, Analytics, and Alerts.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A["Physical World<br/>(Merchant QR / Price Tag / Receipt)"] -->|Camera Stream| B["Browser Client<br/>(Vite + Vanilla JS)"]

    subgraph Frontend["Frontend (Port 5173)"]
        B --> C["jsQR Decoder<br/>(QR Risk Scanner)"]
        B --> D["Tesseract.js Worker<br/>(OCR Price/Bill Extractor)"]
        B --> E["Three.js + WebXR<br/>(3D Objects & Hit-Test AR)"]
        C --> F["Central API Client<br/>(api.js + VITE_API_BASE_URL)"]
        D --> F
        E --> F
    end

    F -->|HTTPS / JSON + Bearer Token| G

    subgraph Backend["Flask REST API (Port 5000)"]
        G["Routes / Blueprints<br/>health, auth, budgets,<br/>transactions, qr, analytics"]
        G --> H["Services Layer<br/>auth_service, budget_service,<br/>qr_analyzer, db"]
    end

    H -->|mysql-connector-python| I[("MySQL 8.0 Database<br/>spendsense_ar")]
```

### API Endpoints

| Prefix / Route | Methods | Purpose |
| :--- | :--- | :--- |
| `/` | `GET` | API service metadata and endpoint catalog |
| `/api/health` | `GET` | Backend health and MySQL database readiness probe |
| `/api/auth/register`, `/login`, `/me`, `/logout` | `POST`, `GET` | Account registration, login, session info, logout |
| `/api/budgets/current`, `/categories`, `/monthly`, `/category` | `GET`, `POST` | Budget overview, categories, monthly & category limits |
| `/api/transactions/impact` | `POST` | Non-destructive server-side purchase impact preview |
| `/api/transactions` | `GET`, `POST` | List filtered transactions; confirm & save new purchase |
| `/api/qr/analyze`, `/extract-product`, `/history` | `POST`, `GET` | QR risk assessment, product/price extraction, scan history |
| `/api/analytics/summary` | `GET` | Monthly spending summary and daily spending timeline |

### Database Schema (`database/schema.sql`)

| Table | Responsibility |
| :--- | :--- |
| `users` | User accounts, `scrypt` password hashes, preferred currency (`INR` default) |
| `budget_categories` | 9 seeded categories (`Groceries`, `Dining & Food`, `Transportation`, `Utilities & Bills`, `Entertainment`, `Healthcare`, `Education`, `Shopping`, `Miscellaneous`) |
| `user_budgets` | Overall monthly limits (`category_id IS NULL`) and category limits with warning thresholds |
| `transactions` | Confirmed/pending/cancelled expenses with `transaction_type` and unique `idempotency_key` |
| `qr_verification_records` | Audit log of scanned QR payloads, risk levels, scores, JSON reasons, and notes |

---

## 🛠️ Technology Stack

### Frontend
- **Build Tool:** Vite (`^8.3.5`)
- **Language:** JavaScript (ES Modules), HTML5, CSS3
- **3D Rendering & AR:** Three.js (`^0.186.1`), WebXR Device API (`immersive-ar` + `hit-test`)
- **QR Scanning:** `jsqr` (`^1.4.0`)
- **OCR:** `tesseract.js` (`^7.0.0`)
- **Testing:** Node.js built-in test runner (`node --test`)

### Backend
- **Language:** Python 3.10+ (tested on Python 3.14.9)
- **Web Framework:** Flask (`>=3.1.0,<4.0.0`), `flask-cors` (`>=6.0.0,<7.0.0`)
- **Database Driver:** `mysql-connector-python` (`>=26.10.0,<27.0.0`) with pure-Python mode
- **Configuration:** `python-dotenv` (`>=1.2.0,<2.0.0`)
- **Auth & Security:** Werkzeug (`scrypt` hashing), `itsdangerous` (`URLSafeTimedSerializer`)
- **Testing:** Python `unittest`

### Database
- **RDBMS:** MySQL 8.0+ (`spendsense_ar` schema, `utf8mb4_unicode_ci`)

---

## 📁 Project Structure

```text
SpendSense-AR/
├── backend/
│   ├── app.py                     # Flask application factory, CORS & JSON error handlers
│   ├── config.py                  # Environment loader, HOST/PORT & safe CORS origin rules
│   ├── requirements.txt           # Python dependencies
│   ├── .env.example               # Safe backend environment template
│   ├── models/                    # Package placeholder for models
│   ├── routes/
│   │   ├── health.py              # /api/health endpoint
│   │   ├── auth.py                # /api/auth endpoints
│   │   ├── budgets.py             # /api/budgets endpoints
│   │   ├── transactions.py        # /api/transactions & /impact endpoints
│   │   ├── qr.py                  # /api/qr endpoints
│   │   └── analytics.py           # /api/analytics endpoints
│   ├── services/
│   │   ├── db.py                  # MySQL connection helper & schema initialization
│   │   ├── auth_service.py        # scrypt hashing & Bearer token verification
│   │   ├── budget_service.py      # Authoritative Decimal budget calculations
│   │   └── qr_analyzer.py         # Heuristic QR risk analysis & product extraction
│   └── tests/
│       ├── test_health.py
│       ├── test_auth_and_isolation.py
│       ├── test_budget_and_transactions.py
│       ├── test_financial_regression.py
│       ├── test_qr_and_risk.py
│       └── test_end_to_end_workflow.py
├── database/
│   └── schema.sql                 # MySQL 8.0 DDL schema & 9 seeded categories
├── docs/
│   ├── ARCHITECTURE.md            # Detailed architecture & WebXR notes
│   ├── PROJECT_PLAN.md            # Development roadmap
│   ├── TEST_PLAN.md               # Test plan
│   └── screenshots/               # Application UI screenshots (rendered in README)
├── frontend/
│   ├── index.html                 # Vite web entry point
│   ├── package.json               # Frontend dependencies & scripts
│   ├── package-lock.json
│   ├── .env.example               # Safe frontend API base URL template
│   ├── .gitignore                 # Frontend ignore rules
│   ├── public/                    # Static icons (favicon.svg, icons.svg)
│   └── src/
│       ├── main.js                # App router, navbar & screen coordinator
│       ├── api.js                 # Central API client with VITE_API_BASE_URL support
│       ├── state.js               # Global app state, currency formatting & toasts
│       ├── style.css              # Responsive dark-mode UI & camera overlay styles
│       ├── ocrExtractor.js        # Price-tag & bill OCR extraction + bounded worker
│       ├── visualizer3d.js        # Three.js category models, QR risk object & WebXR
│       ├── assets/                # Images & SVG assets
│       ├── screens/               # Modular UI screens
│       │   ├── welcome.js
│       │   ├── auth.js
│       │   ├── home.js
│       │   ├── budget.js
│       │   ├── qrScanner.js
│       │   ├── qrHistory.js
│       │   ├── ocrScanner.js
│       │   ├── purchaseImpact.js
│       │   ├── arView.js
│       │   ├── history.js
│       │   ├── analytics.js
│       │   ├── alerts.js
│       │   └── profile.js
│       └── tests/
│           └── test_ocr_extractor.js
├── .gitignore                     # Root ignore rules (venv, node_modules, dist, .env, etc.)
└── README.md                      # Project documentation
```

---

## ⚙️ Installation and Setup Instructions

### Prerequisites
- **Python 3.10+** (tested with Python 3.14.9)
- **Node.js 20+** and **npm** (tested with Node v24.22.1)
- **MySQL 8.0+** running locally on port `3306`

### 1. Clone the Repository
```bash
git clone https://github.com/mahasekar126/SpendSense-AR.git
cd SpendSense-AR
```

### 2. Set Up the MySQL Database
Run `database/schema.sql` in MySQL (or let `backend/services/db.py` create tables automatically on initialization):
```sql
SOURCE database/schema.sql;
```

### 3. Configure and Install the Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```
Edit `backend/.env` with your local MySQL credentials (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) and a strong `SECRET_KEY`. **Never commit `.env`.**

### 4. Install the Frontend
```powershell
cd ..\frontend
npm.cmd install
```
*(Optional for remote sharing / VS Code port forwarding)* Copy `frontend/.env.example` to `frontend/.env.local` and set `VITE_API_BASE_URL` to your forwarded Flask backend HTTPS URL ending with `/api`.

---

## ▶️ How to Run the Application

### Start the Flask Backend (Terminal 1)
**Windows PowerShell:**
```powershell
cd backend
.\.venv\Scripts\python.exe app.py
```
**Windows Command Prompt (CMD):**
```cmd
cd backend
.venv\Scripts\activate.bat
python app.py
```
- Backend runs on `http://0.0.0.0:5000` (locally reachable at `http://127.0.0.1:5000`).
- Health check: `http://127.0.0.1:5000/api/health`

### Start the Frontend Dev Server (Terminal 2)
```powershell
cd frontend
npm.cmd run dev
```
- Open `http://localhost:5173` in your browser.
- *(Note: If PowerShell blocks `npm`, use `npm.cmd run dev` instead.)*

### Remote Sharing via VS Code Port Forwarding (for Android WebXR Testing)
1. Forward both port **`5173`** (frontend) and port **`5000`** (backend) in VS Code's **Ports** panel.
2. Set port **`5000`** visibility to **Public** so the browser can reach the API.
3. Copy the forwarded HTTPS URL for port `5000` (e.g., `https://<id>-5000.devtunnels.ms`).
4. Create `frontend/.env.local`:
   ```env
   VITE_API_BASE_URL=https://<id>-5000.devtunnels.ms/api
   ```
5. Restart the Vite dev server (or rebuild with `npm.cmd run build`).
6. Open the forwarded HTTPS URL for port **`5173`** on your ARCore-compatible Android device in Chrome.

### Run Automated Tests & Production Build
```powershell
# Backend tests (unittest)
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v

# Frontend tests (Node.js test runner)
cd ..\frontend
node --test src/tests/test_ocr_extractor.js

# Frontend production build
npm.cmd run build
```

---

## 📸 Application Screenshots

These screenshots capture the live **SpendSense-AR** web application running locally against the Flask API and MySQL 8.0 database.

### 1. Welcome & Feature Overview
![SpendSense-AR Welcome Screen](docs/screenshots/01-welcome-landing.png)
*Landing screen introducing SpendSense-AR's four core capabilities: Live Budget Engine, Security-Vetted QR Scanner, Price-Tag OCR Intelligence, and Genuine WebXR AR.*

### 2. Home Dashboard
![SpendSense-AR Home Dashboard](docs/screenshots/02-home-dashboard.png)
*Authenticated monthly overview showing quick-launch module cards (Module 1, Module 2, Budget Configuration, History & Analytics), active financial alerts, and all 9 spending categories.*

### 3. Budget Configuration
![SpendSense-AR Budget Configuration](docs/screenshots/03-budget-configuration.png)
*Overall monthly spending limit setup, customizable alert threshold slider (default 80%), and per-category spending limit controls backed by MySQL.*

### 4. Module 1 — QR Code Risk Detection
![Module 1 QR Code Risk Detection](docs/screenshots/04-qr-risk-scanner.png)
*Live QR scanner view with framing reticle, scan history access, image upload, and manual text/URL fallback when camera permission is unavailable.*

### 5. Module 2 — Product Price & Budget Impact Scanner
![Module 2 Price-Tag and Bill Scanner](docs/screenshots/05-price-impact-scanner.png)
*Dual-mode OCR scanner with tabs for Price-Tag Scanner and Bill / Receipt Scanner, framing guidance, Capture Now, rescan, and image upload recovery options.*

### 6. Transaction History
![SpendSense-AR Transaction History](docs/screenshots/06-transaction-history.png)
*Confirmed purchase log with category and date-range filters.*

### 7. Spending Analytics
![SpendSense-AR Spending Analytics](docs/screenshots/07-spending-analytics.png)
*Monthly summary KPI cards, category allocation progress bars, daily spending timeline, and input method distribution.*

### 8. Budget Alerts & Notifications
![SpendSense-AR Budget Alerts](docs/screenshots/08-budget-alerts.png)
*Server-generated financial warnings and alert threshold policy configuration.*

> **Note:** Active camera WebXR `immersive-ar` surface-placement captures require an ARCore-compatible Android device running Chrome over HTTPS and can be added to `docs/screenshots/` after physical-device testing.

---

## 📊 Example Application Output

> [!IMPORTANT]
> The numbers below are **illustrative example values only** — they are **not** fixed or hardcoded in the application. SpendSense-AR always calculates results dynamically from the authenticated user's MySQL records using `backend/services/budget_service.py`.

| Metric | Example Value | Calculation / Notes |
| :--- | :--- | :--- |
| **Total Monthly Budget** | `₹3,000.00` | Configured by the user in Budget Settings |
| **Food & Dining Expense** | `₹850.00` | Scanned price (`Dining & Food` category) |
| **Remaining Budget** | `₹2,150.00` | `₹3,000.00 − ₹850.00 = ₹2,150.00` (assuming ₹0 prior spend) |
| **Budget Utilization** | `28.3%` *(solo)* / `39.5%` *(illustrative scenario)* | Formula: `(after_spent / monthly_limit) × 100`. A standalone `₹850` expense on `₹3,000` is `28.3%`; `39.5%` occurs when total monthly spend reaches `₹1,185` (e.g., `₹335` prior spend + `₹850`). |
| **Status** | `CAUTION` *(when utilization ≥ custom threshold)* | `budget_service.py` outputs `SAFE`, `CAUTION` (when `utilization >= warning_threshold_pct`, default `80%`), or `OVER_BUDGET` (when remaining `< 0` or a category limit is exceeded). |

---

## 🚀 Future Enhancements

- Integrate authoritative external threat-intelligence / Safe Browsing APIs to complement heuristic QR risk scoring.
- Add multi-currency conversion and historical month-over-month comparison views.
- Improve OCR robustness for curved, low-light, and multi-column thermal receipts.
- Add automated browser E2E testing (Playwright) and CI workflows.
- Add exportable CSV/PDF monthly spending reports.

---

## ⚠️ Limitations

- **QR risk analysis is heuristic only:** SpendSense-AR inspects URL/UPI/Wi-Fi payload structure and known phishing indicators. It does **not** verify merchant authenticity with banks or NPCI and never claims a QR code is definitively genuine or fraudulent.
- **WebXR hardware requirement:** Genuine 6DoF surface tracking requires an ARCore-compatible Android device running Chrome over HTTPS (or localhost). Desktop and unsupported browsers honestly fall back to an interactive 3D camera-overlay preview labeled as non-tracked.
- **Physical device AR verification:** Real-world surface anchoring requires manual testing on compatible physical hardware.
- **Client-side OCR sensitivity:** Blurry, heavily glare-affected, or rotated images may fail validation and require a clearer capture or image upload.
- **Local database dependency:** MySQL must be running and configured via `backend/.env` for persistence and budget calculations.

---

## 👩‍💻 Contributors / Author

- **Mahalakshmi Sekar** — Author & Developer ([GitHub @mahasekar126](https://github.com/mahasekar126))

---

## 📄 License

No standalone `LICENSE` file is currently included in this repository. All rights are reserved by the author unless a license (e.g., MIT License) is explicitly added.
