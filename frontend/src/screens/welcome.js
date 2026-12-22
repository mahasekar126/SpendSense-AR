import { navigateTo, state } from '../state.js';

export function renderWelcomeScreen() {
  const container = document.createElement('div');
  container.className = 'screen welcome-screen';

  container.innerHTML = `
    <div class="welcome-hero">
      <div class="hero-badge">AI-Assisted Personal Finance & Spatial WebAR</div>
      <h1 class="hero-title">SpendSense <span class="gradient-text">AR</span></h1>
      <p class="hero-subtitle">
        Make conscious, informed shopping decisions in real-time. Scan real QR codes, capture price tags with OCR, and project genuine 3D budget impact directly into your physical space.
      </p>

      <div class="hero-actions">
        <button id="btn-welcome-register" class="btn btn-primary btn-lg">
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
          Get Started
        </button>
        <button id="btn-welcome-login" class="btn btn-outline btn-lg">
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
          </svg>
          Sign In
        </button>
      </div>
    </div>

    <div class="features-grid">
      <div class="feature-card">
        <div class="feature-icon feature-icon-purple">
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        </div>
        <h3>Live Budget Engine</h3>
        <p>Authoritative server-side spending limits with category allocation, threshold alerting, and duplicate transaction prevention.</p>
      </div>

      <div class="feature-card">
        <div class="feature-icon feature-icon-blue">
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
          </svg>
        </div>
        <h3>Security-Vetted QR Scanner</h3>
        <p>Live camera QR decoding using jsQR with explainable heuristic risk scoring, protocol checks, and UPI parsing.</p>
      </div>

      <div class="feature-card">
        <div class="feature-icon feature-icon-amber">
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </div>
        <h3>Price-Tag OCR Intelligence</h3>
        <p>In-browser optical character recognition powered by Tesseract.js. Extracts prices, separates MRP vs offer price, and allows manual corrections.</p>
      </div>

      <div class="feature-card">
        <div class="feature-icon feature-icon-emerald">
          <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-2 1m2-1l-2-1m2 1v2.5M14 4l-2-1-2 1M4 7l2-1M4 7l2 1M4 7v2.5M12 21l-2-1m2 1l2-1m-2 1v-2.5M6 18l-2-1v-2.5M18 18l2-1v-2.5" />
          </svg>
        </div>
        <h3>Genuine WebXR AR</h3>
        <p>Real-world surface detection and spatial anchors with WebXR hit-testing. Visualizes purchase impact cards anchored directly in your shopping environment.</p>
      </div>
    </div>
  `;

  container.querySelector('#btn-welcome-register').addEventListener('click', () => {
    state.authMode = 'register';
    navigateTo('auth');
  });

  container.querySelector('#btn-welcome-login').addEventListener('click', () => {
    state.authMode = 'login';
    navigateTo('auth');
  });

  return container;
}

