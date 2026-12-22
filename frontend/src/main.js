import './style.css';
import { api } from './api.js';
import { state, subscribe, navigateTo, setUser, showToast } from './state.js';

// Import Screens
import { renderWelcomeScreen } from './screens/welcome.js';
import { renderAuthScreen } from './screens/auth.js';
import { renderHomeScreen } from './screens/home.js';
import { renderBudgetScreen } from './screens/budget.js';
import { renderQRScannerScreen } from './screens/qrScanner.js';
import { renderQRHistoryScreen } from './screens/qrHistory.js';
import { renderOCRScannerScreen } from './screens/ocrScanner.js';
import { renderPurchaseImpactScreen } from './screens/purchaseImpact.js';
import { renderARViewScreen } from './screens/arView.js';
import { renderHistoryScreen } from './screens/history.js';
import { renderAnalyticsScreen } from './screens/analytics.js';
import { renderAlertsScreen } from './screens/alerts.js';
import { renderProfileScreen } from './screens/profile.js';

const appRoot = document.querySelector('#app');
let currentScreenElement = null;

// Screen Registry
const screens = {
  welcome: renderWelcomeScreen,
  auth: renderAuthScreen,
  home: renderHomeScreen,
  budget: renderBudgetScreen,
  qrScanner: renderQRScannerScreen,
  qrHistory: renderQRHistoryScreen,
  ocrScanner: renderPurchaseImpactScreen,
  purchaseImpact: renderPurchaseImpactScreen,
  arView: renderARViewScreen,
  history: renderHistoryScreen,
  analytics: renderAnalyticsScreen,
  alerts: renderAlertsScreen,
  profile: renderProfileScreen
};

// Top Navigation Component
function renderNavbar() {
  let nav = document.querySelector('.navbar');
  if (!state.user) {
    if (nav) nav.remove();
    return;
  }

  const alertCount = state.budgetOverview?.alerts?.length || 0;

  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'navbar';
    appRoot.before(nav);
  }

  nav.innerHTML = `
    <div class="nav-brand" id="nav-brand-home">
      <span>SpendSense</span>
      <span class="brand-badge">AR</span>
    </div>
    <div class="nav-links">
      <button class="nav-link ${state.currentScreen === 'home' ? 'active' : ''}" data-screen="home">Home</button>
      <button class="nav-link ${state.currentScreen === 'qrScanner' || state.currentScreen === 'qrHistory' ? 'active' : ''}" data-screen="qrScanner">Module 1: QR Risk</button>
      <button class="nav-link ${state.currentScreen === 'purchaseImpact' || state.currentScreen === 'arView' || state.currentScreen === 'ocrScanner' ? 'active' : ''}" data-screen="purchaseImpact">Module 2: Price & Impact</button>
      <button class="nav-link ${state.currentScreen === 'history' ? 'active' : ''}" data-screen="history">History</button>
      <button class="nav-link ${state.currentScreen === 'analytics' ? 'active' : ''}" data-screen="analytics">Analytics</button>
      <button class="nav-link ${state.currentScreen === 'alerts' ? 'active' : ''}" data-screen="alerts">
        Alerts ${alertCount > 0 ? `<span class="badge badge-error font-xs">${alertCount}</span>` : ''}
      </button>
      <button class="nav-link ${state.currentScreen === 'profile' ? 'active' : ''}" data-screen="profile">Profile</button>
    </div>
  `;

  nav.querySelector('#nav-brand-home').addEventListener('click', () => navigateTo('home'));
  nav.querySelectorAll('.nav-link').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const target = e.currentTarget.getAttribute('data-screen');
      if (target) navigateTo(target);
    });
  });
}

// Router & Screen Switcher
function renderCurrentScreen() {
  const screenName = state.currentScreen || (state.user ? 'home' : 'welcome');

  // Clean up previous screen if it has resources (e.g. camera streams)
  if (currentScreenElement && typeof currentScreenElement.cleanup === 'function') {
    try {
      currentScreenElement.cleanup();
    } catch (e) {
      console.warn('Screen cleanup error:', e);
    }
  }

  appRoot.innerHTML = '';
  renderNavbar();

  const renderer = screens[screenName] || screens.welcome;
  currentScreenElement = renderer();
  appRoot.appendChild(currentScreenElement);
  window.scrollTo(0, 0);
}

// Reactive subscriptions
subscribe((event) => {
  if (event === 'navigate' || event === 'user_change' || event === 'budget_change') {
    renderCurrentScreen();
  }
});

// Handle expired sessions
window.addEventListener('auth:expired', () => {
  setUser(null);
  showToast('Session expired. Please sign in again.', 'warning');
  navigateTo('auth', true);
});

// App Initialization
async function initializeApp() {
  const token = api.getToken();
  if (token) {
    try {
      const userRes = await api.getCurrentUser();
      setUser(userRes.user);

      // Preload budget data
      try {
        const budgetRes = await api.getCurrentBudget();
        state.budgetOverview = budgetRes.data;
      } catch (bErr) {
        console.warn('Initial budget load error:', bErr);
      }

      navigateTo('home', true);
    } catch (err) {
      api.clearToken();
      setUser(null);
      navigateTo('welcome', true);
    }
  } else {
    navigateTo('welcome', true);
  }
}

initializeApp();
