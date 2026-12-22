import { api } from '../api.js';
import { state, navigateTo, showToast, formatCurrency, escapeHtml } from '../state.js';
import {
  normalizeOCRText,
  extractPriceTagAmount,
  extractBillPayableAmount,
  getOCRWorker,
  runBoundedOCR,
  terminateOCRWorker,
  setOCRLogger
} from '../ocrExtractor.js';
import { create3DBudgetCard } from '../visualizer3d.js';

/**
 * Safely renders development diagnostics for OCR detection.
 * Surfaces failure phases, reasons, rejected candidates, and recognized text lines.
 * Catches any formatting exception and logs it to console so diagnostics
 * never disrupt the main OCR scanning flow.
 *
 * @param {Object} diagnostics The diagnostics object returned by OCR extractor.
 * @returns {string} Safe HTML string for insertion into debug containers.
 */
export function renderDiagnosticsView(diagnostics) {
  if (!diagnostics || typeof diagnostics !== 'object') return '';
  try {
    const candidates = Array.isArray(diagnostics.candidates) ? diagnostics.candidates : [];
    const lines = Array.isArray(diagnostics.linesAnalyzed) ? diagnostics.linesAnalyzed : [];
    const failurePhase = diagnostics.failurePhase || null;
    const failureReason = diagnostics.failureReason || null;

    const candidatesHtml = candidates.map(c => `
      <div style="border-bottom: 1px solid rgba(255,255,255,0.06); padding: 4px 0;">
        <span style="color: ${c.accepted ? '#10b981' : '#ef4444'}; font-weight: bold;">[${c.accepted ? 'ACCEPTED' : 'REJECTED'}]</span>
        <span> ₹${c.amount != null ? Number(c.amount).toFixed(2) : 'N/A'} (token: "${escapeHtml(c.raw || '')}")</span>
        <span style="color: #94a3b8;"> | Label: ${escapeHtml(c.labelName || 'None')} (Score: ${c.score != null ? c.score : 0})</span>
        ${c.rejectReason ? `<br><small style="color: #f59e0b;">Reason: ${escapeHtml(c.rejectReason)}</small>` : ''}
      </div>
    `).join('');

    const linesHtml = lines.map((l, idx) => `
      <div><span style="color: #64748b;">L${idx + 1}:</span> "${escapeHtml(l.text || '')}" <span style="color: #38bdf8;">(${l.confidence != null ? Math.round(l.confidence) + '%' : 'N/A'})</span></div>
    `).join('');

    return `
      <details class="ocr-debug-details mt-2">
        <summary class="font-xs text-muted cursor-pointer" style="cursor: pointer; padding: 4px 0;">
          🔍 View OCR Diagnostics & Candidate Decisions
        </summary>
        <div class="font-mono font-xs mt-1" style="background: rgba(15, 23, 42, 0.85); padding: 8px; border-radius: 6px; border: 1px solid var(--border-color); max-height: 240px; overflow-y: auto;">
          ${failurePhase ? `
            <div style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.35); border-radius: 4px; padding: 6px; margin-bottom: 8px;">
              <span style="color: #f87171; font-weight: bold;">[PHASE: ${escapeHtml(failurePhase)}]</span>
              <div style="color: #fca5a5; font-size: 0.72rem; margin-top: 2px;">${escapeHtml(failureReason || 'Detection criteria not satisfied.')}</div>
            </div>
          ` : ''}
          <div style="color: #38bdf8; font-weight: bold; margin-bottom: 4px;">Recognized OCR Lines:</div>
          <div style="margin-bottom: 8px;">${linesHtml || 'No lines recognized.'}</div>
          <div style="color: #38bdf8; font-weight: bold; margin-bottom: 4px;">Price Candidates Evaluated:</div>
          <div>${candidatesHtml || 'No candidates evaluated.'}</div>
          ${diagnostics.selectedAmount != null ? `<div style="color: #10b981; font-weight: bold; margin-top: 6px;">Final Selected Price: ₹${Number(diagnostics.selectedAmount).toFixed(2)}</div>` : ''}
        </div>
      </details>
    `;
  } catch (err) {
    console.error('[SpendSense Diagnostics View Error]', err);
    return `<div class="font-xs text-muted">Diagnostics view encountered an error: ${escapeHtml(err.message)}</div>`;
  }
}

