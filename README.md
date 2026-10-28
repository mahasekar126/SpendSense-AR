# SpendSense AR

SpendSense AR is an Augmented Reality personal finance and budget enforcement platform. It bridges physical point-of-sale transactions (merchant QR codes and paper receipts) with real-time budget intelligence, projecting interactive 3D financial metrics directly into the user's field of view on compatible Android devices.

---

## 1. Project Location & Structure

The project is located at:
```text
D:\SpendSenseAR\
├── frontend/             # Vite + Vanilla JavaScript + Three.js + jsQR + Tesseract.js
│   ├── index.html        # HTML entry point
│   ├── package.json      # NPM dependencies & scripts
│   ├── public/           # Static web assets
│   └── src/              # Application source code (main.js, style.css)
├── backend/              # Python Flask REST API
│   ├── .venv/            # Isolated Python virtual environment
│   ├── app.py            # Flask entry point & application factory
│   ├── config.py         # Environment configuration loader
│   ├── requirements.txt  # Python dependencies & version bounds
│   ├── .env.example      # Example environment configuration template
│   ├── routes/           # API endpoints (health, transactions, etc.)
│   ├── services/         # Business logic and database service
│   ├── models/           # Data models
│   └── tests/            # Automated test suite
├── database/             # Relational Database
│   └── schema.sql        # MySQL 8.0 schema (users, budgets, categories, transactions, QR logs)
├── docs/                 # Architecture, Roadmap, and Verification Plans
│   ├── PROJECT_PLAN.md   # Delivery phases and milestones
│   ├── ARCHITECTURE.md   # System architecture, WebXR vs Three.js distinction
│   └── TEST_PLAN.md      # Testing matrix and execution procedures
├── .gitignore            # Git exclusion rules
└── README.md             # Project documentation and setup guide
```

---

## 2. Prerequisites & Installed Software

SpendSense AR is configured for:
- **Operating System**: Windows (D: Drive workspace)
- **Python**: 3.14.9
- **Node.js**: v24.22.1
- **npm**: 11.19.1
- **Git**: 2.56.0
- **MySQL**: MySQL 8.0 Community Server & MySQL Workbench

> [!NOTE]
> **Python 3.14 Compatibility Note**: `mysql-connector-python` is configured with `use_pure=True` in `backend/config.py`. This ensures pure Python socket communication and circumvents C-extension runtime ABI issues on Python 3.14.

---

## 3. Quickstart & Setup Guide

### 3.1 Backend Setup

1. **Navigate to the backend directory**:
   ```powershell
   cd D:\SpendSenseAR\backend
   ```

2. **Activate the virtual environment**:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   # If PowerShell script execution is restricted, run directly via python executable:
   # .\.venv\Scripts\python.exe ...
   ```

3. **Configure Environment Variables**:
   Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Open `backend/.env` and update `DB_PASSWORD` with your local MySQL `root` password.

4. **Run Backend Health Tests**:
   ```powershell
   .\.venv\Scripts\python.exe tests\test_health.py
   ```

5. **Start the Flask Development Server**:
   ```powershell
   .\.venv\Scripts\python.exe app.py
   ```
   The API will be available at: `http://127.0.0.1:5000`
   Health check endpoint: `http://127.0.0.1:5000/api/health`

---

### 3.2 Frontend Setup

1. **Navigate to the frontend directory**:
   ```powershell
   cd D:\SpendSenseAR\frontend
   ```

2. **Verify Dependencies**:
   Initial dependencies (`three`, `jsqr`, `tesseract.js`) are installed in `node_modules`. If reinstalling:
   ```powershell
   npm.cmd install
   ```

3. **Start the Vite Development Server**:
   ```powershell
   npm.cmd run dev
   ```
   Open your browser at the displayed local URL (default: `http://localhost:5173`).

4. **Verify Frontend Build**:
   ```powershell
   npm.cmd run build
   ```

---

### 3.3 Database Setup

1. Ensure the MySQL 8.0 service (`MySQL80`) is running:
   ```powershell
   Get-Service -Name MySQL80
   ```

2. Open **MySQL Workbench** or use the MySQL command-line client to execute:
   ```powershell
   Get-Content D:\SpendSenseAR\database\schema.sql | mysql -u root -p
   ```
   Or open `D:\SpendSenseAR\database\schema.sql` directly in MySQL Workbench and execute the script.

---

## 4. Augmented Reality Technical Principles

> [!IMPORTANT]
> **Three.js vs ARCore / WebXR Technical Distinction**:
> - **Three.js** is exclusively a 3D WebGL rendering pipeline. It does **not** provide surface tracking, real-world scale, or plane detection.
> - SpendSense AR utilizes the **WebXR Device API** (`immersive-ar` session) backed by **Google Play Services for AR (ARCore)** on compatible Android devices to anchor 3D budget overlays onto physical countertops, desks, and point-of-sale surfaces.
> - Simulated fixed 2D planes are strictly rejected to ensure authentic spatial immersion.

---

## 5. Development Principles

1. **Inspect before modifying**.
2. **Build incrementally**.
3. **Separate frontend, backend, database, and AR responsibilities**.
4. **Never hardcode budgets, prices, or fake QR verification results**.
5. **Never mark QR codes as fraudulent without definitive structural/cryptographic evidence**.
6. **Never fabricate OCR numbers when price extraction fails**; prompt the user for human confirmation.
7. **Never silently persist transactions without deliberate user confirmation**.
8. **Never claim a test passed unless it was actually executed**.
