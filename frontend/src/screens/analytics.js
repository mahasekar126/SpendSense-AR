import { api } from '../api.js';
import { state, navigateTo, formatCurrency } from '../state.js';

export function renderAnalyticsScreen() {
  const container = document.createElement('div');
  container.className = 'screen analytics-screen';

  async function loadData() {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Spending Analytics</h2>
      </div>
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Compiling financial analytics...</p>
      </div>
    `;

    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    try {
      const res = await api.getAnalyticsSummary();
      renderContent(res);
    } catch (err) {
      container.innerHTML = `
        <div class="screen-header">
          <button id="btn-back-home" class="btn btn-icon">← Back</button>
          <h2>Spending Analytics</h2>
        </div>
        <div class="alert alert-danger">
          <h3>Failed to load analytics</h3>
          <p>${err.message}</p>
        </div>
      `;
      container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));
    }
  }

  function renderContent(data) {
    const isOverBudget = data.remaining_budget < 0;

    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Spending Analytics</h2>
      </div>

      <!-- KPI Summary Grid -->
      <div class="kpi-grid mb-4">
        <div class="kpi-card">
          <span class="kpi-label">Total Monthly Limit</span>
          <span class="kpi-val">${formatCurrency(data.monthly_limit, state.user?.currency)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Actual Spent</span>
          <span class="kpi-val text-warning">${formatCurrency(data.total_spent, state.user?.currency)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Remaining Budget</span>
          <span class="kpi-val ${isOverBudget ? 'text-danger' : 'text-success'}">
            ${formatCurrency(data.remaining_budget, state.user?.currency)}
          </span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Utilization Rate</span>
          <span class="kpi-val ${data.utilization_pct >= 80 ? 'text-danger' : 'text-primary'}">
            ${data.utilization_pct}%
          </span>
        </div>
      </div>

      <!-- Category Spending Breakdown Card -->
      <div class="card mb-4">
        <h3>Category Allocation & Consumption</h3>
        <p class="text-muted font-sm">Distribution of current month expenditures across categories.</p>

        <div class="category-bars-list mt-3">
          ${data.categories.map(c => `
            <div class="cat-bar-item mb-3">
              <div class="cat-bar-header">
                <div class="cat-title">
                  <span class="cat-dot" style="background-color: ${c.color_hex || '#38bdf8'}"></span>
                  <strong>${c.name}</strong>
                </div>
                <div class="cat-numbers">
                  <span class="font-bold">${formatCurrency(c.spent, state.user?.currency)}</span>
                  ${c.limit ? `<span class="text-muted font-sm"> / ${formatCurrency(c.limit, state.user?.currency)}</span>` : ''}
                </div>
              </div>

              <div class="progress-bar-track mt-1">
                <div class="progress-bar-fill ${c.remaining < 0 ? 'bg-danger' : (c.utilization_pct >= 80 ? 'bg-warning' : 'bg-primary')}"
                     style="width: ${c.limit ? Math.min(c.utilization_pct || 0, 100) : (data.total_spent > 0 ? (c.spent / data.total_spent) * 100 : 0)}%;"></div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Daily Spending Timeline (Bar Chart) -->
      <div class="card mb-4">
        <h3>Daily Spending Timeline</h3>
        <p class="text-muted font-sm">Expenditure trend throughout ${data.period?.month_name || 'the current month'}.</p>

        ${data.daily_trend && data.daily_trend.length > 0 ? `
          <div class="daily-chart-container mt-3">
            ${(() => {
              const maxDaily = Math.max(...data.daily_trend.map(d => d.amount), 1);
              return data.daily_trend.map(d => {
                const heightPct = Math.max(Math.round((d.amount / maxDaily) * 100), 12);
                const dayLabel = d.date.split('-')[2];
                return `
                  <div class="chart-bar-col" title="${d.date}: ${formatCurrency(d.amount, state.user?.currency)} (${d.count} tx)">
                    <div class="chart-bar-fill" style="height: ${heightPct}%;"></div>
                    <span class="chart-bar-label">${dayLabel}</span>
                  </div>
                `;
              }).join('');
            })()}
          </div>
        ` : `
          <div class="empty-state-sm text-center py-3">
            <p class="text-muted">No transactions recorded yet in this month.</p>
          </div>
        `}
      </div>

      <!-- Transaction Methods -->
      <div class="card mb-4">
        <h3>Input Method Distribution</h3>
        <div class="methods-grid mt-2">
          ${(data.methods || []).map(m => `
            <div class="method-item">
              <span class="method-type">${m.type}</span>
              <span class="method-count font-bold">${m.count} tx</span>
              <span class="method-total text-muted font-sm">${formatCurrency(m.total, state.user?.currency)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));
  }

  loadData();
  return container;
}

