import Tesseract from 'tesseract.js';
import { state, navigateTo, showToast, escapeHtml } from '../state.js';

export function renderOCRScannerScreen() {
  const container = document.createElement('div');
  container.className = 'screen ocr-screen';

  let videoStream = null;

  container.innerHTML = `
    <div class="screen-header">
      <button id="btn-back-home" class="btn btn-icon">← Back</button>
      <h2>Price-Tag OCR Intelligence</h2>
    </div>

    <!-- Capture Viewport Card -->
    <div class="card ocr-card">
      <div class="ocr-viewport-wrapper">
        <video id="ocr-video" playsinline muted style="display: none;"></video>
        <canvas id="ocr-canvas"></canvas>
        <div id="ocr-guide-box" class="ocr-guide-box">
          <div class="guide-frame">
            <span>Center Price Tag Inside This Box</span>
          </div>
        </div>
      </div>

      <div id="ocr-camera-status" class="camera-status-bar">
        <span class="status-indicator"></span>
        <span id="ocr-camera-status-text">Requesting camera...</span>
      </div>

      <div class="ocr-controls mt-3">
        <button id="btn-snap-photo" class="btn btn-primary">
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
          </svg>
          Capture Tag Photo
        </button>

        <label for="ocr-file-input" class="btn btn-outline file-upload-btn">
          <span>Upload Tag Image</span>
          <input type="file" id="ocr-file-input" accept="image/*" style="display: none;" />
        </label>
      </div>

      <!-- OCR Progress Bar -->
      <div id="ocr-progress-box" class="ocr-progress-box mt-3" style="display: none;">
        <div class="progress-bar-track">
          <div id="ocr-progress-bar" class="progress-bar-fill bg-primary" style="width: 0%;"></div>
        </div>
        <p id="ocr-progress-status" class="text-muted font-sm mt-1">Initializing OCR Engine...</p>
      </div>
    </div>

    <!-- OCR Results & Correction Card -->
    <div id="ocr-result-card" class="card mt-4" style="display: none;">
      <h3>OCR Detection Results</h3>

      <!-- Detected Prices Grid -->
      <div class="mt-3">
        <label class="font-sm text-muted">Detected Price Candidates:</label>
        <div id="price-candidates-list" class="price-candidates-grid mt-1"></div>
      </div>

      <!-- User Confirmation Form -->
      <form id="form-confirm-price" class="mt-4">
        <div class="form-group">
          <label for="input-confirmed-price">Verified Purchase Price (${state.user?.currency || 'INR'})</label>
          <input type="number" id="input-confirmed-price" class="form-control" step="0.01" min="0.01" required />
          <small class="text-muted">Ensure this is the final selling/discounted price, not the printed MRP.</small>
        </div>

        <div class="form-group">
          <label for="input-item-name">Item or Merchant Description</label>
          <input type="text" id="input-item-name" class="form-control" placeholder="e.g. Cotton T-Shirt, Organic Milk" required />
        </div>

        <div class="form-group">
          <label for="select-item-category">Spending Category</label>
          <select id="select-item-category" class="form-control">
            <option value="">-- Select Category --</option>
          </select>
        </div>

        <div class="button-group mt-3">
          <button type="submit" id="btn-proceed-impact" class="btn btn-primary">
            Preview Budget Impact →
          </button>
          <button type="button" id="btn-retake-ocr" class="btn btn-outline">
            Retake Image
          </button>
        </div>
      </form>

      <!-- Raw Recognised Text Details -->
      <div class="mt-4">
        <details>
          <summary class="font-sm text-muted">View Raw OCR Output</summary>
          <pre id="raw-ocr-text" class="code-box mt-2"></pre>
        </details>
      </div>
    </div>
  `;

  const video = container.querySelector('#ocr-video');
  const canvas = container.querySelector('#ocr-canvas');
  const ctx = canvas.getContext('2d');
  const statusText = container.querySelector('#ocr-camera-status-text');
  const snapBtn = container.querySelector('#btn-snap-photo');
  const fileInput = container.querySelector('#ocr-file-input');
  const progressBox = container.querySelector('#ocr-progress-box');
  const progressBar = container.querySelector('#ocr-progress-bar');
  const progressStatus = container.querySelector('#ocr-progress-status');
  const resultCard = container.querySelector('#ocr-result-card');
  const candidatesList = container.querySelector('#price-candidates-list');
  const priceInput = container.querySelector('#input-confirmed-price');
  const itemInput = container.querySelector('#input-item-name');
  const categorySelect = container.querySelector('#select-item-category');
  const rawTextEl = container.querySelector('#raw-ocr-text');
  const confirmForm = container.querySelector('#form-confirm-price');
  const retakeBtn = container.querySelector('#btn-retake-ocr');

  // Populate categories
  if (state.budgetOverview?.categories) {
    categorySelect.innerHTML = '<option value="">-- Select Category --</option>' + 
      state.budgetOverview.categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  }

  async function startCamera() {
    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      video.srcObject = videoStream;
      video.setAttribute('playsinline', 'true');
      await video.play();

      statusText.textContent = 'Camera active. Frame price tag and click "Capture Tag Photo".';
      drawCameraPreview();
    } catch (err) {
      statusText.textContent = `Camera unavailable: ${err.message}. Upload an image below.`;
      snapBtn.disabled = true;
    }
  }

  function stopCamera() {
    if (videoStream) {
      videoStream.getTracks().forEach(t => t.stop());
      videoStream = null;
    }
  }

  function drawCameraPreview() {
    if (!videoStream) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(drawCameraPreview);
  }

  // Preprocessing for OCR: Grayscale and contrast stretching
  function preprocessCanvas() {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      // Luminance formula
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Mild contrast boost
      const contrasted = gray > 140 ? 255 : (gray < 80 ? 0 : gray);
      d[i] = contrasted;
      d[i + 1] = contrasted;
      d[i + 2] = contrasted;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Trigger OCR processing
  async function processImage(dataUrl) {
    progressBox.style.display = 'block';
    snapBtn.disabled = true;
    resultCard.style.display = 'none';

    try {
      const result = await Tesseract.recognize(
        dataUrl,
        'eng',
        {
          logger: m => {
            if (m.status === 'recognizing text') {
              const pct = Math.round((m.progress || 0) * 100);
              progressBar.style.width = `${pct}%`;
              progressStatus.textContent = `Analyzing price tag... ${pct}%`;
            } else {
              progressStatus.textContent = m.status;
            }
          }
        }
      );

      const text = result.data.text || '';
      rawTextEl.textContent = text;
      parsePricesFromText(text);

      progressBox.style.display = 'none';
      resultCard.style.display = 'block';
    } catch (err) {
      progressBox.style.display = 'none';
      showToast(`OCR processing error: ${err.message}`, 'error');
    } finally {
      snapBtn.disabled = false;
    }
  }

  // Price parsing logic
  function parsePricesFromText(text) {
    const candidates = [];
    const lines = text.split('\n');

    // Regex for Currency prefixes and values
    // Matches ₹, Rs, INR, followed by numbers with optional commas and decimals
    const priceRegex = /(?:₹|rs\.?|inr|price|mrp|val)?\s*[:.-]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]+(?:\.[0-9]{2})?)/gi;

    lines.forEach(line => {
      const lower = line.toLowerCase();
      const isMRP = lower.includes('mrp') || lower.includes('max retail');
      const isDiscount = lower.includes('offer') || lower.includes('our price') || lower.includes('special') || lower.includes('sale') || lower.includes('now');

      let match;
      while ((match = priceRegex.exec(line)) !== null) {
        const rawNum = match[1].replace(/,/g, '');
        const val = parseFloat(rawNum);
        if (!isNaN(val) && val > 0 && val < 500000) {
          // Determine type label
          let label = 'Standard Price';
          if (isMRP) label = 'MRP (Maximum Retail Price)';
          else if (isDiscount) label = 'Offer / Selling Price';

          candidates.push({
            value: val,
            label,
            isMRP,
            isDiscount,
            lineText: line.trim()
          });
        }
      }
    });

    // Remove duplicates
    const unique = [];
    const seen = new Set();
    for (const c of candidates) {
      const key = `${c.value}_${c.isMRP}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(c);
      }
    }

    renderCandidates(unique);
  }

  function renderCandidates(candidates) {
    candidatesList.innerHTML = '';

    if (candidates.length === 0) {
      candidatesList.innerHTML = `
        <div class="alert alert-warning">
          No distinct price candidate identified with high confidence. Please enter the price manually below.
        </div>
      `;
      priceInput.value = '';
      return;
    }

    // Prefer offer/selling price over MRP if available
    const preferred = candidates.find(c => c.isDiscount) || candidates.find(c => !c.isMRP) || candidates[0];
    priceInput.value = preferred.value;

    candidates.forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `price-candidate-pill ${c.value === preferred.value ? 'active' : ''} ${c.isMRP ? 'candidate-mrp' : 'candidate-selling'}`;
      btn.innerHTML = `
        <span class="candidate-val">₹${c.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
        <span class="candidate-tag">${c.label}</span>
      `;
      btn.addEventListener('click', () => {
        container.querySelectorAll('.price-candidate-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        priceInput.value = c.value;
      });
      candidatesList.appendChild(btn);
    });
  }

  // Snap photo handler
  snapBtn.addEventListener('click', () => {
    if (!videoStream) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    preprocessCanvas();
    const dataUrl = canvas.toDataURL('image/png');
    stopCamera();
    processImage(dataUrl);
  });

  // Upload image handler
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      preprocessCanvas();
      const dataUrl = canvas.toDataURL('image/png');
      stopCamera();
      processImage(dataUrl);
    };
    img.src = URL.createObjectURL(file);
  });

  // Retake
  retakeBtn.addEventListener('click', () => {
    resultCard.style.display = 'none';
    startCamera();
  });

  // Proceed to Purchase Impact
  confirmForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const finalPrice = parseFloat(priceInput.value);
    const itemName = itemInput.value.trim();
    const catId = categorySelect.value ? parseInt(categorySelect.value) : null;

    if (!finalPrice || finalPrice <= 0) {
      showToast('Please enter a valid price.', 'warning');
      return;
    }

    state.proposedPurchase = {
      amount: finalPrice,
      merchant_name: itemName || 'Store Item',
      category_id: catId,
      transaction_type: 'RECEIPT_OCR',
      notes: `Extracted via OCR from price tag`
    };

    navigateTo('purchaseImpact');
  });

  // Back button
  container.querySelector('#btn-back-home').addEventListener('click', () => {
    stopCamera();
    navigateTo('home');
  });

  startCamera();

  container.cleanup = () => {
    stopCamera();
  };

  return container;
}

