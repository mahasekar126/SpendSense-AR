import jsQR from 'jsqr';
import { api } from '../api.js';
import { navigateTo, showToast, escapeHtml } from '../state.js';
import { create3DQRCard } from '../visualizer3d.js';

export function renderQRScannerScreen() {
  const container = document.createElement('div');
  container.className = 'screen qr-screen';

  let videoStream = null;
  let animationFrameId = null;
  let isScanning = true;
  let isAnalyzingQR = false;
  let lastScannedPayload = null;
  let lastScanTime = 0;
  let visualizer3d = null;

  container.innerHTML = `
    <div class="screen-header">
      <button id="btn-back-home" class="btn btn-icon">← Back</button>
      <div>
        <h2>Module 1: QR Code Risk Detection</h2>
        <span class="text-muted font-xs">Live camera feed with real-time 3D risk overlay</span>
      </div>
      <button id="btn-qr-history" class="btn btn-outline btn-sm ml-auto">Scan History</button>
    </div>

    <!-- Scanner Viewport Card with Live Camera & 3D Overlay -->
    <div class="card scanner-card">
      <div class="scanner-viewport-wrapper" style="height: 380px;">
        <video id="qr-video" playsinline muted style="display: none;"></video>
        <canvas id="qr-canvas"></canvas>
        <div id="qr-overlay-reticle" class="scanner-reticle">
          <div class="reticle-corner top-left"></div>
          <div class="reticle-corner top-right"></div>
          <div class="reticle-corner bottom-left"></div>
          <div class="reticle-corner bottom-right"></div>
          <div class="scanner-laser"></div>
        </div>

        <!-- 3D Risk Object rendered DIRECTLY OVER the live camera feed -->
        <div id="qr-3d-camera-overlay" class="camera-overlay-container" style="display: none;"></div>
      </div>

      <div id="camera-status" class="camera-status-bar">
        <span class="status-indicator"></span>
        <span id="camera-status-text">Requesting camera access...</span>
      </div>

      <div class="scanner-controls">
        <button id="btn-toggle-camera" class="btn btn-outline btn-sm">Stop Camera</button>
        <button id="btn-rescan" class="btn btn-outline btn-sm">Clear 3D / Rescan</button>
        <label for="qr-file-input" class="btn btn-outline btn-sm file-upload-btn">
          <span>Upload QR Image</span>
          <input type="file" id="qr-file-input" accept="image/*" style="display: none;" />
        </label>
      </div>

      <!-- Manual Input Option -->
      <div class="manual-input-expander mt-3">
        <details>
          <summary>Manual text/URL entry if camera is unavailable</summary>
          <div class="manual-input-box mt-2">
            <input type="text" id="manual-qr-text" class="form-control" placeholder="Paste URL, raw QR payload, or payment string" />
            <button id="btn-manual-analyze" class="btn btn-primary mt-2">Analyze Risk</button>
          </div>
        </details>
      </div>
    </div>

    <!-- Detailed Security Assessment & Link Controls (Appears below camera feed) -->
    <div id="qr-result-card" class="card mt-3" style="display: none;">
      <div class="result-header">
        <div>
          <h3>Live Detection Details</h3>
          <span class="font-xs text-muted">Heuristic Security Evaluation</span>
        </div>
        <span id="risk-badge" class="badge"></span>
      </div>

      <div class="decoded-content-box mt-2">
        <label class="text-muted font-sm font-bold">Decoded QR Contents:</label>
        <pre id="decoded-payload-text" class="code-box"></pre>
      </div>

      <div class="risk-assessment-details mt-2">
        <h4>Structural Risk Indicators:</h4>
        <ul id="risk-reasons-list" class="reasons-list"></ul>

        <div id="recommended-action-box" class="callout-box mt-2">
          <strong>Recommended Precautions:</strong>
          <p id="recommended-action-text"></p>
        </div>

        <div class="technical-notice mt-2">
          <strong>Security Notice:</strong>
          <p class="font-xs" id="assessment-limitations">
            This evaluation is an automated heuristic structural risk assessment. It does not definitively prove whether a code is authentic or counterfeit without authoritative registry verification data.
          </p>
        </div>
      </div>

      <div class="result-actions mt-3">
        <button id="btn-open-url" class="btn btn-outline" style="display: none;">
          Open Link (Explicit Confirmation Required)
        </button>
      </div>
    </div>
  `;

  const video = container.querySelector('#qr-video');
  const canvas = container.querySelector('#qr-canvas');
  const ctx = canvas.getContext('2d');
  const statusText = container.querySelector('#camera-status-text');
  const toggleCamBtn = container.querySelector('#btn-toggle-camera');
  const rescanBtn = container.querySelector('#btn-rescan');
  const fileInput = container.querySelector('#qr-file-input');
  const manualInput = container.querySelector('#manual-qr-text');
  const manualBtn = container.querySelector('#btn-manual-analyze');

  // Overlay & Result elements
  const overlay3dHost = container.querySelector('#qr-3d-camera-overlay');
  const reticleEl = container.querySelector('#qr-overlay-reticle');
  const resultCard = container.querySelector('#qr-result-card');
  const riskBadge = container.querySelector('#risk-badge');
  const payloadText = container.querySelector('#decoded-payload-text');
  const reasonsList = container.querySelector('#risk-reasons-list');
  const actionText = container.querySelector('#recommended-action-text');
  const openUrlBtn = container.querySelector('#btn-open-url');

  async function startCamera() {
    isScanning = true;
    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      video.srcObject = videoStream;
      video.setAttribute('playsinline', 'true');
      await video.play();

      statusText.textContent = 'Live camera active. Point camera at any QR code...';
      toggleCamBtn.textContent = 'Stop Camera';
      requestAnimationFrame(tick);
    } catch (err) {
      statusText.textContent = `Camera unavailable: ${err.message}. Use manual input or upload an image.`;
      toggleCamBtn.style.display = 'none';
    }
  }

  function stopCamera() {
    isScanning = false;
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    if (videoStream) {
      videoStream.getTracks().forEach(track => track.stop());
      videoStream = null;
      statusText.textContent = 'Camera stopped.';
      toggleCamBtn.textContent = 'Start Camera';
    }
  }

  // Continuous frame loop with duplicate suppression
  // Camera feed remains visible continuously in the background!
  function tick() {
    if (!isScanning) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });

      if (code && code.data && code.data.trim()) {
        const rawContent = code.data.trim();
        const now = Date.now();

        // Prevent repeated processing of the same QR code on every video frame
        const isDuplicate = rawContent === lastScannedPayload && (now - lastScanTime < 4000);
        if (!isDuplicate && !isAnalyzingQR) {
          lastScannedPayload = rawContent;
          lastScanTime = now;
          handleDetectedQR(rawContent);
        }
      }
    }
    animationFrameId = requestAnimationFrame(tick);
  }

  // File Upload fallback
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code && code.data) {
        lastScannedPayload = code.data.trim();
        lastScanTime = Date.now();
        handleDetectedQR(code.data.trim());
      } else {
        showToast('No QR code detected in the uploaded image.', 'warning');
      }
    };
    img.src = URL.createObjectURL(file);
  });

  // Manual input fallback
  manualBtn.addEventListener('click', () => {
    const val = manualInput.value.trim();
    if (!val) {
      showToast('Please enter text or URL to analyze.', 'warning');
      return;
    }
    lastScannedPayload = val;
    lastScanTime = Date.now();
    handleDetectedQR(val);
  });

  async function handleDetectedQR(rawContent) {
    if (isAnalyzingQR) return;
    isAnalyzingQR = true;
    statusText.textContent = 'Analyzing QR code security heuristics...';

    try {
      const res = await api.analyzeQR(rawContent);
      displayAnalysis(res.analysis);
      statusText.textContent = '3D Risk Object rendered over camera. Point at another QR to update.';
    } catch (err) {
      showToast(err.message || 'QR analysis failed', 'error');
      statusText.textContent = 'Analysis failed. Camera active for next scan.';
    } finally {
      isAnalyzingQR = false;
    }
  }

  function displayAnalysis(analysis) {
    // 1. Render 3D Risk Object DIRECTLY OVER the live camera feed
    if (overlay3dHost) {
      overlay3dHost.style.display = 'block';
      if (reticleEl) reticleEl.style.display = 'none'; // Hide laser line while 3D card floats

      if (visualizer3d) {
        visualizer3d.update(analysis);
        visualizer3d.setVisible(true);
      } else {
        visualizer3d = create3DQRCard(overlay3dHost, analysis);
      }
    }

    // 2. Update compact details below camera viewport
    resultCard.style.display = 'block';
    payloadText.textContent = analysis.raw_payload;

    riskBadge.className = 'badge';
    if (analysis.risk_classification === 'High Risk' || analysis.risk_level === 'HIGH') {
      riskBadge.classList.add('badge-error');
      riskBadge.textContent = 'High Risk';
    } else if (analysis.risk_classification === 'Suspicious' || analysis.risk_level === 'CAUTION') {
      riskBadge.classList.add('badge-warning');
      riskBadge.textContent = 'Suspicious';
    } else {
      riskBadge.classList.add('badge-success');
      riskBadge.textContent = 'Low Risk';
    }

    reasonsList.innerHTML = analysis.risk_reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('');
    actionText.textContent = analysis.recommended_action;

    // URL handling: Explicit confirmation required
    const isWebURL = analysis.payload_format === 'URL' && (analysis.raw_payload.startsWith('http://') || analysis.raw_payload.startsWith('https://'));
    if (isWebURL) {
      openUrlBtn.style.display = 'inline-block';
      openUrlBtn.onclick = () => {
        const warnMsg = (analysis.risk_level === 'HIGH' || analysis.risk_classification === 'High Risk')
          ? 'WARNING: This link has a HIGH RISK classification. Are you sure you wish to navigate to this external destination?'
          : 'Do you want to open this external link in a new browser tab?';
        if (confirm(warnMsg)) {
          window.open(analysis.raw_payload, '_blank', 'noopener,noreferrer');
        }
      };
    } else {
      openUrlBtn.style.display = 'none';
    }
  }

  toggleCamBtn.addEventListener('click', () => {
    if (isScanning) {
      stopCamera();
    } else {
      startCamera();
    }
  });

  rescanBtn.addEventListener('click', () => {
    lastScannedPayload = null;
    lastScanTime = 0;
    if (overlay3dHost) {
      overlay3dHost.style.display = 'none';
      if (visualizer3d) visualizer3d.setVisible(false);
    }
    if (reticleEl) reticleEl.style.display = 'block';
    resultCard.style.display = 'none';
    statusText.textContent = 'Live camera scanning active. Point at any QR code to analyze.';
    if (!videoStream) {
      startCamera();
    }
  });

  container.querySelector('#btn-back-home').addEventListener('click', () => {
    stopCamera();
    if (visualizer3d) visualizer3d.destroy();
    navigateTo('home');
  });

  container.querySelector('#btn-qr-history').addEventListener('click', () => {
    stopCamera();
    if (visualizer3d) visualizer3d.destroy();
    navigateTo('qrHistory');
  });

  // Automatically start camera on mount
  startCamera();

  // Cleanup on unmount
  container.cleanup = () => {
    stopCamera();
    if (visualizer3d) {
      visualizer3d.destroy();
      visualizer3d = null;
    }
  };

  return container;
}
