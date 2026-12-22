import { api } from '../api.js';
import { state, setUser, navigateTo, showToast } from '../state.js';

export function renderAuthScreen() {
  const container = document.createElement('div');
  container.className = 'screen auth-screen';

  let currentMode = state.authMode || 'login';

  function renderForm() {
    container.innerHTML = `
      <div class="auth-card">
        <div class="auth-header">
          <h2>${currentMode === 'login' ? 'Welcome Back' : 'Create an Account'}</h2>
          <p class="auth-sub">${currentMode === 'login' ? 'Sign in to access your budget and AR shopping assistant.' : 'Join SpendSense AR to gain intelligent financial control.'}</p>
        </div>

        <div class="auth-tabs">
          <button id="tab-login" class="auth-tab ${currentMode === 'login' ? 'active' : ''}">Sign In</button>
          <button id="tab-register" class="auth-tab ${currentMode === 'register' ? 'active' : ''}">Register</button>
        </div>

        <div id="auth-error" class="alert alert-danger" style="display: none;"></div>

        <form id="auth-form" class="auth-form">
          <div class="form-group">
            <label for="auth-identifier">${currentMode === 'login' ? 'Username or Email' : 'Username'}</label>
            <input type="text" id="auth-identifier" class="form-control" placeholder="${currentMode === 'login' ? 'e.g. john or john@example.com' : 'Choose a unique username'}" required autocomplete="username" />
          </div>

          ${currentMode === 'register' ? `
            <div class="form-group">
              <label for="auth-email">Email Address</label>
              <input type="email" id="auth-email" class="form-control" placeholder="name@example.com" required autocomplete="email" />
            </div>
            <div class="form-group">
              <label for="auth-currency">Preferred Currency</label>
              <select id="auth-currency" class="form-control">
                <option value="INR" selected>INR (₹) - Indian Rupee</option>
                <option value="USD">USD ($) - US Dollar</option>
                <option value="EUR">EUR (€) - Euro</option>
                <option value="GBP">GBP (£) - British Pound</option>
              </select>
            </div>
          ` : ''}

          <div class="form-group">
            <label for="auth-password">Password</label>
            <input type="password" id="auth-password" class="form-control" placeholder="Enter your password (min 6 characters)" required autocomplete="current-password" />
          </div>

          <button type="submit" id="auth-submit-btn" class="btn btn-primary btn-block">
            <span id="auth-btn-text">${currentMode === 'login' ? 'Sign In' : 'Create Account'}</span>
            <span id="auth-spinner" class="spinner" style="display: none;"></span>
          </button>
        </form>

        <div class="auth-footer">
          <button id="btn-back-welcome" class="btn btn-link">← Back to Welcome</button>
        </div>
      </div>
    `;

    // Tab handlers
    container.querySelector('#tab-login').addEventListener('click', () => {
      currentMode = 'login';
      state.authMode = 'login';
      renderForm();
    });

    container.querySelector('#tab-register').addEventListener('click', () => {
      currentMode = 'register';
      state.authMode = 'register';
      renderForm();
    });

    container.querySelector('#btn-back-welcome').addEventListener('click', () => {
      navigateTo('welcome');
    });

    // Form submit handler
    const form = container.querySelector('#auth-form');
    const errorEl = container.querySelector('#auth-error');
    const submitBtn = container.querySelector('#auth-submit-btn');
    const btnText = container.querySelector('#auth-btn-text');
    const spinner = container.querySelector('#auth-spinner');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.style.display = 'none';
      submitBtn.disabled = true;
      btnText.style.display = 'none';
      spinner.style.display = 'inline-block';

      const identifier = container.querySelector('#auth-identifier').value.trim();
      const password = container.querySelector('#auth-password').value;

      try {
        let res;
        if (currentMode === 'login') {
          res = await api.login(identifier, password);
        } else {
          const email = container.querySelector('#auth-email').value.trim();
          const currency = container.querySelector('#auth-currency').value;
          res = await api.register(identifier, email, password, currency);
        }

        api.setToken(res.token);
        setUser(res.user);
        showToast(currentMode === 'login' ? 'Welcome back!' : 'Account registered successfully!', 'success');

        // Preload budget overview
        try {
          const budgetRes = await api.getCurrentBudget();
          state.budgetOverview = budgetRes.data;
        } catch (bErr) {
          console.warn('Initial budget fetch notice:', bErr);
        }

        navigateTo('home');
      } catch (err) {
        errorEl.textContent = err.message || 'Authentication failed. Please check your credentials.';
        errorEl.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        btnText.style.display = 'inline';
        spinner.style.display = 'none';
      }
    });
  }

  renderForm();
  return container;
}

