import { api } from '../api.js';
import { state, navigateTo, formatCurrency, escapeHtml } from '../state.js';

export function renderHistoryScreen() {
  const container = document.createElement('div');
  container.className = 'screen history-screen';

  let currentCategory = '';
  let startDate = '';
  let endDate = '';

  async function loadTransactions() {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Transaction History</h2>
      </div>
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Loading transactions...</p>
      </div>
    `;

    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    try {
      const res = await api.getTransactions({
        category_id: currentCategory || null,
        start_date: startDate || null,
        end_date: endDate || null
      });
      renderList(res.transactions || []);
    } catch (err) {
      container.innerHTML = `
        <div class="screen-header">
          <button id="btn-back-home" class="btn btn-icon">← Back</button>
          <h2>Transaction History</h2>
        </div>
        <div class="alert alert-danger">
          <h3>Failed to load transactions</h3>
          <p>${err.message}</p>
        </div>
      `;
      container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));
    }
  }

  function renderList(transactions) {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Transaction History</h2>
      </div>

      <!-- Filters Card -->
      <div class="card mb-3 filter-card">
        <div class="filter-grid">
          <div class="form-group mb-0">
            <label class="font-xs text-muted">Category</label>
            <select id="filter-category" class="form-control form-control-sm">
              <option value="">All Categories</option>
              ${state.budgetOverview?.categories?.map(c => `
                <option value="${c.id}" ${currentCategory == c.id ? 'selected' : ''}>${c.name}</option>
              `).join('') || ''}
            </select>
          </div>

          <div class="form-group mb-0">
            <label class="font-xs text-muted">From Date</label>
            <input type="date" id="filter-start-date" class="form-control form-control-sm" value="${startDate}" />
          </div>

          <div class="form-group mb-0">
            <label class="font-xs text-muted">To Date</label>
            <input type="date" id="filter-end-date" class="form-control form-control-sm" value="${endDate}" />
          </div>

          <div class="filter-actions">
            <button id="btn-apply-filters" class="btn btn-primary btn-sm">Filter</button>
            <button id="btn-reset-filters" class="btn btn-outline btn-sm">Reset</button>
          </div>
        </div>
      </div>

      <!-- Transactions Count -->
      <div class="tx-summary-bar mb-2">
        <span class="text-muted font-sm">Showing <strong>${transactions.length}</strong> confirmed purchase${transactions.length === 1 ? '' : 's'}</span>
      </div>

      <!-- List or Empty State -->
      ${transactions.length === 0 ? `
        <div class="empty-state card">
          <div class="empty-icon">🧾</div>
          <h3>No Transactions Found</h3>
          <p class="text-muted">No confirmed purchases match your current filter criteria.</p>
        </div>
      ` : `
        <div class="transactions-list">
          ${transactions.map(tx => {
            let typeBadgeClass = 'badge-warning';
            let typeLabel = 'Manual';
            if (tx.transaction_type === 'QR_SCAN') {
              typeBadgeClass = 'badge-success';
              typeLabel = 'QR Scan';
            } else if (tx.transaction_type === 'RECEIPT_OCR') {
              typeBadgeClass = 'badge-accent';
              typeLabel = 'Price OCR';
            }

            return `
              <div class="card tx-card mb-2">
                <div class="tx-card-left">
                  <span class="cat-dot" style="background-color: ${tx.color_hex || '#38bdf8'}"></span>
                  <div>
                    <h4 class="tx-merchant">${escapeHtml(tx.merchant_name)}</h4>
                    <div class="tx-meta">
                      <span class="tx-cat">${tx.category_name || 'Uncategorized'}</span>
                      <span class="meta-dot">•</span>
                      <span class="tx-date">${new Date(tx.transaction_date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    </div>
                  </div>
                </div>

                <div class="tx-card-right">
                  <span class="tx-amount font-bold">${formatCurrency(tx.amount, state.user?.currency)}</span>
                  <span class="badge ${typeBadgeClass} font-xs mt-1">${typeLabel}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    // Filter event listeners
    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    container.querySelector('#btn-apply-filters').addEventListener('click', () => {
      currentCategory = container.querySelector('#filter-category').value;
      startDate = container.querySelector('#filter-start-date').value;
      endDate = container.querySelector('#filter-end-date').value;
      loadTransactions();
    });

    container.querySelector('#btn-reset-filters').addEventListener('click', () => {
      currentCategory = '';
      startDate = '';
      endDate = '';
      loadTransactions();
    });
  }

  loadTransactions();
  return container;
}

