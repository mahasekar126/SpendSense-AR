import { api } from '../api.js';
import { state, navigateTo, formatCurrency } from '../state.js';

export function renderHomeScreen() {
  const container = document.createElement('div');
  container.className = 'screen home-screen';

  async function loadData() {
    container.innerHTML = `
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Loading your budget dashboard...</p>
      </div>
    `;

    try {
      const budgetRes = await api.getCurrentBudget();
      state.budgetOverview = budgetRes.data;
      renderContent(budgetRes.data);
    } catch (err) {
      container.innerHTML = `
        <div class="alert alert-danger">
          <h3>Failed to load budget data</h3>
          <p>${err.message}</p>
          <button id="btn-retry-home" class="btn btn-outline mt-2">Retry</button>
        </div>
      `;
      container.querySelector('#btn-retry-home')?.addEventListener('click', loadData);
    }
  }

  function renderContent(data) {
    const hasBudget = data.has_budget && data.monthly_limit > 0;
    const remaining = data.remaining_budget;
    const utilization = data.utilization_pct || 0;
    const isOverBudget = remaining < 0;
    const isNearLimit = utilization >= data.warning_threshold_pct && !isOverBudget;

    let statusClass = 'status-safe';
    let statusText = 'On Track';
    if (isOverBudget) {
      statusClass = 'status-danger';
      statusText = 'Budget Exceeded';
    } else if (isNearLimit) {
      statusClass = 'status-warning';
      statusText = 'Near Warning Limit';
    }

    container.innerHTML = `
      <!-- User Greeting & Month Bar -->
      <div class="home-header">
        <div>
          <h1 class="welcome-user">Hello, <span class="accent-text">${state.user?.username || 'Shopper'}</span></h1>
          <p class="text-muted">${data.period?.month_name || 'Current Month'} Financial Overview</p>
        </div>
        <div class="header-badge">
          <span class="pulse-indicator"></span>
          <span>Live Tracking</span>
        </div>
      </div>

      <!-- Monthly Budget Hero Card -->
      <div class="budget-hero-card ${statusClass}">
        ${!hasBudget ? `
          <div class="no-budget-prompt">
            <div class="prompt-icon">💡</div>
            <h3>No Monthly Budget Configured</h3>
            <p>Set your spending limit to unlock real-time financial protection and AR impact calculations.</p>
            <button id="btn-setup-budget" class="btn btn-primary mt-2">Set Monthly Budget</button>
          </div>
        ` : `
          <div class="hero-card-top">
            <div class="hero-metric">
              <span class="metric-label">Remaining Budget</span>
              <span class="metric-value ${isOverBudget ? 'text-danger' : 'text-success'}">
                ${formatCurrency(remaining, state.user?.currency)}
              </span>
            </div>
            <div class="status-pill ${statusClass}">
              ${statusText} (${utilization}%)
            </div>
          </div>

          <div class="progress-bar-container">
            <div class="progress-bar-track">
              <div class="progress-bar-fill ${statusClass}" style="width: ${Math.min(utilization, 100)}%;"></div>
            </div>
            <div class="progress-labels">
              <span>Spent: ${formatCurrency(data.total_spent, state.user?.currency)}</span>
              <span>Limit: ${formatCurrency(data.monthly_limit, state.user?.currency)}</span>
            </div>
          </div>
        `}
      </div>

      <!-- Primary Modules Grid -->
      <div class="section-title">
        <h2>Primary Functional Modules</h2>
      </div>

      <div class="action-grid">
        <button id="action-qr" class="action-card action-qr">
          <div class="action-icon">
            <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
            </svg>
          </div>
          <div class="action-details">
            <span class="badge badge-accent font-xs mb-1">Module 1</span>
            <h3>QR Code Risk Detection</h3>
            <p>Real-time camera QR scan & security classification (Low, Suspicious, High Risk)</p>
          </div>
          <span class="action-arrow">→</span>
        </button>

        <button id="action-impact" class="action-card action-impact">
          <div class="action-icon">
            <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          </div>
          <div class="action-details">
            <span class="badge badge-success font-xs mb-1">Module 2</span>
            <h3>Product Price & Budget Impact</h3>
            <p>Scan Price-Tag or Bill OCR • Live budget calculations • Start AR</p>
          </div>
          <span class="action-arrow">→</span>
        </button>

        <button id="action-budget" class="action-card action-budget">
          <div class="action-icon">
            <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
            </svg>
          </div>
          <div class="action-details">
            <h3>Budget Configuration</h3>
            <p>Tune monthly spending limits & category allocations</p>
          </div>
          <span class="action-arrow">→</span>
        </button>

        <button id="action-history" class="action-card action-ocr">
          <div class="action-icon">
            <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          </div>
          <div class="action-details">
            <h3>History & Analytics</h3>
            <p>Review confirmed purchases, trends, and daily timeline</p>
          </div>
          <span class="action-arrow">→</span>
        </button>
      </div>

      <!-- Active Alerts Section -->
      ${data.alerts && data.alerts.length > 0 ? `
        <div class="section-title mt-4">
          <h2>Active Financial Alerts (${data.alerts.length})</h2>
        </div>
        <div class="alerts-list">
          ${data.alerts.map(a => `
            <div class="alert alert-${a.type === 'DANGER' ? 'danger' : a.type === 'WARNING' ? 'warning' : 'info'}">
              <div class="alert-header">
                <strong>${a.title}</strong>
              </div>
              <p>${a.message}</p>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <!-- Category Quick Glance -->
      <div class="section-title mt-4">
        <h2>Category Allocations</h2>
      </div>
      <div class="category-summary-grid">
        ${data.categories.map(c => `
          <div class="cat-card">
            <div class="cat-card-header">
              <span class="cat-dot" style="background-color: ${c.color_hex || '#38bdf8'}"></span>
              <span class="cat-name">${c.name}</span>
            </div>
            <div class="cat-spent">${formatCurrency(c.spent, state.user?.currency)}</div>
            ${c.limit ? `
              <div class="cat-progress-bar">
                <div class="cat-progress-fill ${c.remaining < 0 ? 'bg-danger' : (c.utilization_pct >= 80 ? 'bg-warning' : 'bg-primary')}" 
                     style="width: ${Math.min(c.utilization_pct || 0, 100)}%;"></div>
              </div>
              <div class="cat-limit-text">of ${formatCurrency(c.limit, state.user?.currency)} (${c.utilization_pct}%)</div>
            ` : `
              <div class="cat-limit-text text-muted">No limit configured</div>
            `}
          </div>
        `).join('')}
      </div>
    `;

    // Bind action buttons
    container.querySelector('#btn-setup-budget')?.addEventListener('click', () => navigateTo('budget'));
    container.querySelector('#action-qr')?.addEventListener('click', () => navigateTo('qrScanner'));
    container.querySelector('#action-impact')?.addEventListener('click', () => navigateTo('purchaseImpact'));
    container.querySelector('#action-budget')?.addEventListener('click', () => navigateTo('budget'));
    container.querySelector('#action-history')?.addEventListener('click', () => navigateTo('history'));
  }

  loadData();
  return container;
}

