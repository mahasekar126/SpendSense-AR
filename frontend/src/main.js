import './style.css';
import * as THREE from 'three';
import jsQR from 'jsqr';
import Tesseract from 'tesseract.js';

const app = document.querySelector('#app');

app.innerHTML = `
  <div class="container">
    <header>
      <h1>SpendSense AR</h1>
      <p>Augmented Reality Financial Intelligence & Budget Verification</p>
    </header>

    <div class="technical-notice">
      <strong>Architecture Note:</strong> SpendSense AR separates 3D rendering (Three.js WebGL) from camera tracking and world anchors (ARCore / WebXR Device API). Simulated fixed 2D planes are strictly rejected in favor of genuine device-based tracking.
    </div>

    <section class="card">
      <h2>Module Initialization Diagnostics</h2>
      <div class="status-grid">
        <div class="status-item">
          <span class="status-label">Three.js 3D Engine</span>
          <span class="status-value" id="three-status">
            <span class="badge badge-warning">Initializing...</span>
          </span>
        </div>
        <div class="status-item">
          <span class="status-label">jsQR Computer Vision</span>
          <span class="status-value" id="jsqr-status">
            <span class="badge badge-warning">Checking...</span>
          </span>
        </div>
        <div class="status-item">
          <span class="status-label">Tesseract.js OCR</span>
          <span class="status-value" id="ocr-status">
            <span class="badge badge-warning">Checking...</span>
          </span>
        </div>
        <div class="status-item">
          <span class="status-label">Flask Backend API</span>
          <span class="status-value" id="backend-status">
            <span class="badge badge-warning">Probing...</span>
          </span>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Three.js Viewport Test (WebGL 3D Core)</h2>
      <div id="canvas-container"></div>
    </section>

    <section class="card">
      <h2>Backend Integration & Database Health Probe</h2>
      <p style="color: var(--text-muted); font-size: 0.9rem;">
        Tests communication with the Flask REST API at <code>http://127.0.0.1:5000/api/health</code>.
      </p>
      <div class="button-group">
        <button id="check-health-btn">Probe Backend Health</button>
      </div>
      <pre id="health-output">Press "Probe Backend Health" or wait for automatic check...</pre>
    </section>
  </div>
`;

// 1. Verify jsQR module
const jsqrStatusEl = document.querySelector('#jsqr-status');
if (typeof jsQR === 'function') {
  jsqrStatusEl.innerHTML = `<span class="badge badge-success">Loaded (v1.4.0)</span>`;
} else {
  jsqrStatusEl.innerHTML = `<span class="badge badge-error">Failed</span>`;
}

// 2. Verify Tesseract.js module
const ocrStatusEl = document.querySelector('#ocr-status');
if (Tesseract && typeof Tesseract.createWorker === 'function') {
  ocrStatusEl.innerHTML = `<span class="badge badge-success">Loaded (v7.0.0)</span>`;
} else {
  ocrStatusEl.innerHTML = `<span class="badge badge-error">Failed</span>`;
}

// 3. Initialize Three.js 3D Test Scene
const threeStatusEl = document.querySelector('#three-status');
const canvasContainer = document.querySelector('#canvas-container');

try {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    60,
    canvasContainer.clientWidth / canvasContainer.clientHeight,
    0.1,
    1000
  );

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(canvasContainer.clientWidth, canvasContainer.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  canvasContainer.appendChild(renderer.domElement);

  // Geometric 3D representation: Spending Sphere & Dynamic Budget Ring
  const ringGeometry = new THREE.TorusGeometry(1.4, 0.08, 16, 100);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
  const ringMesh = new THREE.Mesh(ringGeometry, ringMaterial);
  scene.add(ringMesh);

  const coreGeometry = new THREE.IcosahedronGeometry(0.8, 1);
  const coreMaterial = new THREE.MeshBasicMaterial({ color: 0x10b981, wireframe: true });
  const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
  scene.add(coreMesh);

  camera.position.z = 3.5;

  let animationFrameId;
  function animate() {
    animationFrameId = requestAnimationFrame(animate);
    ringMesh.rotation.x += 0.01;
    ringMesh.rotation.y += 0.015;
    coreMesh.rotation.x -= 0.008;
    coreMesh.rotation.y -= 0.01;
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    if (!canvasContainer) return;
    camera.aspect = canvasContainer.clientWidth / canvasContainer.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(canvasContainer.clientWidth, canvasContainer.clientHeight);
  });

  threeStatusEl.innerHTML = `<span class="badge badge-success">Ready (r${THREE.REVISION})</span>`;
} catch (error) {
  console.error('Three.js initialization error:', error);
  threeStatusEl.innerHTML = `<span class="badge badge-error">WebGL Error</span>`;
}

// 4. Backend Health Probe
const backendStatusEl = document.querySelector('#backend-status');
const healthOutputEl = document.querySelector('#health-output');
const checkHealthBtn = document.querySelector('#check-health-btn');

const BACKEND_URL = 'http://127.0.0.1:5000/api/health';

async function probeBackend() {
  backendStatusEl.innerHTML = `<span class="badge badge-warning">Probing...</span>`;
  healthOutputEl.textContent = `Connecting to ${BACKEND_URL}...`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(BACKEND_URL, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      backendStatusEl.innerHTML = `<span class="badge badge-success">Connected (200 OK)</span>`;
      healthOutputEl.textContent = JSON.stringify(data, null, 2);
    } else {
      backendStatusEl.innerHTML = `<span class="badge badge-warning">HTTP ${response.status}</span>`;
      healthOutputEl.textContent = `Backend returned HTTP ${response.status}`;
    }
  } catch (error) {
    backendStatusEl.innerHTML = `<span class="badge badge-error">Offline</span>`;
    healthOutputEl.textContent = `Backend connection failed: ${error.message}\nMake sure Flask backend is running on http://127.0.0.1:5000`;
  }
}

checkHealthBtn.addEventListener('click', probeBackend);
// Automatic check on load
probeBackend();
