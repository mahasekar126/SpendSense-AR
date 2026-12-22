import { api } from '../api.js';
import { state, setUser, navigateTo, showToast } from '../state.js';

export function renderProfileScreen() {
  const container = document.createElement('div');
  container.className = 'screen profile-screen';

  async function loadProfile() {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Account Profile & Diagnostics</h2>
      </div>
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Checking service connectivity...</p>
      </div>
    `;

    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    let health = null;
    try {
      health = await api.checkHealth();
    } catch (e) {
      health = { status: 'offline', error: e.message };
    }

    renderContent(health);
  }

  function renderContent(health) {
    const user = state.user || {};

    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-home" class="btn btn-icon">← Back</button>
        <h2>Account Profile & Diagnostics</h2>
      </div>

      <!-- User Account Card -->
      <div class="card mb-4">
        <div class="profile-card-top">
          <div class="avatar-circle">
            ${(user.username || 'U')[0].toUpperCase()}
          </div>
          <div>
            <h3 class="profile-name">${user.username || 'User'}</h3>
            <span class="text-muted font-sm">${user.email || 'No email registered'}</span>
          </div>
        </div>

        <div class="profile-details-grid mt-4">
          <div class="profile-field">
            <span class="field-label">User ID</span>
            <span class="field-value">#${user.id || 'N/A'}</span>
          </div>
          <div class="profile-field">
            <span class="field-label">Preferred Currency</span>
            <span class="field-value">${user.currency || 'INR'} (₹)</span>
          </div>
          <div class="profile-field">
            <span class="field-label">Account Created</span>
            <span class="field-value">${user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Active Session'}</span>
          </div>
        </div>
      </div>

      <!-- Infrastructure & Database Health Card -->
      <div class="card mb-4">
        <h3>Backend & MySQL Database Health</h3>
        <p class="text-muted font-sm">Real-time status of the Flask backend and MySQL relational database service.</p>

        <div class="status-grid mt-3">
          <div class="status-item">
            <span class="status-label">Flask REST API</span>
            <span class="status-value">
              <span class="badge ${health?.status === 'healthy' ? 'badge-success' : 'badge-warning'}">
                ${health?.status === 'healthy' ? 'Connected (200 OK)' : 'Degraded / Offline'}
              </span>
            </span>
          </div>

          <div class="status-item">
            <span class="status-label">MySQL 8.0 Server</span>
            <span class="status-value">
              <span class="badge ${health?.database?.server_reachable ? 'badge-success' : 'badge-error'}">
                ${health?.database?.server_reachable ? `Reachable (${health.database.host}:${health.database.port})` : 'Unreachable'}
              </span>
            </span>
          </div>

          <div class="status-item">
            <span class="status-label">SpendSense Database</span>
            <span class="status-value">
              <span class="badge ${health?.database?.database_exists ? 'badge-success' : 'badge-error'}">
                ${health?.database?.database_exists ? `Active (${health.database.tables?.length || 5} tables)` : 'Not Initialized'}
              </span>
            </span>
          </div>
        </div>

        ${health?.database?.details ? `
          <div class="callout-box mt-3 font-mono font-xs">
            ${health.database.details}
          </div>
        ` : ''}
      </div>

      <!-- Logout Action -->
      <div class="card">
        <h3>Session Termination</h3>
        <p class="text-muted font-sm">Signing out clears your authentication token from this browser.</p>
        <button id="btn-logout" class="btn btn-danger mt-3">
          Sign Out of SpendSense AR
        </button>
      </div>
    `;

    container.querySelector('#btn-back-home').addEventListener('click', () => navigateTo('home'));

    container.querySelector('#btn-logout').addEventListener('click', async () => {
      await api.logout();
      setUser(null);
      showToast('Signed out successfully.', 'info');
      navigateTo('welcome', true);
    });
  }

  loadProfile();
  return container;
}

