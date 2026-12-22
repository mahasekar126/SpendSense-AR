import { api } from '../api.js';
import { state, navigateTo, showToast, formatCurrency } from '../state.js';

export function renderBudgetScreen() {
  const container = document.createElement('div');
  container.className = 'screen budget-screen';

  async function loadData() {
    container.innerHTML = `
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Loading budget settings...</p>
      </div>
    `;

    try {
      const res = await api.getCurrentBudget();
      state.budgetOverview = res.data;
      renderContent(res.data);
    } catch (err) {
      container.innerHTML = `
        <div class="alert alert-danger">
          <h3>Failed to load budget configuration</h3>
          <p>${err.message}</p>
          <button id="btn-retry-budget" class="btn btn-outline mt-2">Retry</button>
        </div>
      `;
      container.querySelector('#btn-retry-budget')?.addEventListener('click', loadData);
    }
  }

  function renderContent(data) {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Budget Configuration</h2>
      </div>

      <!-- Monthly Budget Form -->
      <div class="card mb-4">
        <h3>Overall Monthly Budget (${data.period?.month_name || 'Current Month'})</h3>
        <p class="text-muted">Define your maximum expenditure limit for this calendar month.</p>

        <form id="form-monthly-budget" class="mt-3">
          <div class="form-group">
            <label for="input-monthly-limit">Monthly Spending Limit (${state.user?.currency || 'INR'})</label>
            <input type="number" id="input-monthly-limit" class="form-control" step="0.01" min="0" 
                   value="${data.monthly_limit || ''}" placeholder="e.g. 15000" required />
          </div>

          <div class="form-group">
            <label for="input-warning-threshold">Alert Threshold: <span id="threshold-val">${data.warning_threshold_pct || 80}</span>%</label>
            <input type="range" id="input-warning-threshold" class="range-slider" min="10" max="95" step="5"
                   value="${data.warning_threshold_pct || 80}" />
            <small class="text-muted">We will alert you when expenditures exceed this percentage of your budget.</small>
          </div>

          <button type="submit" id="btn-save-monthly" class="btn btn-primary">
            Save Monthly Budget
          </button>
        </form>
      </div>

      <!-- Category Limits Section -->
      <div class="card">
        <h3>Category Spending Limits</h3>
        <p class="text-muted">Set specific spending ceilings for individual categories.</p>

        <div class="category-limits-list mt-3">
          ${data.categories.map(c => `
            <div class="category-limit-row" data-id="${c.id}">
              <div class="cat-row-info">
                <span class="cat-dot" style="background-color: ${c.color_hex || '#38bdf8'}"></span>
                <div>
                  <strong>${c.name}</strong>
                  <div class="text-muted font-sm">Currently spent: ${formatCurrency(c.spent, state.user?.currency)}</div>
                </div>
              </div>

              <div class="cat-row-input">
                <div class="input-prefix-group">
                  <span class="input-prefix">${state.user?.currency === 'INR' ? '₹' : '$'}</span>
                  <input type="number" class="form-control input-sm input-cat-limit" 
                         step="0.01" min="0" placeholder="No limit" 
                         value="${c.limit !== null ? c.limit : ''}" />
                </div>
                <button class="btn btn-outline btn-sm btn-save-cat" data-id="${c.id}">Save</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    // Back button
    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    // Threshold slider live label
    const thresholdInput = container.querySelector('#input-warning-threshold');
    const thresholdVal = container.querySelector('#threshold-val');
    thresholdInput.addEventListener('input', (e) => {
      thresholdVal.textContent = e.target.value;
    });

    // Save Monthly Budget
    const monthlyForm = container.querySelector('#form-monthly-budget');
    monthlyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const limit = parseFloat(container.querySelector('#input-monthly-limit').value);
      const threshold = parseFloat(thresholdInput.value);
      const saveBtn = container.querySelector('#btn-save-monthly');

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        const res = await api.setMonthlyBudget(limit, threshold);
        state.budgetOverview = res.overview;
        showToast('Monthly budget updated successfully!', 'success');
        renderContent(res.overview);
      } catch (err) {
        showToast(err.message || 'Failed to update monthly budget', 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Monthly Budget';
      }
    });

    // Save Category Limits
    container.querySelectorAll('.btn-save-cat').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const catId = e.target.getAttribute('data-id');
        const row = container.querySelector(`.category-limit-row[data-id="${catId}"]`);
        const input = row.querySelector('.input-cat-limit');
        const val = input.value.trim();
        const limitVal = val === '' ? 0 : parseFloat(val);

        e.target.disabled = true;
        e.target.textContent = 'Saving...';

        try {
          const res = await api.setCategoryBudget(catId, limitVal);
          state.budgetOverview = res.overview;
          showToast('Category limit updated!', 'success');
          renderContent(res.overview);
        } catch (err) {
          showToast(err.message || 'Failed to update category limit', 'error');
          e.target.disabled = false;
          e.target.textContent = 'Save';
        }
      });
    });
  }

  loadData();
  return container;
}

