/**
 * Global application state store and reactive event bus
 */

export const state = {
  user: null,
  currentScreen: 'welcome',
  screenHistory: [],
  budgetOverview: null,
  categories: [],
  proposedPurchase: {
    amount: '',
    merchant_name: '',
    category_id: null,
    transaction_type: 'MANUAL',
    notes: ''
  },
  lastImpactResult: null,
  healthStatus: null
};

// Event listeners for state changes
const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(event, payload) {
  listeners.forEach(fn => fn(event, payload));
}

export function navigateTo(screen, replace = false) {
  if (!replace && state.currentScreen && state.currentScreen !== screen) {
    state.screenHistory.push(state.currentScreen);
  }
  state.currentScreen = screen;
  notify('navigate', screen);
}

export function goBack() {
  if (state.screenHistory.length > 0) {
    const prev = state.screenHistory.pop();
    state.currentScreen = prev;
    notify('navigate', prev);
  } else {
    navigateTo(state.user ? 'home' : 'welcome', true);
  }
}

export function setUser(user) {
  state.user = user;
  notify('user_change', user);
}

export function setBudgetOverview(overview) {
  state.budgetOverview = overview;
  notify('budget_change', overview);
}

export function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span class="toast-message">${escapeHtml(message)}</span>
    <button class="toast-close">&times;</button>
  `;

  toast.querySelector('.toast-close').addEventListener('click', () => {
    toast.remove();
  });

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-fadeout');
    setTimeout(() => toast.remove(), 400);
  }, duration);
}

export function escapeHtml(str) {
  if (!str) return '';
  if (typeof document !== 'undefined' && document.createElement) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCurrency(amount, currency = 'INR') {
  const val = Number(amount) || 0;
  const symbol = currency === 'INR' ? '₹' : '$';
  return `${symbol}${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

