"""SpendSense AR - Models Package

Data models mapped to the relational schema defined in database/schema.sql:
- User: Authentication and profile metadata
- BudgetCategory: System and custom budget categories
- UserBudget: Monthly spending limits and thresholds
- Transaction: Manual, OCR-detected, and QR-initiated spending records
- QRVerificationRecord: Cryptographic and structural verification records for QR payloads
"""

