/**
 * Central API Client for SpendSense AR
 * Handles authentication tokens, error handling, and API communication.
 * Supports configurable API base URL via Vite environment variables (VITE_API_BASE_URL),
 * runtime overrides, and fallback to local development (http://127.0.0.1:5000/api).
 */

export function resolveApiBaseUrl() {
  let raw = '';

  // 1. Vite environment variable (primary for dev and production build)
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) {
    raw = String(import.meta.env.VITE_API_BASE_URL).trim();
  }
  // 2. Node.js process environment (for test suites and server-side execution)
  else if (typeof process !== 'undefined' && process.env && process.env.VITE_API_BASE_URL) {
    raw = String(process.env.VITE_API_BASE_URL).trim();
  }
  // 3. Runtime window variable override
  else if (typeof window !== 'undefined' && window.__SPENDSENSE_API_BASE_URL__) {
    raw = String(window.__SPENDSENSE_API_BASE_URL__).trim();
  }
  // 4. Runtime localStorage override (useful for live debugging or testing in browser without rebuild)
  else if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem('spendsense_api_base_url');
      if (stored) raw = String(stored).trim();
    } catch (_) {}
  }

  // Fallback to local development server if not set
  if (!raw) {
    raw = 'http://127.0.0.1:5000/api';
  }

  // Remove trailing slashes
  raw = raw.replace(/\/+$/, '');

  // Normalize: ensure it ends with /api
  if (!raw.endsWith('/api')) {
    raw = `${raw}/api`;
  }

  return raw;
}

export const BASE_URL = resolveApiBaseUrl();

export class ApiClient {
  constructor(baseUrl = null) {
    this._customBaseUrl = baseUrl;
    this.token = typeof localStorage !== 'undefined' ? (localStorage.getItem('spendsense_token') || null) : null;
  }

  getBaseUrl() {
    return this._customBaseUrl || resolveApiBaseUrl();
  }

  setBaseUrl(url) {
    if (!url) {
      this._customBaseUrl = null;
      return;
    }
    let clean = String(url).trim().replace(/\/+$/, '');
    if (!clean.endsWith('/api')) {
      clean = `${clean}/api`;
    }
    this._customBaseUrl = clean;
  }

  setToken(token) {
    this.token = token;
    if (typeof localStorage !== 'undefined') {
      if (token) {
        localStorage.setItem('spendsense_token', token);
      } else {
        localStorage.removeItem('spendsense_token');
      }
    }
  }

  getToken() {
    return this.token;
  }

  clearToken() {
    this.token = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('spendsense_token');
    }
  }

  async request(endpoint, options = {}) {
    const baseUrl = this.getBaseUrl();
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = `${baseUrl}${cleanEndpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(options.headers || {})
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const config = {
      ...options,
      headers
    };

    try {
      const response = await fetch(url, config);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401 && !endpoint.includes('/auth/login')) {
          this.clearToken();
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(new CustomEvent('auth:expired'));
          }
        }
        const error = new Error(data.message || `API Error ${response.status}`);
        error.status = response.status;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      if (!err.status) {
        // Network or offline error
        const netErr = new Error(`Cannot connect to backend at ${baseUrl}. Ensure Flask server is running and accessible.`);
        netErr.status = 0;
        throw netErr;
      }
      throw err;
    }
  }

  // Health
  checkHealth() {
    return this.request('/health', { method: 'GET' });
  }

  // Auth
  register(username, email, password, currency = 'INR') {
    return this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password, currency })
    });
  }

  login(identifier, password) {
    return this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: identifier, password })
    });
  }

  getCurrentUser() {
    return this.request('/auth/me', { method: 'GET' });
  }

  logout() {
    this.clearToken();
    return this.request('/auth/logout', { method: 'POST' }).catch(() => {});
  }

  // Budgets
  getCurrentBudget() {
    return this.request('/budgets/current', { method: 'GET' });
  }

  getCategories() {
    return this.request('/budgets/categories', { method: 'GET' });
  }

  setMonthlyBudget(monthlyLimit, warningThresholdPct = 80.0) {
    return this.request('/budgets/monthly', {
      method: 'POST',
      body: JSON.stringify({
        monthly_limit: monthlyLimit,
        warning_threshold_pct: warningThresholdPct
      })
    });
  }

  setCategoryBudget(categoryId, monthlyLimit, warningThresholdPct = 80.0) {
    return this.request('/budgets/category', {
      method: 'POST',
      body: JSON.stringify({
        category_id: categoryId,
        monthly_limit: monthlyLimit,
        warning_threshold_pct: warningThresholdPct
      })
    });
  }

  // Transactions
  previewImpact(amount, categoryId = null) {
    return this.request('/transactions/impact', {
      method: 'POST',
      body: JSON.stringify({
        amount: parseFloat(amount),
        category_id: categoryId ? parseInt(categoryId) : null
      })
    });
  }

  createTransaction(payload) {
    return this.request('/transactions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  getTransactions(params = {}) {
    const query = new URLSearchParams();
    if (params.category_id) query.append('category_id', params.category_id);
    if (params.start_date) query.append('start_date', params.start_date);
    if (params.end_date) query.append('end_date', params.end_date);
    if (params.limit) query.append('limit', params.limit);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/transactions${queryString}`, { method: 'GET' });
  }

  // QR
  analyzeQR(rawPayload) {
    return this.request('/qr/analyze', {
      method: 'POST',
      body: JSON.stringify({ raw_payload: rawPayload })
    });
  }

  extractProductFromQR(rawPayload) {
    return this.request('/qr/extract-product', {
      method: 'POST',
      body: JSON.stringify({ raw_payload: rawPayload })
    });
  }

  getQRHistory() {
    return this.request('/qr/history', { method: 'GET' });
  }

  // Analytics
  getAnalyticsSummary() {
    return this.request('/analytics/summary', { method: 'GET' });
  }
}

export const api = new ApiClient();
