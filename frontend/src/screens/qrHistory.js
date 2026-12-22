import { api } from '../api.js';
import { navigateTo, escapeHtml } from '../state.js';

export function renderQRHistoryScreen() {
  const container = document.createElement('div');
  container.className = 'screen qr-history-screen';

  async function loadHistory() {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-qr" class="btn btn-icon">← Back</button>
        <h2>QR Verification Audit Trail</h2>
      </div>
      <div class="loading-state">
        <div class="spinner spinner-lg"></div>
        <p>Loading scan records...</p>
      </div>
    `;

    container.querySelector('#btn-back-qr').addEventListener('click', () => navigateTo('qrScanner'));

    try {
      const res = await api.getQRHistory();
      renderContent(res.history || []);
    } catch (err) {
      container.innerHTML = `
        <div class="screen-header">
          <button id="btn-back-qr" class="btn btn-icon">← Back</button>
          <h2>QR Verification Audit Trail</h2>
        </div>
        <div class="alert alert-danger">
          <h3>Failed to load scan records</h3>
          <p>${err.message}</p>
        </div>
      `;
      container.querySelector('#btn-back-qr').addEventListener('click', () => navigateTo('qrScanner'));
    }
  }

  function renderContent(history) {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-qr" class="btn btn-icon">← Back</button>
        <h2>QR Verification Audit Trail</h2>
      </div>

      <p class="text-muted mb-3">All scanned QR codes evaluated by the SpendSense security engine.</p>

      ${history.length === 0 ? `
        <div class="empty-state card">
          <div class="empty-icon">🔍</div>
          <h3>No Scanned QR Records</h3>
          <p>Scan a QR code from the camera or upload an image to view its risk assessment.</p>
        </div>
      ` : `
        <div class="qr-history-list">
          ${history.map(item => {
            const riskClass = item.risk_level === 'HIGH' ? 'badge-error' : item.risk_level === 'CAUTION' ? 'badge-warning' : 'badge-success';
            const riskLabel = item.risk_level === 'HIGH' ? 'High Risk' : item.risk_level === 'CAUTION' ? 'Caution' : 'Low Risk';
            return `
              <div class="card history-card mb-3">
                <div class="history-card-top">
                  <span class="badge ${riskClass}">${riskLabel}</span>
                  <span class="text-muted font-sm">${new Date(item.scanned_at).toLocaleString()}</span>
                </div>
                <div class="code-box mt-2 font-mono font-sm">${escapeHtml(item.raw_qr_payload)}</div>
                ${item.risk_reasons && item.risk_reasons.length > 0 ? `
                  <ul class="reasons-list font-sm mt-2">
                    ${item.risk_reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('')}
                  </ul>
                ` : ''}
                <div class="text-muted font-sm mt-2">Format: <strong>${item.payload_format}</strong></div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    container.querySelector('#btn-back-qr').addEventListener('click', () => navigateTo('qrScanner'));
  }

  loadHistory();
  return container;
}

