import * as THREE from 'three';
import { api } from '../api.js';
import { state, navigateTo, showToast, formatCurrency, escapeHtml } from '../state.js';
import { buildCategory3DObject } from '../visualizer3d.js';

export function renderARViewScreen() {
  const container = document.createElement('div');
  container.className = 'screen ar-screen';

  let currentXRSession = null;
  let activeRenderer = null;
  let animationId = null;
  let videoStream = null;
  let previewResizeObserver = null;

  // Retrieve authoritative calculation from Module 2 (purchaseImpact.js)
  const impact = state.lastImpactResult;
  const hasValidCalculation = Boolean(impact && typeof impact.proposed_amount === 'number' && impact.proposed_amount > 0);

  // Prevent stale 3D preview data: When no valid calculation exists, display a clear prompt
  if (!hasValidCalculation) {
    container.innerHTML = `
      <div class="screen-header">
        <button id="btn-back-impact" class="btn btn-icon">← Back to Module 2</button>
        <div>
          <h2>AR Budget Impact Visualization</h2>
          <span class="text-muted font-xs">Live camera feed with 3D budget impact overlay</span>
        </div>
      </div>

      <div class="card empty-state-card text-center p-5 mt-4" style="max-width: 620px; margin: 3rem auto; padding: 2.5rem 1.5rem;">
        <div style="font-size: 3.5rem; margin-bottom: 1rem;">📦</div>
        <h3>No Active Purchase Detected</h3>
        <p class="text-muted mt-2 mb-4" style="line-height: 1.6;">
          No valid price detection or budget impact calculation is currently active. 
          To experience 3D AR budget tracking over your camera feed, please scan a physical product price tag or store bill in Module 2 first.
        </p>
        <button id="btn-go-scan" class="btn btn-primary btn-lg font-bold">
          ← Scan Price Tag / Bill in Module 2
        </button>
      </div>
    `;

    container.querySelector('#btn-back-impact').addEventListener('click', () => {
      navigateTo('purchaseImpact');
    });
    container.querySelector('#btn-go-scan').addEventListener('click', () => {
      navigateTo('purchaseImpact');
    });

    container.cleanup = () => {};
    return container;
  }

  // Derive visual indicator of budget alert status (Within Budget vs Warning vs Deficit)
  let alertStatus = 'SAFE';
  let alertColor = '#10b981'; // Green
  let alertHex = 0x10b981;
  let statusBadgeText = 'Within Budget';
  let statusBadgeClass = 'badge-success';
  let statusCardPill = '✓ WITHIN BUDGET';

  if (impact.recommendation === 'OVER_BUDGET' || impact.after_remaining < 0) {
    alertStatus = 'OVER_BUDGET';
    alertColor = '#ef4444'; // Red
    alertHex = 0xef4444;
    statusBadgeText = 'Budget Limit Exceeded';
    statusBadgeClass = 'badge-error';
    statusCardPill = '⚠ BUDGET LIMIT EXCEEDED';
  } else if (impact.recommendation === 'CAUTION' || impact.after_utilization_pct >= 80) {
    alertStatus = 'CAUTION';
    alertColor = '#f59e0b'; // Amber
    alertHex = 0xf59e0b;
    statusBadgeText = 'Near Warning Ceiling';
    statusBadgeClass = 'badge-warning';
    statusCardPill = '⚠ NEAR WARNING CEILING';
  }

  container.innerHTML = `
    <div class="screen-header">
      <button id="btn-back-impact" class="btn btn-icon">← Back to Module 2</button>
      <div>
        <h2>AR Budget Impact Visualization</h2>
        <span class="text-muted font-xs">Live camera feed with 3D budget impact overlay</span>
      </div>
    </div>

    <!-- WebXR Device AR Capability Banner -->
    <div id="xr-capability-box" class="card mb-3">
      <div class="capability-header">
        <span id="xr-capability-badge" class="badge">Checking WebXR...</span>
        <span id="xr-capability-title" class="font-bold">Device AR Capability Check</span>
      </div>
      <p id="xr-capability-desc" class="font-sm text-muted mt-2">Checking browser support for WebXR immersive-ar and hit-test surface detection...</p>
      
      <div class="ar-control-bar mt-2">
        <button id="btn-start-webxr" class="btn btn-accent btn-lg font-bold" style="display: none;">
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-2 1m2-1l-2-1m2 1v2.5M14 4l-2-1-2 1M4 7l2-1M4 7l2 1M4 7v2.5M12 21l-2-1m2 1l2-1m-2 1v-2.5M6 18l-2-1v-2.5M18 18l2-1v-2.5" />
          </svg>
          Start WebXR AR Surface Placement
        </button>
      </div>
    </div>

    <!-- 3D Viewport Card: Renders 3D object DIRECTLY OVER LIVE CAMERA FEED -->
    <div class="card viewport-card">
      <div class="viewport-header d-flex justify-between align-center">
        <span id="viewport-mode-label" class="badge badge-warning">3D Camera Overlay Preview — AR tracking unavailable on this device</span>
        <div class="d-flex align-center gap-2">
          <span class="badge ${statusBadgeClass}">${statusBadgeText}</span>
          <span class="text-muted font-sm font-bold">${escapeHtml(impact.merchant_name || 'Product')}</span>
        </div>
      </div>

      <div id="ar-canvas-container" class="ar-canvas-container" style="position: relative; height: 380px;">
        <video id="ar-bg-video" playsinline muted autoplay style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1;"></video>
        <div id="ar-threejs-host" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 2;"></div>
      </div>

      <!-- AR / 3D Stats Overlay -->
      <div class="ar-stats-overlay">
        <div class="stat-pill">
          <span>Confirmed Price</span>
          <strong class="text-primary">${formatCurrency(impact.proposed_amount, state.user?.currency)}</strong>
        </div>
        <div class="stat-pill">
          <span>Category</span>
          <strong>${escapeHtml(impact.category_name || 'General')}</strong>
        </div>
        <div class="stat-pill">
          <span>Remaining Budget</span>
          <strong style="color: ${alertColor};">
            ${formatCurrency(impact.after_remaining, state.user?.currency)}
          </strong>
        </div>
        <div class="stat-pill">
          <span>Budget Consumption</span>
          <strong style="color: ${alertColor};">
            ${impact.after_utilization_pct}%
          </strong>
        </div>
      </div>

      <p class="font-xs text-muted mt-2 text-center">
        3D object rendered directly over live camera • Drag to rotate • Live background feed active
      </p>

      <!-- Action Controls: Explicit Confirmation & Navigation -->
      <div class="d-flex justify-between align-center mt-3 pt-2" style="border-top: 1px solid var(--border-color); gap: 1rem; flex-wrap: wrap;">
        <button id="btn-back-to-scanner" class="btn btn-outline btn-md">
          ← Back to Scanner
        </button>
        <button id="btn-confirm-ar-purchase" class="btn btn-primary btn-md font-bold">
          Confirm & Save Purchase
        </button>
      </div>
    </div>

    <!-- Technical Hardware Notes -->
    <div class="technical-notice mt-4">
      <strong>Real-World AR Surface Tracking Requirement:</strong>
      <p class="font-sm mt-1">
        Genuine AR surface detection requires an ARCore-compatible Android device (with Google Play Services for AR) running Chrome over HTTPS or localhost. When AR surface tracking is unavailable, SpendSense AR renders an interactive 3D WebGL preview model directly over the live camera feed and clearly marks it as "3D Camera Overlay Preview — AR tracking unavailable" without fabricating false camera tracking.
      </p>
    </div>

    <!-- WebXR DOM Overlay HUD during active AR Session -->
    <div id="webxr-overlay" class="webxr-dom-overlay" style="display: none;">
      <div class="xr-hud-top">
        <div class="xr-title-badge">SpendSense AR • Surface Tracking</div>
        <button id="btn-exit-ar" class="btn btn-danger btn-sm">Exit AR</button>
      </div>
      <div class="xr-hud-instructions">
        <p id="xr-prompt-text">Scanning physical surfaces... Move your phone slowly over a table or floor.</p>
      </div>
    </div>
  `;

  const canvasHost = container.querySelector('#ar-threejs-host');
  const bgVideo = container.querySelector('#ar-bg-video');
  const capabilityBadge = container.querySelector('#xr-capability-badge');
  const capabilityDesc = container.querySelector('#xr-capability-desc');
  const startXRBtn = container.querySelector('#btn-start-webxr');
  const modeLabel = container.querySelector('#viewport-mode-label');
  const overlay = container.querySelector('#webxr-overlay');
  const exitARBtn = container.querySelector('#btn-exit-ar');
  const promptText = container.querySelector('#xr-prompt-text');
  const confirmARBtn = container.querySelector('#btn-confirm-ar-purchase');
  const backScannerBtn = container.querySelector('#btn-back-to-scanner');

  // Start background live camera video
  async function startBackgroundCamera() {
    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      bgVideo.srcObject = videoStream;
      await bgVideo.play();
    } catch (e) {
      console.warn('Background camera stream unavailable:', e);
      bgVideo.style.display = 'none';
    }
  }

  // Check WebXR Device Capability
  async function checkWebXR() {
    if ('xr' in navigator && navigator.xr.isSessionSupported) {
      try {
        const supported = await navigator.xr.isSessionSupported('immersive-ar');
        if (supported) {
          capabilityBadge.className = 'badge badge-success';
          capabilityBadge.textContent = 'WebXR AR Supported';
          capabilityDesc.textContent = 'Hardware surface tracking (ARCore/WebXR hit-test) is supported on this device. Click "Start WebXR AR Surface Placement" below.';
          startXRBtn.style.display = 'inline-flex';
          modeLabel.className = 'badge badge-success';
          modeLabel.textContent = 'WebXR AR Ready';
        } else {
          showXRUnavailable('WebXR immersive-ar session is not supported on this browser/OS platform.');
        }
      } catch (e) {
        showXRUnavailable(`WebXR probe error: ${e.message}`);
      }
    } else {
      showXRUnavailable('WebXR Device API is not available in this browser environment.');
    }
  }

  function showXRUnavailable(reason) {
    capabilityBadge.className = 'badge badge-warning';
    capabilityBadge.textContent = 'ARCore / WebXR Unavailable';
    capabilityDesc.innerHTML = `
      ${reason}<br>
      To experience genuine physical surface tracking, access this application using Chrome on an ARCore-compatible Android phone over HTTPS.
    `;
    modeLabel.className = 'badge badge-warning';
    modeLabel.textContent = '3D Camera Overlay Preview — AR tracking unavailable on this device';
  }

  // Setup Transparent 3D WebGL Camera Overlay Preview
  function setup3DPreview() {
    const scene = new THREE.Scene();
    scene.background = null; // Completely transparent: live camera feed shows in background!

    const width = canvasHost.clientWidth || 500;
    const height = canvasHost.clientHeight || 380;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.set(0, 0.08, 2.38);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true, // Transparent clear!
      powerPreference: 'high-performance'
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    canvasHost.innerHTML = '';
    canvasHost.appendChild(renderer.domElement);
    activeRenderer = renderer;

    if (previewResizeObserver) {
      previewResizeObserver.disconnect();
      previewResizeObserver = null;
    }
    if (typeof ResizeObserver !== 'undefined') {
      previewResizeObserver = new ResizeObserver(() => {
        const w = canvasHost.clientWidth || 500;
        const h = canvasHost.clientHeight || 380;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
          renderer.setSize(w, h);
        }
      });
      previewResizeObserver.observe(canvasHost);
    }

    // Helper: Floating 3D Financial Badge for Category Object
    function buildFloatingBadge(amount, categoryName, colorHex) {
      const bCanvas = document.createElement('canvas');
      bCanvas.width = 512;
      bCanvas.height = 120;
      const bctx = bCanvas.getContext('2d');

      bctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      bctx.beginPath();
      bctx.roundRect(8, 8, 496, 104, 52);
      bctx.fill();

      bctx.strokeStyle = typeof colorHex === 'string' ? colorHex : `#${colorHex.toString(16).padStart(6, '0')}`;
      bctx.lineWidth = 6;
      bctx.beginPath();
      bctx.roundRect(8, 8, 496, 104, 52);
      bctx.stroke();

      bctx.fillStyle = '#38bdf8';
      bctx.font = 'bold 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      const text = `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} • ${categoryName || 'General'}`;
      bctx.fillText(text, 256, 60);

      const bTex = new THREE.CanvasTexture(bCanvas);
      bTex.generateMipmaps = true;
      bTex.minFilter = THREE.LinearMipmapLinearFilter;
      bTex.magFilter = THREE.LinearFilter;
      if (renderer && renderer.capabilities) {
        bTex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
      }
      bTex.needsUpdate = true;

      const badgePlane = new THREE.PlaneGeometry(1.0, 0.24);
      const badgeMat = new THREE.MeshBasicMaterial({
        map: bTex,
        transparent: true,
        side: THREE.DoubleSide
      });
      const badgeMesh = new THREE.Mesh(badgePlane, badgeMat);
      badgeMesh.position.set(0, 0.44, 0);
      return badgeMesh;
    }

    // High-Resolution Ultra-HD Texture generator for 3D Purchase Impact Card (2048x1360, aspect ratio 1.50588)
    function createCardTexture() {
      const cardCanvas = document.createElement('canvas');
      cardCanvas.width = 2048;
      cardCanvas.height = 1360;
      const ctx = cardCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.textRendering = 'optimizeLegibility';

      // 1. Deep Obsidian Card Backdrop (100% opaque, high contrast against live camera view)
      const grad = ctx.createLinearGradient(0, 0, 2048, 1360);
      grad.addColorStop(0, '#060a12');
      grad.addColorStop(0.5, '#0b1324');
      grad.addColorStop(1, '#0e172a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(0, 0, 2048, 1360, 48);
      ctx.fill();

      // 2. Alert Glowing Border
      ctx.strokeStyle = alertColor;
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.roundRect(0, 0, 2048, 1360, 48);
      ctx.stroke();

      // 3. Subtle Inner Outline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(20, 20, 2008, 1320, 38);
      ctx.stroke();

      // 4. Header Bar: Application Branding & Category Tag
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('SPENDSENSE AR  •  PURCHASE IMPACT', 90, 110);

      // Category Badge (Top-Right)
      const catName = (impact.category_name || 'General').toUpperCase();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(1440, 62, 518, 70, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f3e8ff';
      ctx.font = 'bold 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CATEGORY: ' + catName, 1699, 110);
      ctx.textAlign = 'left';

      // Divider Line 1
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(90, 165);
      ctx.lineTo(1958, 165);
      ctx.stroke();

      // 5. Hero Purchase Amount Section
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('DETECTED PURCHASE AMOUNT', 90, 230);

      // Ultra-Bold White Hero Amount
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 128px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const amountVal = Number(impact.proposed_amount || 0);
      const amountFormatted = '₹' + amountVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      ctx.fillText(amountFormatted, 85, 365);

      // Item Descriptor
      const prodName = impact.merchant_name || 'Price Tag Item';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '500 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Item: ' + (prodName.length > 36 ? prodName.substring(0, 34) + '...' : prodName), 90, 435);

      // Divider Line 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(90, 485);
      ctx.lineTo(1958, 485);
      ctx.stroke();

      // 6. Two High-Contrast Stat Dashboard Tiles
      // Tile 1: Remaining Budget After
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = alertColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(90, 525, 910, 400, 28);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('REMAINING BUDGET AFTER', 130, 595);

      ctx.fillStyle = alertColor;
      ctx.font = 'bold 84px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const remVal = Number(impact.after_remaining || 0);
      const remFormatted = '₹' + remVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      ctx.fillText(remFormatted, 130, 710);

      ctx.fillStyle = '#64748b';
      ctx.font = '34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(remVal < 0 ? 'Deficit over monthly ceiling' : 'Available spending capacity', 130, 810);

      // Tile 2: Budget Consumption %
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(1048, 525, 910, 400, 28);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('BUDGET CONSUMPTION', 1088, 595);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 84px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const utilPct = `${impact.after_utilization_pct || 0}%`;
      ctx.fillText(utilPct, 1088, 710);

      ctx.fillStyle = '#64748b';
      ctx.font = '34px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('Of monthly total threshold', 1088, 810);

      // 7. Alert Status Banner Across Bottom
      ctx.fillStyle = alertColor;
      ctx.beginPath();
      ctx.roundRect(90, 970, 1868, 175, 30);
      ctx.fill();

      ctx.fillStyle = '#060a12';
      ctx.font = 'bold 64px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusCardPill, 1024, 1057);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      const texture = new THREE.CanvasTexture(cardCanvas);
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      if (renderer && renderer.capabilities) {
        texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
      }
      texture.needsUpdate = true;
      return texture;
    }

    // Atmospheric & Silhouette Lighting (Ambient + Key Directional + Rim Light)
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.1);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
    dirLight.position.set(-2, 3, 2.5);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(alertHex, 0.9);
    rimLight.position.set(2, -1, -2);
    scene.add(rimLight);

    const pointLight = new THREE.PointLight(alertHex, 2.4, 50);
    pointLight.position.set(1.5, 2.5, 3.5);
    scene.add(pointLight);

    const cardGroup = new THREE.Group();
    scene.add(cardGroup);

    // 1. Holographic Impact Card Mesh with Multi-Material Enclosure (Unlit Text Face = 100% Crisp Contrast)
    const cardTexture = createCardTexture();
    const cardGeo = new THREE.BoxGeometry(2.048, 1.360, 0.04);

    const sideBorderMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.85,
      roughness: 0.25
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.5,
      roughness: 0.4
    });
    const frontMat = new THREE.MeshBasicMaterial({
      map: cardTexture,
      toneMapped: false
    });

    const cardMaterials = [
      sideBorderMat, // +X
      sideBorderMat, // -X
      sideBorderMat, // +Y
      sideBorderMat, // -Y
      frontMat,      // +Z (front face with crisp, unlit, glare-free text)
      backMat        // -Z (rear face)
    ];
    const cardMesh = new THREE.Mesh(cardGeo, cardMaterials);
    cardMesh.position.set(0, -0.06, 0);
    cardGroup.add(cardMesh);

    // 2. Category-Specific 3D Model with Floating Financial Badge
    const catModel = buildCategory3DObject(impact.category_name, alertHex);
    catModel.position.set(0, 0.88, 0.06);
    catModel.scale.set(0.72, 0.72, 0.72);
    const floatingBadge = buildFloatingBadge(impact.proposed_amount, impact.category_name, alertHex);
    catModel.add(floatingBadge);
    cardGroup.add(catModel);

    // Interactive mouse / touch drag rotation directly over camera
    let isDragging = false;
    let prevMouseX = 0;
    let prevMouseY = 0;

    renderer.domElement.addEventListener('pointerdown', (e) => {
      isDragging = true;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    });

    const onPointerMove = (e) => {
      if (!isDragging) return;
      const deltaX = e.clientX - prevMouseX;
      const deltaY = e.clientY - prevMouseY;
      cardGroup.rotation.y += deltaX * 0.01;
      cardGroup.rotation.x += deltaY * 0.01;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    };

    const onPointerUp = () => { isDragging = false; };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // Animation loop
    function animate() {
      animationId = requestAnimationFrame(animate);
      const time = Date.now() * 0.001;
      if (!isDragging) {
        // Keep financial card facing front for crisp, immediate legibility; damped return if dragged
        cardGroup.rotation.y *= 0.94;
        cardGroup.rotation.x *= 0.94;
        cardGroup.position.y = Math.sin(time * 1.5) * 0.02;
      }
      if (catModel) {
        catModel.rotation.y += 0.01;
      }
      if (catModel.userData) {
        const u = catModel.userData;
        if (u.type === 'food') {
          if (u.halo) u.halo.rotation.z += 0.015;
          if (u.steam) {
            u.steam.rotation.y += 0.01;
            u.steam.position.y = 0.32 + Math.sin(time * 2) * 0.03;
          }
        } else if (u.type === 'shopping') {
          if (u.gems) {
            u.gems.forEach((g, idx) => {
              const angle = time * 1.5 + (idx * Math.PI * 2) / 3;
              g.position.set(Math.cos(angle) * 0.58, 0.1 + Math.sin(time * 2 + idx) * 0.08, Math.sin(angle) * 0.42);
              g.rotation.y += 0.03;
              g.rotation.x += 0.02;
            });
          }
          if (u.sparks) u.sparks.rotation.y += 0.008;
        } else if (u.type === 'travel') {
          if (u.contrail) u.contrail.rotation.z += 0.02;
          if (u.clouds) u.clouds.rotation.y += 0.006;
          if (u.globe) u.globe.rotation.y += 0.015;
          if (u.plane) u.plane.position.y = 0.16 + Math.sin(time * 2.5) * 0.02;
        } else if (u.type === 'entertainment') {
          if (u.f1) u.f1.rotation.z += 0.02;
          if (u.f2) u.f2.rotation.z += 0.02;
          if (u.reel) u.reel.rotation.z += 0.015;
          if (u.clapper) u.clapper.rotation.z = 0.22 + Math.sin(time * 3) * 0.06;
          if (u.neonRing) u.neonRing.rotation.z -= 0.015;
          if (u.sparks) u.sparks.rotation.y += 0.008;
        } else if (u.type === 'healthcare') {
          if (u.dna1) u.dna1.rotation.z += 0.015;
          if (u.dna2) u.dna2.rotation.z -= 0.015;
          if (u.heart) {
            const hb = 1.0 + Math.pow(Math.sin(time * 3), 4) * 0.3;
            u.heart.scale.set(hb, hb, hb);
          }
          if (u.vitals) u.vitals.rotation.y += 0.008;
        } else if (u.type === 'education') {
          if (u.halo) u.halo.rotation.z += 0.012;
          if (u.capTop) u.capTop.rotation.y = Math.PI / 4 + Math.sin(time * 1.5) * 0.05;
          if (u.stars) u.stars.rotation.y += 0.008;
        } else if (u.type === 'utilities') {
          if (u.meterDisc) u.meterDisc.rotation.z += 0.035;
          if (u.lightning) {
            const lp = 0.9 + Math.sin(time * 6) * 0.08;
            u.lightning.scale.set(lp, lp, lp);
          }
          if (u.r1) u.r1.rotation.z += 0.025;
          if (u.r2) u.r2.rotation.x -= 0.025;
          if (u.plasma) u.plasma.rotation.y += 0.01;
        } else if (u.type === 'groceries') {
          if (u.ecoHalo) u.ecoHalo.rotation.z += 0.012;
          if (u.leaves) u.leaves.rotation.y += 0.008;
          if (u.basket) u.basket.position.y = Math.sin(time * 1.8) * 0.015;
        } else {
          if (u.coin) u.coin.rotation.y += 0.018;
          if (u.halo) u.halo.rotation.z -= 0.01;
          if (u.sparks) u.sparks.rotation.y += 0.008;
        }
      }
      renderer.render(scene, camera);
    }
    animate();
  }

  // Genuine WebXR AR Session Implementation
  async function startWebXRSession() {
    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'local-floor'],
        domOverlay: { root: overlay }
      });
      currentXRSession = session;
      overlay.style.display = 'block';

      const xrRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      xrRenderer.xr.enabled = true;
      await xrRenderer.xr.setSession(session);

      const xrScene = new THREE.Scene();
      const xrCamera = new THREE.PerspectiveCamera();
      xrScene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1.2));

      // Real-world Hit-Test Reticle Indicator
      const reticleGeo = new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2);
      const reticleMat = new THREE.MeshBasicMaterial({ color: alertHex });
      const reticle = new THREE.Mesh(reticleGeo, reticleMat);
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      xrScene.add(reticle);

      const viewerSpace = await session.requestReferenceSpace('viewer');
      const hitTestSource = await session.requestHitTestSource({ space: viewerSpace });
      const refSpace = await session.requestReferenceSpace('local');

      // Place 3D object on surface tap
      session.addEventListener('select', () => {
        if (reticle.visible) {
          promptText.textContent = 'Surface locked! Placed 3D Category Budget Object on real surface.';
          const placedGroup = new THREE.Group();

          // Add category 3D model
          const placedCatModel = buildCategory3DObject(impact.category_name, alertHex);
          placedCatModel.scale.set(0.4, 0.4, 0.4);
          placedCatModel.position.set(0, 0.22, 0);
          placedGroup.add(placedCatModel);

          const cardTexture = createCardTexture();
          const cardGeo = new THREE.BoxGeometry(0.35, 0.24, 0.01);
          const cardMat = new THREE.MeshStandardMaterial({ map: cardTexture });
          const placedCard = new THREE.Mesh(cardGeo, cardMat);
          placedCard.position.set(0, 0.05, 0);
          placedGroup.add(placedCard);

          reticle.matrix.decompose(placedGroup.position, placedGroup.quaternion, placedGroup.scale);
          placedGroup.position.y += 0.08;
          placedGroup.rotation.x = -Math.PI / 6;
          xrScene.add(placedGroup);
        }
      });

      xrRenderer.setAnimationLoop((timestamp, frame) => {
        if (!frame) return;
        const hitTestResults = frame.getHitTestResults(hitTestSource);
        if (hitTestResults.length > 0) {
          const hit = hitTestResults[0];
          const pose = hit.getPose(refSpace);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          promptText.textContent = 'Real surface detected! Tap screen to place 3D budget impact card.';
        } else {
          reticle.visible = false;
        }
        xrRenderer.render(xrScene, xrCamera);
      });

      session.addEventListener('end', () => {
        overlay.style.display = 'none';
        currentXRSession = null;
        setup3DPreview();
      });

    } catch (err) {
      alert(`WebXR AR session could not be started: ${err.message}`);
      overlay.style.display = 'none';
    }
  }

  // Explicit confirmation handler to record purchase
  if (confirmARBtn) {
    let isConfirming = false;
    confirmARBtn.addEventListener('click', async () => {
      if (isConfirming) return;
      isConfirming = true;
      confirmARBtn.disabled = true;
      confirmARBtn.textContent = 'Recording Transaction to MySQL...';

      try {
        const payload = {
          amount: impact.proposed_amount,
          merchant_name: impact.merchant_name || 'Store Item',
          category_id: impact.category_id || null,
          transaction_type: impact.transaction_type || 'RECEIPT_OCR',
          notes: impact.notes || `AR Visualized Purchase: ₹${Number(impact.proposed_amount).toFixed(2)}`,
          idempotency_key: `ar_tx_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
        };

        const res = await api.createTransaction(payload);
        state.budgetOverview = res.budget_overview;
        state.lastImpactResult = null;
        showToast('Purchase confirmed and saved to your transaction history!', 'success');

        if (animationId) cancelAnimationFrame(animationId);
        if (currentXRSession) currentXRSession.end();
        if (videoStream) {
          videoStream.getTracks().forEach(t => t.stop());
          videoStream = null;
        }
        navigateTo('history');
      } catch (err) {
        showToast(err.message || 'Failed to record transaction', 'error');
        confirmARBtn.disabled = false;
        confirmARBtn.textContent = 'Confirm & Save Purchase';
        isConfirming = false;
      }
    });
  }

  startXRBtn.addEventListener('click', startWebXRSession);
  exitARBtn.addEventListener('click', () => {
    if (currentXRSession) {
      currentXRSession.end();
    }
  });

  const goBackHandler = () => {
    if (animationId) cancelAnimationFrame(animationId);
    if (currentXRSession) currentXRSession.end();
    if (previewResizeObserver) {
      previewResizeObserver.disconnect();
      previewResizeObserver = null;
    }
    if (videoStream) {
      videoStream.getTracks().forEach(t => t.stop());
      videoStream = null;
    }
    navigateTo('purchaseImpact');
  };

  container.querySelector('#btn-back-impact').addEventListener('click', goBackHandler);
  if (backScannerBtn) {
    backScannerBtn.addEventListener('click', goBackHandler);
  }

  // Init
  startBackgroundCamera();
  checkWebXR();
  setup3DPreview();

  container.cleanup = () => {
    if (animationId) cancelAnimationFrame(animationId);
    if (currentXRSession) currentXRSession.end();
    if (previewResizeObserver) {
      previewResizeObserver.disconnect();
      previewResizeObserver = null;
    }
    if (videoStream) {
      videoStream.getTracks().forEach(t => t.stop());
      videoStream = null;
    }
  };

  return container;
}