export function renderPurchaseImpactScreen() {
  const container = document.createElement('div');
  container.className = 'screen purchase-impact-screen';

  let isSubmitting = false;
  let activeMethod = 'tag'; // 'tag' or 'bill' ONLY
  let cameraStream = null;
  let animFrameId = null;
  let ocrIntervalId = null;
  let isScanningOCR = false;
  let capturedImageDataUrl = null;
  let detectedResult = null; // { amount, label, sourceType, message }
  let currentScannerState = 'idle'; // Explicit state: 'idle' | 'scanning' | 'success' | 'error'
  let candidateStreak = { amount: null, count: 0, lastSeen: 0, result: null };
  let currentCalculationRequestId = 0;
  let visualizer3d = null;

  async function loadScreen() {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back" class="btn btn-icon">← Back</button>
        <div>
          <h2>Module 2: Product Price & Budget Impact</h2>
          <span class="text-muted font-xs">Live camera feed with real-time 3D budget impact overlay</span>
        </div>
      </div>

      <!-- Price Detection Method Selection -->
      <div class="card mb-3">
        <div class="d-flex justify-between align-center">
          <div>
            <h3>Price Detection Scanner</h3>
            <p class="text-muted font-xs mb-0">Live camera auto-scans price tags or bills; 3D impact renders directly over camera view.</p>
          </div>
          <div class="input-method-tabs">
            <button id="tab-btn-tag" class="method-tab-btn ${activeMethod === 'tag' ? 'active' : ''}">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              Price-Tag Scanner
            </button>
            <button id="tab-btn-bill" class="method-tab-btn ${activeMethod === 'bill' ? 'active' : ''}">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
              Bill / Receipt Scanner
            </button>
          </div>
        </div>

        <!-- Camera / Image Upload Viewport with 3D OVERLAY -->
        <div class="scanner-container mt-3">
          <div class="scanner-viewport-wrapper" style="height: 380px;">
            <video id="scanner-video" playsinline muted style="display: none;"></video>
            <canvas id="scanner-canvas"></canvas>
            
            <!-- Dynamic Guidance Reticle -->
            <div id="scanner-guide" class="ocr-guide-box" style="height: ${activeMethod === 'tag' ? '160px' : '220px'}; width: ${activeMethod === 'tag' ? '85%' : '90%'};">
              <div class="guide-frame">
                <span id="guide-frame-label">${activeMethod === 'tag' ? 'Center Price Tag & Labels (e.g. OUR PRICE 300/-)' : 'Center Bill Summary (Total / Amount Payable)'}</span>
              </div>
            </div>

            <!-- 3D Budget Impact Object rendered DIRECTLY OVER the live camera feed -->
            <div id="budget-3d-camera-overlay" class="camera-overlay-container" style="display: none;"></div>
          </div>

          <div class="d-flex justify-between align-center mt-2">
            <span id="scanner-status" class="font-xs text-muted">Auto-scanning initializing...</span>
            <div class="button-group">
              <button id="btn-snap" class="btn btn-outline btn-sm">Capture Now</button>
              <button id="btn-toggle-cam" class="btn btn-outline btn-sm">Stop Camera</button>
              <button id="btn-rescan-price" class="btn btn-outline btn-sm">Clear 3D / Rescan</button>
              <label for="scanner-file-input" class="btn btn-outline btn-sm file-upload-btn">
                <span>Upload Image</span>
                <input type="file" id="scanner-file-input" accept="image/*" style="display: none;" />
              </label>
            </div>
          </div>

          <!-- OCR Processing Progress (For manual upload/capture) -->
          <div id="ocr-progress-container" class="mt-2" style="display: none;">
            <div class="progress-bar-track">
              <div id="ocr-progress-bar" class="progress-bar-fill bg-primary" style="width: 0%;"></div>
            </div>
            <span id="ocr-progress-text" class="font-xs text-muted mt-1">Analyzing image with OCR...</span>
          </div>

          <!-- OCR Failure / Ambiguity Notice -->
          <div id="ocr-error-banner" class="alert alert-warning mt-3" style="display: none;">
            <div class="d-flex justify-between align-center">
              <div>
                <strong>Detection Notice:</strong>
                <p id="ocr-error-text" class="font-sm mb-0">Could not confidently identify the price. Please keep the camera steady.</p>
              </div>
              <button id="btn-retry-capture" class="btn btn-primary btn-sm">Try Again</button>
            </div>
            <div id="ocr-debug-container-error" class="mt-2"></div>
          </div>
        </div>
      </div>

      <!-- Compact Category Allocation & Confirmation Controls (Appears below camera feed) -->
      <div id="confirmed-price-card" class="card mb-3" style="display: none;">
        <div class="result-header">
          <div>
            <h3>Live Detection Details & Confirmation</h3>
            <span class="font-xs text-muted" id="price-source-badge">Live OCR Detection</span>
          </div>
          <span class="badge badge-success font-sm">OCR Verified</span>
        </div>

        <div class="d-flex align-center gap-3 mt-2">
          <div class="flex-1">
            <span class="text-muted font-xs uppercase" id="detected-label-type">Selected Amount</span>
            <div class="single-price-value text-primary font-bold" id="display-single-price" style="font-size: 1.8rem;">₹0.00</div>
            <p class="font-xs text-muted mt-1" id="detected-evidence-text"></p>
          </div>
        </div>

        <!-- Category & Item Form -->
        <form id="form-budget-preview" class="mt-3 pt-2" style="border-top: 1px solid var(--border-color);">
          <div class="row" style="display: flex; gap: 1rem; flex-wrap: wrap;">
            <div class="form-group flex-1" style="min-width: 220px;">
              <label for="select-category" class="font-sm font-bold">Spending Category</label>
              <select id="select-category" class="form-control" required>
                <option value="">-- General / Uncategorized --</option>
              </select>
              <small class="text-muted">Selecting category immediately updates limits and the 3D card over the camera.</small>
            </div>

            <div class="form-group flex-1" style="min-width: 220px;">
              <label for="input-item-desc" class="font-sm font-bold">Item Description or Merchant (Optional)</label>
              <input type="text" id="input-item-desc" class="form-control" placeholder="e.g. Cotton T-Shirt, Restaurant Bill" />
            </div>
          </div>

          <!-- Warnings List -->
          <div id="impact-warnings-list" class="mt-2"></div>

          <!-- Confirmation Action -->
          <div class="action-buttons-group mt-3">
            <button type="button" id="btn-confirm-purchase" class="btn btn-primary btn-lg font-bold">
              Confirm & Save Purchase to MySQL
            </button>
          </div>
        </form>

        <div id="ocr-debug-container-success" class="mt-2"></div>
      </div>
    `;

    // Populate category dropdown
    const catSelect = container.querySelector('#select-category');
    if (state.budgetOverview?.categories) {
      catSelect.innerHTML = '<option value="">-- General / Uncategorized --</option>' +
        state.budgetOverview.categories.map(c => `
          <option value="${c.id}">
            ${c.name} ${c.limit ? `(Limit: ₹${c.limit})` : ''}
          </option>
        `).join('');
    }

    // Recalculate impact immediately when category changes
    catSelect.addEventListener('change', () => {
      if (currentScannerState === 'success' && detectedResult && detectedResult.amount) {
        runBudgetCalculation();
      }
    });

    // Navigation back
    container.querySelector('#btn-back').addEventListener('click', () => {
      stopCamera();
      if (visualizer3d) visualizer3d.destroy();
      navigateTo('home');
    });

    // Scanner Tab Switchers
    const tabTag = container.querySelector('#tab-btn-tag');
    const tabBill = container.querySelector('#tab-btn-bill');
    const guideFrame = container.querySelector('#scanner-guide');
    const guideLabel = container.querySelector('#guide-frame-label');

    tabTag.addEventListener('click', () => {
      activeMethod = 'tag';
      tabTag.classList.add('active');
      tabBill.classList.remove('active');
      guideFrame.style.height = '160px';
      guideFrame.style.width = '85%';
      guideLabel.textContent = 'Center Price Tag & Labels (e.g. OUR PRICE 300/-)';
      setScannerState('idle');
      resumeContinuousOCR();
    });

    tabBill.addEventListener('click', () => {
      activeMethod = 'bill';
      tabBill.classList.add('active');
      tabTag.classList.remove('active');
      guideFrame.style.height = '220px';
      guideFrame.style.width = '90%';
      guideLabel.textContent = 'Center Bill Summary (Total / Amount Payable)';
      setScannerState('idle');
      resumeContinuousOCR();
    });

    // Camera & OCR handlers
    setupCameraAndOCR();

    // Rescan button
    container.querySelector('#btn-rescan-price')?.addEventListener('click', () => {
      setScannerState('idle');
      resumeContinuousOCR();
    });

    container.querySelector('#btn-retry-capture')?.addEventListener('click', () => {
      setScannerState('idle');
      resumeContinuousOCR();
    });
  }

  // Central Scanner State Machine: 'idle' | 'scanning' | 'success' | 'error'
  function setScannerState(newState, data = null) {
    currentScannerState = newState;

    const overlay3dHost = container.querySelector('#budget-3d-camera-overlay');
    const guideEl = container.querySelector('#scanner-guide');
    const cardConfirmed = container.querySelector('#confirmed-price-card');
    const bannerError = container.querySelector('#ocr-error-banner');
    const progressContainer = container.querySelector('#ocr-progress-container');
    const snapBtn = container.querySelector('#btn-snap');
    const btnConfirm = container.querySelector('#btn-confirm-purchase');
    const priceDisplay = container.querySelector('#display-single-price');

    switch (newState) {
      case 'idle':
        detectedResult = null;
        state.lastImpactResult = null;
        capturedImageDataUrl = null;
        candidateStreak = { amount: null, count: 0, lastSeen: 0, result: null };
        if (overlay3dHost) {
          overlay3dHost.style.display = 'none';
          if (visualizer3d) visualizer3d.setVisible(false);
        }
        if (guideEl) guideEl.style.display = 'flex';
        if (cardConfirmed) cardConfirmed.style.display = 'none';
        if (bannerError) bannerError.style.display = 'none';
        if (progressContainer) progressContainer.style.display = 'none';
        if (priceDisplay) priceDisplay.textContent = '₹0.00';
        if (snapBtn) snapBtn.disabled = false;
        if (btnConfirm) btnConfirm.disabled = true;
        break;

      case 'scanning':
        detectedResult = null;
        state.lastImpactResult = null;
        if (overlay3dHost) {
          overlay3dHost.style.display = 'none';
          if (visualizer3d) visualizer3d.setVisible(false);
        }
        if (guideEl) guideEl.style.display = 'flex';
        if (cardConfirmed) cardConfirmed.style.display = 'none';
        if (bannerError) bannerError.style.display = 'none';
        if (progressContainer) progressContainer.style.display = 'block';
        if (priceDisplay) priceDisplay.textContent = '₹0.00';
        if (snapBtn) snapBtn.disabled = true;
        if (btnConfirm) btnConfirm.disabled = true;
        break;

      case 'success':
        detectedResult = data;
        if (progressContainer) progressContainer.style.display = 'none';
        if (bannerError) bannerError.style.display = 'none';
        if (snapBtn) snapBtn.disabled = false;
        if (btnConfirm) btnConfirm.disabled = false;
        displayDetectedSinglePrice(data);
        break;

      case 'error':
        detectedResult = null;
        state.lastImpactResult = null;
        candidateStreak = { amount: null, count: 0, lastSeen: 0, result: null };
        if (overlay3dHost) {
          overlay3dHost.style.display = 'none';
          if (visualizer3d) visualizer3d.setVisible(false);
        }
        if (guideEl) guideEl.style.display = 'flex';
        if (cardConfirmed) cardConfirmed.style.display = 'none';
        if (progressContainer) progressContainer.style.display = 'none';
        if (priceDisplay) priceDisplay.textContent = '₹0.00';
        if (snapBtn) snapBtn.disabled = false;
        if (btnConfirm) btnConfirm.disabled = true;

        const errorText = container.querySelector('#ocr-error-text');
        if (errorText) {
          errorText.textContent = (data && data.message) || 'Could not confidently identify the price. Please capture a clearer image.';
        }
        const debugContainer = container.querySelector('#ocr-debug-container-error');
        if (debugContainer && data && data.diagnostics) {
          try {
            debugContainer.innerHTML = renderDiagnosticsView(data.diagnostics);
          } catch (diagErr) {
            console.error('[SpendSense] Error rendering diagnostics in error state:', diagErr);
            debugContainer.innerHTML = '';
          }
        }
        if (bannerError) {
          bannerError.style.display = 'block';
        }
        break;
    }
  }

  function resetScanState() {
    setScannerState('idle');
  }

  function stopCamera() {
    stopContinuousOCR();
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (cameraStream) {
      cameraStream.getTracks().forEach(t => t.stop());
      cameraStream = null;
    }
  }

  function stopContinuousOCR() {
    if (ocrIntervalId) {
      clearInterval(ocrIntervalId);
      ocrIntervalId = null;
    }
  }

  function resumeContinuousOCR() {
    if (!cameraStream) {
      window.startCamera?.();
    }
    startContinuousOCR();
  }

  function startContinuousOCR() {
    stopContinuousOCR();
    ocrIntervalId = setInterval(async () => {
      // Keep continuous scanning active unless already confirmed or currently processing a frame
      if (!cameraStream || currentScannerState === 'success' || isScanningOCR) {
        return;
      }
      const video = container.querySelector('#scanner-video');
      if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
        return;
      }
      await analyzeFrame(false);
    }, 1200);
  }

  let analyzeFrame = null;

  function setupCameraAndOCR() {
    const video = container.querySelector('#scanner-video');
    const canvas = container.querySelector('#scanner-canvas');
    const ctx = canvas.getContext('2d');
    const statusText = container.querySelector('#scanner-status');
    const snapBtn = container.querySelector('#btn-snap');
    const toggleBtn = container.querySelector('#btn-toggle-cam');
    const fileInput = container.querySelector('#scanner-file-input');
    const progressBar = container.querySelector('#ocr-progress-bar');
    const progressText = container.querySelector('#ocr-progress-text');

    window.startCamera = async function() {
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        video.srcObject = cameraStream;
        video.setAttribute('playsinline', 'true');
        await video.play();
        statusText.textContent = `Live camera active. Auto-scanning ${activeMethod === 'tag' ? 'price tag' : 'bill'}...`;
        toggleBtn.textContent = 'Stop Camera';
        drawPreview();
        startContinuousOCR();
      } catch (err) {
        statusText.textContent = `Camera unavailable: ${err.message}. Upload an image below.`;
        toggleBtn.style.display = 'none';
      }
    };

    // Live Camera continuous render loop - keeps camera visible in background!
    function drawPreview() {
      if (!cameraStream) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      animFrameId = requestAnimationFrame(drawPreview);
    }

    let activeScanJobId = 0;

    function enhanceCanvasGrayscale(cvs) {
      const c = cvs.getContext('2d');
      const imgData = c.getImageData(0, 0, cvs.width, cvs.height);
      const d = imgData.data;

      // Fast integer Rec. 709 luma conversion + gentle S-curve to separate ink from paper without clipping highlights
      for (let i = 0; i < d.length; i += 4) {
        const g = (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8;
        const enhanced = g < 128
          ? (g * g) >> 7
          : 255 - (((255 - g) * (255 - g)) >> 7);
        d[i] = enhanced;
        d[i + 1] = enhanced;
        d[i + 2] = enhanced;
      }
      c.putImageData(imgData, 0, 0);
    }

    function prepareEnhancedImages() {
      const fullCanvas = document.createElement('canvas');
      const maxFullDim = 1280;
      const fullScale = Math.min(maxFullDim / Math.max(canvas.width, canvas.height), 1);
      fullCanvas.width = Math.round(canvas.width * fullScale);
      fullCanvas.height = Math.round(canvas.height * fullScale);
      const fullCtx = fullCanvas.getContext('2d');
      fullCtx.drawImage(canvas, 0, 0, fullCanvas.width, fullCanvas.height);
      enhanceCanvasGrayscale(fullCanvas);

      const guideEl = container.querySelector('#scanner-guide');
      const viewportEl = container.querySelector('.scanner-viewport-wrapper');

      let cropX, cropY, cropW, cropH;

      if (guideEl && viewportEl && canvas.width > 0 && canvas.height > 0) {
        const vRect = viewportEl.getBoundingClientRect();
        const gRect = guideEl.getBoundingClientRect();

        const canvasAspect = canvas.width / canvas.height;
        const viewportAspect = (vRect.width > 0 && vRect.height > 0) ? (vRect.width / vRect.height) : canvasAspect;

        let renderWidth, renderHeight, offsetX, offsetY;
        if (canvasAspect > viewportAspect) {
          renderHeight = vRect.height;
          renderWidth = renderHeight * canvasAspect;
          offsetX = (renderWidth - vRect.width) / 2;
          offsetY = 0;
        } else {
          renderWidth = vRect.width;
          renderHeight = renderWidth / canvasAspect;
          offsetX = 0;
          offsetY = (renderHeight - vRect.height) / 2;
        }

        const scale = canvas.width / Math.max(renderWidth, 1);
        const guideXInRendered = (gRect.left - vRect.left) + offsetX;
        const guideYInRendered = (gRect.top - vRect.top) + offsetY;

        const baseCropX = guideXInRendered * scale;
        const baseCropY = guideYInRendered * scale;
        const baseCropW = gRect.width * scale;
        const baseCropH = gRect.height * scale;

        // Generous 35% safety margins so multi-line text is not cut off
        const marginX = baseCropW * 0.35;
        const marginY = baseCropH * 0.35;

        cropX = Math.max(0, Math.round(baseCropX - marginX));
        cropY = Math.max(0, Math.round(baseCropY - marginY));
        cropW = Math.min(canvas.width - cropX, Math.round(baseCropW + 2 * marginX));
        cropH = Math.min(canvas.height - cropY, Math.round(baseCropH + 2 * marginY));
      } else {
        if (activeMethod === 'tag') {
          cropX = Math.round(canvas.width * 0.05);
          cropW = Math.round(canvas.width * 0.90);
          cropY = Math.round(canvas.height * 0.15);
          cropH = Math.round(canvas.height * 0.65);
        } else {
          cropX = Math.round(canvas.width * 0.05);
          cropW = Math.round(canvas.width * 0.90);
          cropY = Math.round(canvas.height * 0.08);
          cropH = Math.round(canvas.height * 0.84);
        }
        cropX = Math.max(0, cropX);
        cropY = Math.max(0, cropY);
        cropW = Math.min(canvas.width - cropX, cropW);
        cropH = Math.min(canvas.height - cropY, cropH);
      }

      const cropCanvas = document.createElement('canvas');
      const upscale = cropW < 800 ? Math.min(960 / cropW, 2.0) : 1.0;
      cropCanvas.width = Math.round(cropW * upscale);
      cropCanvas.height = Math.round(cropH * upscale);
      const cropCtx = cropCanvas.getContext('2d');
      cropCtx.imageSmoothingEnabled = true;
      cropCtx.imageSmoothingQuality = 'high';
      cropCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropCanvas.width, cropCanvas.height);
      enhanceCanvasGrayscale(cropCanvas);

      return {
        croppedCanvas: cropCanvas,
        fullCanvas: fullCanvas
      };
    }

    // Continuous & Manual Frame Analyzer with Persistent Worker & Preemption
    analyzeFrame = async function(isManual = false) {
      if (isScanningOCR && !isManual) {
        return;
      }

      const currentJobId = ++activeScanJobId;
      isScanningOCR = true;

      try {
        if (isManual) {
          stopContinuousOCR();
          setScannerState('scanning');
          progressBar.style.width = '15%';
          progressText.textContent = 'Capturing frame and initializing OCR worker...';
        }

        // Grab fresh frame from video
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        }

        const enhanced = prepareEnhancedImages();

        if (!isManual) {
          statusText.textContent = `Auto-Scanning: Analyzing ${activeMethod === 'tag' ? 'price tag' : 'bill'} frame...`;
        }

        // Run bounded OCR on cropped canvas with persistent worker
        const resultCropped = await runBoundedOCR(enhanced.croppedCanvas, {
          timeoutMs: 5000,
          logger: m => {
            if (m.status === 'recognizing text' && isManual) {
              const pct = Math.min(Math.round((m.progress || 0) * 80) + 15, 95);
              progressBar.style.width = `${pct}%`;
              progressText.textContent = `Analyzing text with OCR... ${pct}%`;
            }
          }
        });

        // If a newer manual scan was triggered while this was processing, discard this one
        if (currentJobId !== activeScanJobId) {
          return;
        }

        let extractionResult = activeMethod === 'tag'
          ? extractPriceTagAmount(resultCropped.data)
          : extractBillPayableAmount(resultCropped.data);

        // Fallback to full frame in manual capture mode if cropped ROI missed the price
        if ((!extractionResult.success || !extractionResult.amount) && enhanced.fullCanvas && isManual) {
          progressText.textContent = 'Refining search across full frame...';
          const resultFull = await runBoundedOCR(enhanced.fullCanvas, { timeoutMs: 5000 });
          if (currentJobId !== activeScanJobId) return;

          const fallback = activeMethod === 'tag'
            ? extractPriceTagAmount(resultFull.data)
            : extractBillPayableAmount(resultFull.data);
          if (fallback.success && fallback.amount) {
            extractionResult = fallback;
          }
        }

        if (extractionResult.success && extractionResult.amount && extractionResult.amount > 0) {
          capturedImageDataUrl = canvas.toDataURL('image/png');
          const now = Date.now();
          const amt = extractionResult.amount;
          const isHighScore = extractionResult.selected && extractionResult.selected.score >= 110;
          const isSame = candidateStreak.amount === amt && (now - candidateStreak.lastSeen < 4000);

          if (isSame) {
            candidateStreak.count++;
          } else {
            candidateStreak = { amount: amt, count: 1, lastSeen: now, result: extractionResult };
          }

          // Stable candidate consensus: High score candidate (e.g. OUR PRICE 300/-) or >= 2 consistent frames
          if (isManual || isHighScore || candidateStreak.count >= 2) {
            stopContinuousOCR();
            setScannerState('success', extractionResult);
            statusText.textContent = `3D Budget Impact Object rendered over camera. Detected: ₹${amt.toFixed(2)}`;
          } else {
            statusText.textContent = `Price candidate detected (₹${amt.toFixed(2)})... validating frame stability...`;
          }
        } else {
          if (Date.now() - candidateStreak.lastSeen > 3500) {
            candidateStreak = { amount: null, count: 0, lastSeen: 0, result: null };
          }
          if (isManual) {
            setScannerState('error', extractionResult);
          } else {
            statusText.textContent = `Auto-Scanning: Center ${activeMethod === 'tag' ? 'price tag' : 'bill'} inside guide frame...`;
          }
        }
      } catch (err) {
        if (currentJobId !== activeScanJobId) return;

        const failurePhase = err.code === 'OCR_TIMEOUT' ? 'OCR_TIMEOUT' : 'PROCESSING_ERROR';
        const failureReason = err.message || 'Image processing failed.';

        if (isManual) {
          setScannerState('error', {
            failurePhase,
            failureReason,
            message: err.code === 'OCR_TIMEOUT'
              ? 'OCR processing timed out. Please hold steady and try capturing again.'
              : `Could not process image: ${err.message}. Please capture a clearer image.`,
            diagnostics: {
              failurePhase,
              failureReason,
              candidates: [],
              linesAnalyzed: []
            }
          });
        } else {
          statusText.textContent = `Auto-Scanning active: Align ${activeMethod === 'tag' ? 'price tag' : 'bill'}...`;
        }
      } finally {
        if (currentJobId === activeScanJobId) {
          isScanningOCR = false;
        }
      }
    };

    // Manual Capture Button - Preempts auto-scan immediately and grabs fresh frame
    snapBtn.addEventListener('click', () => {
      if (!cameraStream) return;
      analyzeFrame(true);
    });

    // Toggle Camera Button
    toggleBtn.addEventListener('click', () => {
      if (cameraStream) {
        stopCamera();
        statusText.textContent = 'Camera stopped.';
        toggleBtn.textContent = 'Start Camera';
      } else {
        window.startCamera();
      }
    });

    // File Upload Fallback
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      stopContinuousOCR();
      setScannerState('scanning');
      const img = new Image();
      img.onload = async () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        capturedImageDataUrl = canvas.toDataURL('image/png');
        const enhanced = prepareEnhancedImages();

        try {
          const resultCropped = await runBoundedOCR(enhanced.croppedCanvas, { timeoutMs: 7000 });
          let extractionResult = activeMethod === 'tag'
            ? extractPriceTagAmount(resultCropped.data)
            : extractBillPayableAmount(resultCropped.data);

          if ((!extractionResult.success || !extractionResult.amount) && enhanced.fullCanvas) {
            const resultFull = await runBoundedOCR(enhanced.fullCanvas, { timeoutMs: 7000 });
            const fallback = activeMethod === 'tag'
              ? extractPriceTagAmount(resultFull.data)
              : extractBillPayableAmount(resultFull.data);
            if (fallback.success && fallback.amount) {
              extractionResult = fallback;
            }
          }

          if (extractionResult.success && extractionResult.amount) {
            setScannerState('success', extractionResult);
          } else {
            setScannerState('error', extractionResult);
          }
        } catch (err) {
          setScannerState('error', {
            failurePhase: err.code === 'OCR_TIMEOUT' ? 'OCR_TIMEOUT' : 'FILE_ERROR',
            failureReason: err.message,
            message: `File OCR processing failed: ${err.message}.`
          });
        }
      };
      img.src = URL.createObjectURL(file);
    });

    // Start camera and continuous auto-scan on initial load
    window.startCamera();
  }

  // Display Detected Price & trigger authoritative budget impact calculation
  function displayDetectedSinglePrice(res) {
    const card = container.querySelector('#confirmed-price-card');
    card.style.display = 'block';

    const sourceBadge = container.querySelector('#price-source-badge');
    const labelType = container.querySelector('#detected-label-type');
    const priceDisplay = container.querySelector('#display-single-price');
    const evidenceText = container.querySelector('#detected-evidence-text');
    const debugContainer = container.querySelector('#ocr-debug-container-success');

    sourceBadge.textContent = res.sourceType === 'PRICE_TAG' ? 'Physical Price Tag OCR' : 'Bill / Receipt OCR';
    labelType.textContent = res.label || (res.sourceType === 'PRICE_TAG' ? 'Selling Price' : 'Final Payable Total');
    priceDisplay.textContent = formatCurrency(res.amount, state.user?.currency);
    evidenceText.textContent = res.message;

    if (debugContainer && res.diagnostics) {
      try {
        debugContainer.innerHTML = renderDiagnosticsView(res.diagnostics);
      } catch (diagErr) {
        console.error('[SpendSense] Error rendering diagnostics in success state:', diagErr);
        debugContainer.innerHTML = '';
      }
    }

    const descInput = container.querySelector('#input-item-desc');
    if (!descInput.value) {
      descInput.value = res.sourceType === 'PRICE_TAG' ? 'Price Tag Item' : 'Store Receipt';
    }

    // Automatically calculate authoritative budget impact
    runBudgetCalculation();
  }

  // Authoritative Budget Calculation with Asynchronous Race-Condition Protection
  async function runBudgetCalculation() {
    if (currentScannerState !== 'success' || !detectedResult || !detectedResult.amount) return;

    const reqId = ++currentCalculationRequestId;
    const amount = detectedResult.amount;
    const catVal = container.querySelector('#select-category').value;
    const categoryId = catVal ? parseInt(catVal) : null;
    const itemDesc = container.querySelector('#input-item-desc').value.trim() || 
      (detectedResult.sourceType === 'PRICE_TAG' ? 'Price Tag Item' : 'Store Receipt');

    try {
      const res = await api.previewImpact(amount, categoryId);
      // Discard stale asynchronous responses
      if (reqId !== currentCalculationRequestId) return;

      const impact = res.impact;
      let categoryName = 'General';
      if (categoryId && state.budgetOverview?.categories) {
        const found = state.budgetOverview.categories.find(c => c.id === categoryId);
        if (found) categoryName = found.name;
      }

      state.lastImpactResult = {
        ...impact,
        merchant_name: itemDesc,
        category_id: categoryId,
        category_name: categoryName,
        transaction_type: detectedResult.sourceType === 'PRICE_TAG' ? 'RECEIPT_OCR' : 'MANUAL',
        notes: `OCR Extracted (${detectedResult.label}): ₹${amount.toFixed(2)}`
      };

      displayImpactResults(state.lastImpactResult);
    } catch (err) {
      if (reqId === currentCalculationRequestId) {
        showToast(err.message || 'Failed to calculate budget impact', 'error');
      }
    }
  }

  function displayImpactResults(impact) {
    // 1. Render 3D Budget Impact Object DIRECTLY OVER the live camera feed
    const overlay3dHost = container.querySelector('#budget-3d-camera-overlay');
    const guideEl = container.querySelector('#scanner-guide');
    if (guideEl) guideEl.style.display = 'none'; // hide reticle while 3D card floats

    if (overlay3dHost) {
      overlay3dHost.style.display = 'block';
      if (visualizer3d) {
        visualizer3d.update(impact);
        visualizer3d.setVisible(true);
      } else {
        visualizer3d = create3DBudgetCard(overlay3dHost, impact);
      }
    }

    // 2. Warnings list in compact card below camera
    const warningsBox = container.querySelector('#impact-warnings-list');
    if (warningsBox) {
      if (impact.warnings && impact.warnings.length > 0) {
        warningsBox.innerHTML = impact.warnings.map(w => `
          <div class="alert alert-warning mb-2 font-xs">
            <strong>Alert:</strong> ${escapeHtml(w)}
          </div>
        `).join('');
      } else {
        warningsBox.innerHTML = `
          <div class="alert alert-success font-xs">
            ✓ Confirmed amount fits safely within your monthly threshold.
          </div>
        `;
      }
    }

    // Action button: Explicit Confirmation to save purchase (Requirement 4 & D.6)
    const confirmBtn = container.querySelector('#btn-confirm-purchase');
    confirmBtn.onclick = async () => {
      if (isSubmitting) return;

      if (currentScannerState !== 'success' || !detectedResult || !detectedResult.amount) {
        showToast('Cannot confirm purchase without a validated detected price.', 'error');
        return;
      }

      const merchantName = container.querySelector('#input-item-desc').value.trim() || 
        (detectedResult.sourceType === 'PRICE_TAG' ? 'Price Tag Item' : 'Store Receipt');
      const amount = detectedResult.amount;
      const catVal = container.querySelector('#select-category').value;
      const categoryId = catVal ? parseInt(catVal) : null;
      const idempotencyKey = `ocr_tx_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      isSubmitting = true;
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Recording Transaction to MySQL...';

      try {
        const payload = {
          amount,
          merchant_name: merchantName,
          category_id: categoryId,
          transaction_type: detectedResult.sourceType === 'PRICE_TAG' ? 'RECEIPT_OCR' : 'MANUAL',
          notes: `Confirmed via OCR ${detectedResult.sourceType}: ₹${amount.toFixed(2)}`,
          idempotency_key: idempotencyKey
        };

        const res = await api.createTransaction(payload);
        state.budgetOverview = res.budget_overview;
        showToast('Purchase confirmed and saved to your transaction history!', 'success');

        resetScanState();
        stopCamera();
        if (visualizer3d) visualizer3d.destroy();
        navigateTo('history');
      } catch (err) {
        showToast(err.message || 'Transaction submission failed', 'error');
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Confirm & Save Purchase to MySQL';
      } finally {
        isSubmitting = false;
      }
    };
  }

  loadScreen();

  container.cleanup = () => {
    stopCamera();
    if (visualizer3d) {
      visualizer3d.destroy();
      visualizer3d = null;
    }
    terminateOCRWorker().catch(() => {});
  };

  return container;
}
