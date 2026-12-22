-- =============================================================================
-- SpendSense AR Database Schema
-- Target: MySQL 8.0+
-- Description: Core relational schema for user accounts, budget thresholds,
--              categorized spending transactions, and QR verification logs.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS spendsense_ar
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE spendsense_ar;

-- -----------------------------------------------------------------------------
-- 1. Users Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Budget Categories Table
-- Standard and user-defined spending categories.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS budget_categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(255) NULL,
    icon_name VARCHAR(50) NULL,
    color_hex VARCHAR(7) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. User Budgets Table
-- Monthly and category-level spending limits with alerting thresholds.
-- If category_id is NULL, this row represents the overall monthly budget.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_budgets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT NULL,
    monthly_limit DECIMAL(10, 2) NOT NULL CHECK (monthly_limit >= 0),
    warning_threshold_pct DECIMAL(5, 2) NOT NULL DEFAULT 80.00 CHECK (warning_threshold_pct BETWEEN 1.00 AND 100.00),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_user_budgets_user FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_budgets_category FOREIGN KEY (category_id)
        REFERENCES budget_categories (id) ON DELETE SET NULL,
    INDEX idx_user_budgets_lookup (user_id, period_start, period_end)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. Transactions Table
-- Individual spending entries initiated manually, via QR scan, or OCR.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT NULL,
    amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
    merchant_name VARCHAR(150) NOT NULL,
    transaction_type ENUM('MANUAL', 'QR_SCAN', 'RECEIPT_OCR') NOT NULL DEFAULT 'MANUAL',
    status ENUM('PENDING', 'CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    idempotency_key VARCHAR(64) NULL UNIQUE,
    notes TEXT NULL,
    transaction_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_transactions_user FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_transactions_category FOREIGN KEY (category_id)
        REFERENCES budget_categories (id) ON DELETE SET NULL,
    INDEX idx_transactions_user_date (user_id, transaction_date),
    INDEX idx_transactions_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. QR Verification Records Table
-- Audit trail and cryptographic verification of scanned QR codes.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS qr_verification_records (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    transaction_id INT NULL,
    raw_qr_payload TEXT NOT NULL,
    payload_format VARCHAR(50) NOT NULL DEFAULT 'UNKNOWN',
    parsed_merchant_id VARCHAR(150) NULL,
    parsed_merchant_name VARCHAR(150) NULL,
    parsed_amount DECIMAL(10, 2) NULL,
    verification_status ENUM('UNVERIFIED', 'VALID', 'INVALID', 'SUSPICIOUS') NOT NULL DEFAULT 'UNVERIFIED',
    risk_level ENUM('LOW', 'CAUTION', 'HIGH', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
    risk_score INT NOT NULL DEFAULT 0,
    risk_reasons JSON NULL,
    verification_notes TEXT NULL,
    scanned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_qr_verification_user FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_qr_verification_transaction FOREIGN KEY (transaction_id)
        REFERENCES transactions (id) ON DELETE SET NULL,
    INDEX idx_qr_verification_user_date (user_id, scanned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Initial Seed: Default Budget Categories
-- -----------------------------------------------------------------------------
INSERT IGNORE INTO budget_categories (name, description, icon_name, color_hex) VALUES
('Groceries', 'Supermarket, groceries, and fresh produce', 'shopping-cart', '#10B981'),
('Dining & Food', 'Restaurants, cafes, takeouts, and bars', 'utensils', '#F59E0B'),
('Transportation', 'Public transit, rideshares, fuel, and parking', 'car', '#3B82F6'),
('Utilities & Bills', 'Electricity, water, gas, internet, phone', 'bolt', '#6366F1'),
('Entertainment', 'Movies, games, events, and subscriptions', 'film', '#EC4899'),
('Healthcare', 'Medical bills, pharmacies, and insurance', 'heart-pulse', '#EF4444'),
('Education', 'Tuition, books, courses, and educational supplies', 'academic-cap', '#2563EB'),
('Shopping', 'Clothing, electronics, household goods', 'bag', '#8B5CF6'),
('Miscellaneous', 'Other unclassified expenses', 'tag', '#6B7280');
