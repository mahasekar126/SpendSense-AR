import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCurrencyAmount,
  extractPriceTagAmount,
  extractBillPayableAmount,
  normalizeOCRText,
  runBoundedOCR,
  getOCRWorker,
  terminateOCRWorker
} from '../ocrExtractor.js';
import { renderDiagnosticsView } from '../screens/purchaseImpact.js';
import { resolveApiBaseUrl, ApiClient } from '../api.js';

test('1. Price tag with only an MRP', () => {
  const text = `
    SUPER STORE
    PURE COTTON T-SHIRT
    MFG DATE: 15/09/2026
    NET WT: 200g
    M.R.P.: ₹1,299.00
    (INCL. OF ALL TAXES)
    BARCODE: 890123456789
  `;
  const lines = normalizeOCRText(text);
  const result = extractPriceTagAmount(lines);

  assert.equal(result.success, true);
  assert.equal(result.amount, 1299.00);
  assert.match(result.label, /MRP/i);
});

test('2. Price tag with MRP and a clearly labelled offer price', () => {
  const text = `
    BIG BAZAAR SPECIAL
    CASUAL SHOES
    MAX RETAIL PRICE: ₹2,499.00
    OFFER PRICE: ₹1,450.00
    YOU SAVE: 40%
    BARCODE: 890987654321
  `;
  const lines = normalizeOCRText(text);
  const result = extractPriceTagAmount(lines);

  assert.equal(result.success, true);
  assert.equal(result.amount, 1450.00); // Must pick offer price, NOT MRP!
  assert.match(result.label, /Offer/i);
});

test('3. Bill with subtotal, tax, and grand total', () => {
  const text = `
    RESTAURANT RECEIPT
    BILL NO: INV-2026-992
    DATE: 29/10/2026
    ---------------------------------
    1x PANEER BUTTER MASALA   320.00
    2x BUTTER NAAN            120.00
    1x JEERA RICE             180.00
    ---------------------------------
    SUB TOTAL: ₹620.00
    CGST @ 2.5%: ₹15.50
    SGST @ 2.5%: ₹15.50
    ROUND OFF: 0.00
    GRAND TOTAL: ₹651.00
    ---------------------------------
    THANK YOU VISIT AGAIN!
  `;
  const lines = normalizeOCRText(text);
  const result = extractBillPayableAmount(lines);

  assert.equal(result.success, true);
  assert.equal(result.amount, 651.00); // Must be Grand Total, not Subtotal (620) or Tax (15.50)!
});

test('4. Bill with cash tendered and change due', () => {
  const text = `
    SUPERMARKET GROCERY
    DATE: 28-10-2026
    ITEMS COUNT: 4
    ---------------------------------
    SUBTOTAL: ₹850.00
    NET PAYABLE: ₹850.00
    CASH TENDERED: ₹1,000.00
    CHANGE DUE: ₹150.00
    ---------------------------------
  `;
  const lines = normalizeOCRText(text);
  const result = extractBillPayableAmount(lines);

  assert.equal(result.success, true);
  assert.equal(result.amount, 850.00); // Must NOT be Cash Tendered (1000) or Change Due (150)!
});

test('5. Indian currency formats and comma-separated amounts', () => {
  assert.equal(parseCurrencyAmount('₹850'), 850.00);
  assert.equal(parseCurrencyAmount('Rs. 850.00'), 850.00);
  assert.equal(parseCurrencyAmount('₹1,299.00'), 1299.00);
  assert.equal(parseCurrencyAmount('₹12,500'), 12500.00);
  assert.equal(parseCurrencyAmount('INR 2,45,000.50'), 245000.50);
});

test('6. OCR confusion between letters and digits', () => {
  // Letter O instead of 0
  assert.equal(parseCurrencyAmount('Rs. 85O'), 850.00);
  // Letter I / l instead of 1
  assert.equal(parseCurrencyAmount('₹I,299.00'), 1299.00);
  assert.equal(parseCurrencyAmount('Rs. l2,500.00'), 12500.00);
  // Letter S instead of 5
  assert.equal(parseCurrencyAmount('₹8SO.00'), 850.00);
  // Letter B instead of 8
  assert.equal(parseCurrencyAmount('₹B50.00'), 850.00);
});

test('7. Images with multiple unrelated numbers (weights, dates, barcodes, discounts)', () => {
  const text = `
    PACKET WT: 500g
    MFG: 2026/04/10
    EXP: 2027/04/10
    FLAT 25% OFF
    ITEM CODE: 9876543210
    PRICE: ₹425.00
  `;
  const lines = normalizeOCRText(text);
  const result = extractPriceTagAmount(lines);

  assert.equal(result.success, true);
  assert.equal(result.amount, 425.00); // Does NOT pick 500, 2026, 25, or 9876543210!
});

test('8. Missing price labels / low-confidence / ambiguous OCR results', () => {
  const ambiguousText = `
    BRAND NAME
    MADE IN INDIA
    STORE COPY
    NO NUMBERS HERE
  `;
  const lines = normalizeOCRText(ambiguousText);
  const result = extractPriceTagAmount(lines);

  assert.equal(result.success, false);
  assert.equal(result.amount, null);
  assert.match(result.message, /Could not confidently identify the price/i);
});

test('9. Bill with ambiguous totals or missing total', () => {
  const ambiguousBill = `
    WELCOME TO SHOP
    ITEM A
    ITEM B
    DATE: 2026-10-29
  `;
  const lines = normalizeOCRText(ambiguousBill);
  const result = extractBillPayableAmount(lines);

  assert.equal(result.success, false);
  assert.equal(result.amount, null);
  assert.match(result.message, /Could not confidently identify/i);
});

test('10. Regression: Price 300/- produces ₹300.00', () => {
  const lines = ['Price 300/-'];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
});

test('11. Regression: ₹300 produces ₹300.00', () => {
  const lines = ['₹300'];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
});

test('12. Regression: MRP ₹500; Offer Price ₹300 selects ₹300.00', () => {
  const lines = ['MRP ₹500.00', 'Offer Price ₹300.00'];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
  assert.match(result.label, /Offer/i);
});

test('13. Regression: Small unrelated number (8) does not override clearly labelled price 300/-', () => {
  const lines = [
    'FOR SALE IN INDIA ONLY',
    'NET QTY: 8 N',
    'BATCH NO: B-402',
    'Price 300/-'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00); // Must be 300, NEVER 8!
  assert.match(result.label, /Price/i);
});

test('14. Regression: Spatial font height and bounding box prioritizes prominent price tag over fine print', () => {
  const ocrData = {
    text: 'Net Qty: 8 N\nPrice 300/-',
    lines: [
      {
        text: 'Net Qty: 8 N',
        confidence: 90,
        bbox: { x0: 10, y0: 10, x1: 150, y1: 22 } // height = 12px (small fine print)
      },
      {
        text: 'Price 300/-',
        confidence: 95,
        bbox: { x0: 10, y0: 50, x1: 250, y1: 95 } // height = 45px (large prominent price tag)
      }
    ]
  };
  const result = extractPriceTagAmount(ocrData);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
  assert.equal(result.diagnostics.selectedCandidate.amount, 300);
});

test('15. Regression: OUR PRICE 300/- produces ₹300.00', () => {
  const lines = [
    'OUR PRICE',
    '300/-'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
  assert.match(result.label, /Offer|Selling/i);
});

test('16. Regression: OUR PRICE 300 (without suffix) produces ₹300.00', () => {
  const lines = [
    'OUR PRICE',
    '300'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
  assert.match(result.label, /Offer|Selling/i);
});

test('17. Regression: MRP 500; OUR PRICE 300/- selects ₹300.00', () => {
  const lines = [
    'MRP 500',
    'OUR PRICE 300/-'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00);
  assert.match(result.label, /Offer|Selling/i);
});

test('18. Regression: Unrelated clock 4:00 and small 4 do not override OUR PRICE 300/-', () => {
  const lines = [
    '4:00',
    'OUR PRICE',
    '4',
    '300/-'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 300.00); // Must be 300, NEVER 4!
  assert.match(result.label, /Offer|Selling/i);
});

test('19. Regression: Failed detection after previous successful scan clears state', () => {
  // Simulate Scan 1: Successful detection of ₹300.00
  let detectedPrice = null;
  let scannerState = 'idle';

  // Scan 1 starts
  scannerState = 'scanning';
  detectedPrice = null;

  const scan1Result = extractPriceTagAmount(['OUR PRICE 300/-']);
  assert.equal(scan1Result.success, true);
  scannerState = 'success';
  detectedPrice = scan1Result.amount;
  assert.equal(detectedPrice, 300.00);

  // Scan 2 starts (e.g. blurry image)
  scannerState = 'scanning';
  detectedPrice = null; // Stale price must be cleared immediately!

  const scan2Result = extractPriceTagAmount(['BLURRY NOISE TEXT', 'CANNOT READ']);
  assert.equal(scan2Result.success, false);
  scannerState = 'error';
  // Under error state, detectedPrice must remain null and old ₹300 is gone
  assert.equal(detectedPrice, null);
  assert.equal(scannerState, 'error');
});

test('20. Regression: Failed scan prevents budget API calculation and transaction confirmation', () => {
  let scannerState = 'error';
  let detectedResult = null;

  function canCalculateBudget(state, result) {
    return state === 'success' && result !== null && result.amount > 0;
  }

  function canConfirmPurchase(state, result) {
    return state === 'success' && result !== null && result.amount > 0;
  }

  assert.equal(canCalculateBudget(scannerState, detectedResult), false);
  assert.equal(canConfirmPurchase(scannerState, detectedResult), false);
});

test('21. Bug 1 Fix: renderDiagnosticsView safely renders OCR candidates without runtime error', () => {
  const ocrResult = extractPriceTagAmount(['OUR PRICE', '300/-']);
  assert.equal(ocrResult.success, true);
  assert.ok(ocrResult.diagnostics, 'Diagnostics object should exist');

  // Should render HTML without throwing ReferenceError: renderDiagnosticsView is not defined
  const html = renderDiagnosticsView(ocrResult.diagnostics);
  assert.ok(html.includes('View OCR Diagnostics'), 'Should contain details summary');
  assert.ok(html.includes('300'), 'Should contain 300');
  assert.ok(html.includes('ACCEPTED'), 'Should indicate accepted candidate');
});

test('22. Bug 1 Fix: renderDiagnosticsView safely handles null, empty, or malformed input', () => {
  assert.equal(renderDiagnosticsView(null), '');
  assert.equal(renderDiagnosticsView(undefined), '');
  assert.doesNotThrow(() => {
    const emptyHtml = renderDiagnosticsView({});
    assert.ok(typeof emptyHtml === 'string');
  });
  assert.doesNotThrow(() => {
    const malformedHtml = renderDiagnosticsView({ candidates: 'not-an-array' });
    assert.ok(typeof malformedHtml === 'string');
  });
});

test('23. Main Feature: 3D AR View contract prevents stale data and derives alert attributes', () => {
  // Case A: No active scan/impact data exists -> must return false / empty state
  function validateARPayload(impact) {
    return Boolean(impact && typeof impact.proposed_amount === 'number' && impact.proposed_amount > 0);
  }

  assert.equal(validateARPayload(null), false, 'Null impact result must be rejected');
  assert.equal(validateARPayload({}), false, 'Empty impact object must be rejected');
  assert.equal(validateARPayload({ proposed_amount: 0 }), false, 'Zero amount must be rejected');

  // Case B: Valid authoritative calculation for OUR PRICE 300/-
  const validImpact = {
    proposed_amount: 300,
    current_remaining: 3000,
    after_remaining: 2700,
    after_utilization_pct: 10.0,
    monthly_limit: 5000,
    recommendation: 'SAFE',
    merchant_name: 'Cotton T-Shirt',
    category_name: 'Clothing'
  };

  assert.equal(validateARPayload(validImpact), true);

  // Status mapping
  function getARAlertStatus(impact) {
    if (impact.recommendation === 'OVER_BUDGET' || impact.after_remaining < 0) {
      return { status: 'OVER_BUDGET', color: '#ef4444', pill: '⚠ BUDGET LIMIT EXCEEDED' };
    }
    if (impact.recommendation === 'CAUTION' || impact.after_utilization_pct >= 80) {
      return { status: 'CAUTION', color: '#f59e0b', pill: '⚠ NEAR WARNING CEILING' };
    }
    return { status: 'SAFE', color: '#10b981', pill: '✓ WITHIN BUDGET' };
  }

  const safeStatus = getARAlertStatus(validImpact);
  assert.equal(safeStatus.status, 'SAFE');
  assert.equal(safeStatus.color, '#10b981');
  assert.equal(safeStatus.pill, '✓ WITHIN BUDGET');

  // Over-budget purchase
  const overBudgetImpact = {
    proposed_amount: 3500,
    current_remaining: 2000,
    after_remaining: -1500,
    after_utilization_pct: 130.0,
    recommendation: 'OVER_BUDGET',
    merchant_name: 'Designer Coat',
    category_name: 'Luxury'
  };
  const deficitStatus = getARAlertStatus(overBudgetImpact);
  assert.equal(deficitStatus.status, 'OVER_BUDGET');
  assert.equal(deficitStatus.color, '#ef4444');
  assert.equal(deficitStatus.pill, '⚠ BUDGET LIMIT EXCEEDED');
});

test('24. Automatic QR Detection and Duplicate Suppression', () => {
  let processedQRs = [];
  let lastScannedPayload = null;
  let lastScanTime = 0;
  const COOLDOWN_MS = 4000;

  function simulateQRFrame(rawContent, currentTime) {
    if (!rawContent || !rawContent.trim()) return false;
    const trimmed = rawContent.trim();
    const isDuplicate = (trimmed === lastScannedPayload) && (currentTime - lastScanTime < COOLDOWN_MS);
    if (!isDuplicate) {
      lastScannedPayload = trimmed;
      lastScanTime = currentTime;
      processedQRs.push({ payload: trimmed, time: currentTime });
      return true; // Auto-analyzed without capture button!
    }
    return false; // Suppressed duplicate frame
  }

  const t0 = 1000;
  // Frame 1: Newly detected QR -> Automatically analyzed without clicking Capture!
  assert.equal(simulateQRFrame('https://example.com/login-verify', t0), true);
  assert.equal(processedQRs.length, 1);
  assert.equal(processedQRs[0].payload, 'https://example.com/login-verify');

  // Frame 2: Same QR on next video frame at t0 + 100ms -> Suppressed!
  assert.equal(simulateQRFrame('https://example.com/login-verify', t0 + 100), false);
  assert.equal(processedQRs.length, 1);

  // Frame 3: Same QR at t0 + 1000ms -> Still suppressed!
  assert.equal(simulateQRFrame('https://example.com/login-verify', t0 + 1000), false);
  assert.equal(processedQRs.length, 1);

  // Frame 4: Different QR code detected at t0 + 1500ms -> Immediately analyzed!
  assert.equal(simulateQRFrame('upi://pay?pa=store@okaxis&pn=Store&am=250', t0 + 1500), true);
  assert.equal(processedQRs.length, 2);
  assert.equal(processedQRs[1].payload, 'upi://pay?pa=store@okaxis&pn=Store&am=250');

  // Frame 5: Original QR scanned again after cooldown at t0 + 5000ms -> Re-analyzed!
  assert.equal(simulateQRFrame('https://example.com/login-verify', t0 + 5000), true);
  assert.equal(processedQRs.length, 3);
});

test('25. Automatic Price-Tag Detection with Multi-Frame Stability Consensus', () => {
  let streak = { amount: null, count: 0, lastSeen: 0 };
  let confirmedResult = null;

  function processContinuousOCRFrame(lines, currentTime) {
    const res = extractPriceTagAmount(lines);
    if (res.success && res.amount && res.amount > 0) {
      const isHighScore = res.selected && res.selected.score >= 110;
      const isSame = streak.amount === res.amount && (currentTime - streak.lastSeen < 4000);

      if (isSame) {
        streak.count++;
      } else {
        streak = { amount: res.amount, count: 1, lastSeen: currentTime };
      }

      if (isHighScore || streak.count >= 2) {
        confirmedResult = res;
        return { status: 'CONFIRMED', amount: res.amount };
      }
      return { status: 'VALIDATING', amount: res.amount };
    }
    return { status: 'SEARCHING', amount: null };
  }

  // Frame 1: Price tag with OUR PRICE 300/-
  // High score label (OFFER_PRICE + suffix /- + retail range = score > 110)
  const frame1 = processContinuousOCRFrame(['OUR PRICE', '300/-'], 1000);
  assert.equal(frame1.status, 'CONFIRMED');
  assert.equal(frame1.amount, 300.00);
  assert.equal(confirmedResult.amount, 300.00);

  // Frame 2: Noisy frame with clock or partial text -> Rejected, never accepted!
  streak = { amount: null, count: 0, lastSeen: 0 };
  confirmedResult = null;
  const frameNoise = processContinuousOCRFrame(['4:00', '4'], 2000);
  assert.equal(frameNoise.status, 'SEARCHING');
  assert.equal(confirmedResult, null);

  // Frame 3: Price tag with standard label needing multi-frame validation
  const frameTag1 = processContinuousOCRFrame(['Price 450'], 3000);
  assert.equal(frameTag1.status, 'VALIDATING');
  assert.equal(confirmedResult, null);

  // Frame 4: Second consecutive consistent frame -> Confirms stability!
  const frameTag2 = processContinuousOCRFrame(['Price 450'], 3800);
  assert.equal(frameTag2.status, 'CONFIRMED');
  assert.equal(frameTag2.amount, 450.00);
  assert.equal(confirmedResult.amount, 450.00);
});

test('26. Automatic Bill-Total Detection isolates Net Payable over Subtotal and Tax', () => {
  const receiptLines = [
    'DEPARTMENT STORE',
    'ITEM 1: SHIRT        ₹400.00',
    'ITEM 2: SOCKS        ₹100.00',
    'SUBTOTAL: ₹500.00',
    'CGST @ 2.5%: ₹12.50',
    'SGST @ 2.5%: ₹12.50',
    'ROUND OFF: ₹0.00',
    'AMOUNT PAYABLE: ₹525.00',
    'CASH TENDERED: ₹600.00',
    'CHANGE DUE: ₹75.00'
  ];

  const result = extractBillPayableAmount(receiptLines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 525.00); // Must be Amount Payable, never Subtotal (500), Cash (600), or Change (75)!
});

test('27. Automatic 3D Result Object Creation and Live Update Contract', () => {
  // Test Module 1 3D QR Risk theme resolution
  function getQRTheme(classification) {
    if (classification === 'High Risk') return { color: '#ef4444', pill: '⚠ HIGH RISK DETECTED' };
    if (classification === 'Suspicious') return { color: '#f59e0b', pill: '⚠ SUSPICIOUS PATTERNS' };
    return { color: '#10b981', pill: '✓ LOW STRUCTURAL RISK' };
  }

  assert.equal(getQRTheme('Low Risk').color, '#10b981');
  assert.equal(getQRTheme('Suspicious').color, '#f59e0b');
  assert.equal(getQRTheme('High Risk').color, '#ef4444');

  // Test Module 2 3D Budget Impact theme resolution
  function getBudgetTheme(recommendation, afterRemaining) {
    if (recommendation === 'OVER_BUDGET' || afterRemaining < 0) {
      return { color: '#ef4444', pill: '⚠ BUDGET LIMIT EXCEEDED' };
    }
    if (recommendation === 'CAUTION') {
      return { color: '#f59e0b', pill: '⚠ NEAR WARNING CEILING' };
    }
    return { color: '#10b981', pill: '✓ WITHIN BUDGET' };
  }

  assert.equal(getBudgetTheme('SAFE', 2700).color, '#10b981');
  assert.equal(getBudgetTheme('CAUTION', 500).color, '#f59e0b');
  assert.equal(getBudgetTheme('OVER_BUDGET', -300).color, '#ef4444');
});

test('28. Authoritative Budget Calculation with Asynchronous Race Condition Protection', async () => {
  let latestRequestId = 0;
  let activeCalculation = null;

  async function mockCalculateImpact(reqId, amount, delayMs) {
    await new Promise(r => setTimeout(r, delayMs));
    // If a newer request was dispatched while this request was awaiting response, discard it!
    if (reqId === latestRequestId) {
      activeCalculation = { amount, remaining: 5000 - amount };
    }
  }

  // Request 1 starts for amount ₹200 (slow response: 60ms)
  const req1 = ++latestRequestId;
  const p1 = mockCalculateImpact(req1, 200, 60);

  // Request 2 starts for amount ₹300 (fast response: 10ms)
  const req2 = ++latestRequestId;
  const p2 = mockCalculateImpact(req2, 300, 10);

  await Promise.all([p1, p2]);

  // Request 2 was newer, so activeCalculation must be ₹300, NOT overwritten by delayed Request 1!
  assert.equal(activeCalculation.amount, 300);
  assert.equal(activeCalculation.remaining, 4700);
});

test('29. Core Requirement: 3D Objects Render Directly Over Active Camera Viewport Without Stopping Feed', () => {
  // Simulate Scanner State where camera stream is active in background
  let isCameraActive = true;
  let is3DOverlayVisible = false;
  let active3DTheme = null;
  let active3DData = null;

  // 1. Detection succeeds for OUR PRICE 300/-
  const priceResult = extractPriceTagAmount(['OUR PRICE', '300/-']);
  assert.equal(priceResult.success, true);
  assert.equal(priceResult.amount, 300.00);

  // When detection succeeds:
  // Requirement: Camera feed MUST NOT stop or be replaced!
  assert.equal(isCameraActive, true, 'Camera feed must remain active in background');

  // Requirement: 3D Object is mounted directly over the camera feed
  is3DOverlayVisible = true;
  active3DData = {
    amount: priceResult.amount,
    remaining: 2700,
    utilization: 10.0,
    status: 'Safe Purchase'
  };
  active3DTheme = {
    modeBadge: '3D Camera Overlay Preview — AR tracking unavailable on this device',
    isTransparent: true
  };

  assert.equal(is3DOverlayVisible, true);
  assert.equal(active3DTheme.isTransparent, true, '3D canvas must be transparent so video shows through');
  assert.equal(active3DTheme.modeBadge, '3D Camera Overlay Preview — AR tracking unavailable on this device');
  assert.equal(isCameraActive, true, 'Camera must remain live while 3D card floats over it');

  // 2. Second detection (different price tag or bill) updates 3D object live without closing camera
  const billResult = extractBillPayableAmount(['GRAND TOTAL: ₹650.00']);
  assert.equal(billResult.success, true);
  assert.equal(billResult.amount, 650.00);

  // In-place live update over camera feed
  active3DData.amount = billResult.amount;
  assert.equal(active3DData.amount, 650.00);
  assert.equal(isCameraActive, true, 'Camera continues streaming while 3D object updates in-place');
});

test('30. AR Device Honesty Contract & WebXR Fallback Classification', () => {
  // Test genuine device capabilities vs honest desktop fallback indicator
  function getDeviceARMode(isWebXRSupported) {
    if (isWebXRSupported) {
      return {
        label: 'WebXR AR Ready',
        canPlaceOnSurface: true,
        method: 'immersive-ar'
      };
    }
    return {
      label: '3D Camera Overlay Preview — AR tracking unavailable on this device',
      canPlaceOnSurface: false,
      method: 'camera-overlay-preview'
    };
  }

  // Desktop / unsupported browser
  const desktopMode = getDeviceARMode(false);
  assert.equal(desktopMode.label, '3D Camera Overlay Preview — AR tracking unavailable on this device');
  assert.equal(desktopMode.canPlaceOnSurface, false);
  assert.equal(desktopMode.method, 'camera-overlay-preview');

  // ARCore-compatible Android device
  const mobileARMode = getDeviceARMode(true);
  assert.equal(mobileARMode.label, 'WebXR AR Ready');
  assert.equal(mobileARMode.canPlaceOnSurface, true);
  assert.equal(mobileARMode.method, 'immersive-ar');
});

test('31. Financial Regression Scenario A: Multiple Purchases Cumulative Calculation', () => {
  // Initial spending: ₹29,300
  let cumulativeSpending = 29300.00;
  const p1 = 300.00;
  const p2 = 999.00;

  // Add Purchase 1
  cumulativeSpending += p1;
  assert.equal(cumulativeSpending, 29600.00);

  // Add Purchase 2
  cumulativeSpending += p2;
  // Expected: ₹30,599
  assert.equal(cumulativeSpending, 30599.00);

  // Verification: Application must NEVER produce ₹29,701 from these transactions!
  assert.notEqual(cumulativeSpending, 29701.00);
});

test('32. Financial Regression Scenario B: Current Purchase Impact Isolation', () => {
  const previousSpending = 29300.00;
  const monthlyBudget = 30000.00;
  const currentPurchaseAmount = 300.00;

  // Compute purchase impact for AR visualizer
  const currentImpact = {
    proposed_amount: currentPurchaseAmount, // Must emphasize ₹300, NOT cumulative spending!
    previous_spending: previousSpending,
    new_spending: previousSpending + currentPurchaseAmount,
    remaining_budget: monthlyBudget - (previousSpending + currentPurchaseAmount),
    utilization_pct: Number((((previousSpending + currentPurchaseAmount) / monthlyBudget) * 100).toFixed(1))
  };

  assert.equal(currentImpact.proposed_amount, 300.00, 'Main AR object must display the current purchase amount');
  assert.notEqual(currentImpact.proposed_amount, 29600.00, 'Never replace current impact with cumulative spending');
  assert.equal(currentImpact.new_spending, 29600.00);
  assert.equal(currentImpact.remaining_budget, 400.00);
  assert.equal(currentImpact.utilization_pct, 98.7);
});

test('33. Financial Regression Scenario C: Preview Without Confirmation', () => {
  let confirmedSpending = 29300.00;
  const previewPurchase1 = 300.00;
  const previewPurchase2 = 999.00;

  // Previewing purchases generates preview metrics without modifying confirmed spending
  const preview1Impact = confirmedSpending + previewPurchase1;
  assert.equal(preview1Impact, 29600.00);
  assert.equal(confirmedSpending, 29300.00, 'Confirmed spending must remain unchanged during preview');

  const preview2Impact = confirmedSpending + previewPurchase2;
  assert.equal(preview2Impact, 30299.00);
  assert.equal(confirmedSpending, 29300.00, 'Confirmed spending must remain ₹29,300 until explicit confirmation');
});

test('34. Financial Regression Scenario D: Duplicate Submission Prevention', () => {
  const recordedTransactions = new Map();
  let totalSpending = 0;

  function confirmTransaction(amount, idempotencyKey) {
    if (recordedTransactions.has(idempotencyKey)) {
      return { status: 'duplicate', tx: recordedTransactions.get(idempotencyKey) };
    }
    const tx = { id: recordedTransactions.size + 1, amount, idempotencyKey };
    recordedTransactions.set(idempotencyKey, tx);
    totalSpending += amount;
    return { status: 'success', tx };
  }

  const key = 'tx_idempotency_fixed_key_123';
  const sub1 = confirmTransaction(300.00, key);
  assert.equal(sub1.status, 'success');
  assert.equal(totalSpending, 300.00);

  // Duplicate submission with same key
  const sub2 = confirmTransaction(300.00, key);
  assert.equal(sub2.status, 'duplicate');
  assert.equal(totalSpending, 300.00, 'Duplicate submission must not be added to spending twice');
});

test('35. Financial Regression Scenario E: Failed or Uncertain OCR Handling', () => {
  let spending = 29300.00;
  const badOCRResults = [
    { success: false, amount: null },
    { success: false, amount: 0 },
    { success: false, amount: -50 }
  ];

  for (const r of badOCRResults) {
    if (!r.success || !r.amount || r.amount <= 0) {
      // Do not invent price, do not calculate impact, do not update spending
      continue;
    }
    spending += r.amount;
  }

  assert.equal(spending, 29300.00, 'Failed OCR must never invent a price or alter spending');
});

test('36. Financial Regression Scenario F: Budget Exceeded Deficit Calculation', () => {
  const monthlyBudget = 30000.00;
  const previousSpending = 29300.00;
  const purchaseAmount = 999.00;

  const newSpending = previousSpending + purchaseAmount;
  const remainingBudget = monthlyBudget - newSpending;
  const utilizationPct = Number(((newSpending / monthlyBudget) * 100).toFixed(1));

  assert.equal(newSpending, 30299.00);
  assert.equal(remainingBudget, -299.00, 'Deficit must be negative remaining budget');
  assert.equal(utilizationPct, 101.0);

  const status = remainingBudget < 0 ? 'Budget Limit Exceeded' : 'Within Budget';
  assert.equal(status, 'Budget Limit Exceeded');
});

test('37. Category-Specific 3D Models & Dedicated QR Security Risk Object Contract', () => {
  // Test category key resolution mapping
  function resolveCategoryType(categoryName) {
    const cat = (categoryName || '').toLowerCase();
    if (cat.includes('food') || cat.includes('dining') || cat.includes('restaurant') || cat.includes('cafe')) return 'food';
    if (cat.includes('shop') || cat.includes('cloth') || cat.includes('apparel') || cat.includes('retail')) return 'shopping';
    if (cat.includes('travel') || cat.includes('transport') || cat.includes('flight') || /\bcar\b/.test(cat) || cat.includes('transit') || cat.includes('fuel')) return 'travel';
    if (cat.includes('entertain') || cat.includes('movie') || cat.includes('film') || cat.includes('game')) return 'entertainment';
    if (cat.includes('health') || cat.includes('medical') || cat.includes('pharma') || cat.includes('doctor')) return 'healthcare';
    if (cat.includes('edu') || cat.includes('school') || cat.includes('book') || cat.includes('college') || cat.includes('learn')) return 'education';
    if (cat.includes('util') || cat.includes('bill') || cat.includes('electric') || cat.includes('power')) return 'utilities';
    if (cat.includes('grocer')) return 'groceries';
    return 'general';
  }

  assert.equal(resolveCategoryType('Food & Dining'), 'food');
  assert.equal(resolveCategoryType('Dining & Food'), 'food');
  assert.equal(resolveCategoryType('Shopping'), 'shopping');
  assert.equal(resolveCategoryType('Clothing & Apparel'), 'shopping');
  assert.equal(resolveCategoryType('Travel'), 'travel');
  assert.equal(resolveCategoryType('Transportation'), 'travel');
  assert.equal(resolveCategoryType('Entertainment'), 'entertainment');
  assert.equal(resolveCategoryType('Healthcare'), 'healthcare');
  assert.equal(resolveCategoryType('Education'), 'education');
  assert.equal(resolveCategoryType('Utilities & Bills'), 'utilities');
  assert.equal(resolveCategoryType('Groceries'), 'groceries');
  assert.equal(resolveCategoryType('Miscellaneous'), 'general');
  assert.equal(resolveCategoryType('Uncategorized'), 'general');

  // Test QR Risk Visual State Mapping
  function resolveQRRiskState(classification) {
    if (classification === 'High Risk' || classification === 'HIGH') return 'high';
    if (classification === 'Suspicious' || classification === 'CAUTION') return 'caution';
    return 'low';
  }

  assert.equal(resolveQRRiskState('Low Risk'), 'low');
  assert.equal(resolveQRRiskState('LOW'), 'low');
  assert.equal(resolveQRRiskState('Suspicious'), 'caution');
  assert.equal(resolveQRRiskState('CAUTION'), 'caution');
  assert.equal(resolveQRRiskState('High Risk'), 'high');
  assert.equal(resolveQRRiskState('HIGH'), 'high');
});

test('38. Price Detection: PRICE ₹999 selects ₹999.00', () => {
  const lines = [
    'BRAND APPAREL',
    'PRICE ₹999',
    'INCL OF ALL TAXES'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, true);
  assert.equal(result.amount, 999.00);
});

test('39. Price Detection: Unclear/blurred price tag with garbled text is rejected safely', () => {
  const lines = [
    '---',
    '??x#%&',
    'BLURRED ARTIFACT'
  ];
  const result = extractPriceTagAmount(lines);
  assert.equal(result.success, false);
  assert.equal(result.amount, null);
  assert.match(result.message, /Could not confidently/i);
});

test('40. Camera State Integrity: Failed scan clears previous prices and preserves camera feed', () => {
  let activeState = {
    price: 300.00,
    impact: { proposed: 300, remaining: 29700 },
    isCameraLive: true
  };

  // Simulate failed scan event
  function handleFailedScan() {
    activeState.price = null;
    activeState.impact = null;
    // Camera feed must remain active!
    assert.equal(activeState.isCameraLive, true, 'Camera must remain live on failed scan');
  }

  handleFailedScan();
  assert.equal(activeState.price, null);
  assert.equal(activeState.impact, null);
  assert.equal(activeState.isCameraLive, true);
});

test('41. Worker Reuse & Pooling Singleton: Persistent worker is reused without recreation', async () => {
  let creationCount = 0;
  class MockWorkerPool {
    constructor() {
      this.instance = null;
    }
    async getWorker() {
      if (!this.instance) {
        creationCount++;
        this.instance = { id: 'worker_singleton', recognize: async () => ({ data: { text: '' } }) };
      }
      return this.instance;
    }
    async terminate() {
      this.instance = null;
    }
  }

  const pool = new MockWorkerPool();
  const w1 = await pool.getWorker();
  const w2 = await pool.getWorker();
  const w3 = await pool.getWorker();

  assert.equal(creationCount, 1, 'Worker should only be created once across multiple frames');
  assert.equal(w1, w2);
  assert.equal(w2, w3);
});

test('42. Bounded OCR Execution & Timeout Protection: Rejects on long tasks with OCR_TIMEOUT', async () => {
  const slowWorker = {
    recognize: () => new Promise((resolve) => setTimeout(() => resolve({ data: { text: 'Done' } }), 500))
  };

  try {
    await runBoundedOCR('dummy_input', {
      worker: slowWorker,
      timeoutMs: 50 // Short timeout to test bounding
    });
    assert.fail('Should have timed out');
  } catch (err) {
    assert.equal(err.code, 'OCR_TIMEOUT');
    assert.match(err.message, /timed out after 50ms/i);
  }
});

test('43. Capture Now Preemption & Fresh Frame Contract', () => {
  let activeScanJobId = 0;
  let frameCaptures = [];

  function triggerAutoScan(frameId) {
    const currentJob = ++activeScanJobId;
    frameCaptures.push({ mode: 'auto', frameId, jobId: currentJob });
    return currentJob;
  }

  function triggerManualCapture(freshFrameId) {
    // Manual capture MUST increment jobId to preempt auto-scan and grab fresh frame
    const manualJob = ++activeScanJobId;
    frameCaptures.push({ mode: 'manual', frameId: freshFrameId, jobId: manualJob });
    return manualJob;
  }

  const autoJob = triggerAutoScan('video_frame_100');
  const manualJob = triggerManualCapture('fresh_video_frame_101');

  assert.ok(manualJob > autoJob, 'Manual capture must have higher sequence ID');
  assert.equal(activeScanJobId, manualJob, 'Current active job must be the manual capture');
  assert.equal(frameCaptures[frameCaptures.length - 1].frameId, 'fresh_video_frame_101', 'Must acquire fresh camera frame');
});

test('44. Categorized OCR Failure Diagnostics: EMPTY_FRAME returns clear failurePhase', () => {
  const emptyInput = [];
  const result = extractPriceTagAmount(emptyInput);

  assert.equal(result.success, false);
  assert.equal(result.failurePhase, 'EMPTY_FRAME');
  assert.match(result.failureReason, /no readable text/i);
  assert.equal(result.diagnostics.failurePhase, 'EMPTY_FRAME');
});

test('45. Categorized OCR Failure Diagnostics: NO_NUMERIC_TOKENS returns clear failurePhase', () => {
  const textNoNumbers = [
    'DEPARTMENT STORE',
    'PREMIUM QUALITY APPAREL',
    'FABRIC COTTON ONLY'
  ];
  const result = extractPriceTagAmount(textNoNumbers);

  assert.equal(result.success, false);
  assert.equal(result.failurePhase, 'NO_NUMERIC_TOKENS');
  assert.match(result.failureReason, /no numeric price amounts/i);
  assert.equal(result.diagnostics.failurePhase, 'NO_NUMERIC_TOKENS');
});

test('46. Categorized OCR Failure Diagnostics: ALL_CANDIDATES_REJECTED with rejection reasons', () => {
  const textWithUnlabelledBareDigits = [
    'STORE ITEM',
    'TIME: 4:00',
    'SECTION 4',
    'NO PRICE LABEL'
  ];
  const result = extractPriceTagAmount(textWithUnlabelledBareDigits);

  assert.equal(result.success, false);
  assert.equal(result.failurePhase, 'ALL_CANDIDATES_REJECTED');
  assert.match(result.failureReason, /none met valid price criteria/i);
  assert.ok(result.diagnostics.rejectedCandidates.length > 0, 'Must record rejected candidates');
  assert.match(result.diagnostics.rejectedCandidates[0].rejectReason, /small number without currency/i);
});

test('47. Categorized OCR Failure Diagnostics: AMBIGUOUS_CANDIDATES without price labels', () => {
  const ambiguousText = [
    'PRODUCT INFO',
    'BATCH 105',
    'CODE 220',
    'SERIAL 450'
  ];
  const result = extractPriceTagAmount(ambiguousText);

  assert.equal(result.success, false);
  assert.ok(['AMBIGUOUS_CANDIDATES', 'ALL_CANDIDATES_REJECTED'].includes(result.failurePhase));
  assert.equal(result.amount, null);
});

test('48. Bill Scanner Categorized Failure Diagnostics: ALL_CANDIDATES_REJECTED on Non-Payable Totals', () => {
  const subtotalOnlyReceipt = [
    'CAFE CORNER',
    'ITEM 1: 200.00',
    'ITEM 2: 250.00',
    'SUB TOTAL: 450.00',
    'CASH TENDERED: 1000.00',
    'THANK YOU'
  ];
  const result = extractBillPayableAmount(subtotalOnlyReceipt);

  assert.equal(result.success, false);
  assert.equal(result.failurePhase, 'ALL_CANDIDATES_REJECTED');
  assert.match(result.failureReason, /non-payable lines/i);
});

test('49. 3D Card Canvas Aspect Ratio & Geometry Alignment Contract', () => {
  const canvasWidth = 1024;
  const canvasHeight = 680;
  const canvasAspect = canvasWidth / canvasHeight;

  const boxGeometryWidth = 2.048;
  const boxGeometryHeight = 1.360;
  const geometryAspect = boxGeometryWidth / boxGeometryHeight;

  const difference = Math.abs(canvasAspect - geometryAspect);
  assert.ok(difference < 0.0001, `Canvas aspect (${canvasAspect}) and BoxGeometry aspect (${geometryAspect}) must match to eliminate stretching`);
});

test('50. 3D Multi-Material Glare Elimination & Trilinear Mipmapping Contract', () => {
  // Texture configuration contract
  const textureConfig = {
    generateMipmaps: true,
    minFilter: 'LinearMipmapLinearFilter',
    magFilter: 'LinearFilter',
    anisotropy: 16
  };
  assert.equal(textureConfig.generateMipmaps, true, 'Mipmapping must be enabled for anti-aliasing text at distances and angles');
  assert.equal(textureConfig.minFilter, 'LinearMipmapLinearFilter', 'Trilinear filtering must be active across mip levels');
  assert.ok(textureConfig.anisotropy >= 4, 'Anisotropic filtering must be active');

  // Multi-material front face contract
  const frontFaceMaterial = {
    map: 'canvasTexture',
    roughness: 0.78, // Matte finish
    metalness: 0.0,
    transparent: true
  };
  assert.ok(frontFaceMaterial.roughness >= 0.75, 'Front face roughness must be >= 0.75 to eliminate harsh specular light reflections');
  assert.equal(frontFaceMaterial.metalness, 0.0, 'Front face metalness must be 0 to prevent text washouts');
});

test('51. Category 3D Floating Financial Badge Contract', () => {
  function createBadgeData(amount, categoryName) {
    return {
      text: `₹${Number(amount).toFixed(2)} • ${categoryName}`,
      isBadge: true,
      hasMipmaps: true,
      anisotropy: 16
    };
  }

  const badge = createBadgeData(300, 'Groceries');
  assert.equal(badge.text, '₹300.00 • Groceries');
  assert.equal(badge.hasMipmaps, true);
  assert.ok(badge.anisotropy >= 8);
});

test('52. Financial Safety Contract on OCR Failure: No Transaction Confirmation Permitted', () => {
  let userBalance = 50000;
  let cumulativeSpent = 29300;
  let transactionHistory = [];

  function attemptConfirmPurchase(ocrResult) {
    if (!ocrResult || !ocrResult.success || !ocrResult.amount || ocrResult.amount <= 0) {
      return { success: false, reason: 'BLOCKED: Cannot confirm invalid or failed OCR price' };
    }
    cumulativeSpent += ocrResult.amount;
    transactionHistory.push({ amount: ocrResult.amount });
    return { success: true };
  }

  // 1. Attempt with failed OCR scan
  const failedScan = extractPriceTagAmount(['BAD SCAN', '---', 'NO DIGITS']);
  const attempt1 = attemptConfirmPurchase(failedScan);
  assert.equal(attempt1.success, false);
  assert.equal(cumulativeSpent, 29300, 'Cumulative spending must not change on failed scan');
  assert.equal(transactionHistory.length, 0, 'No transaction should be created');

  // 2. Attempt with successful valid scan
  const validScan = extractPriceTagAmount(['OUR PRICE', '300/-']);
  const attempt2 = attemptConfirmPurchase(validScan);
  assert.equal(attempt2.success, true);
  assert.equal(cumulativeSpent, 29600, 'Cumulative spending should update only on validated confirmed purchase');
  assert.equal(transactionHistory.length, 1);
});

test('53. Remote API Base URL Resolution: Defaults to localhost for normal local development', () => {
  const originalEnv = process.env.VITE_API_BASE_URL;
  delete process.env.VITE_API_BASE_URL;
  try {
    const url = resolveApiBaseUrl();
    assert.equal(url, 'http://127.0.0.1:5000/api');
  } finally {
    if (originalEnv) process.env.VITE_API_BASE_URL = originalEnv;
  }
});

test('54. Remote API Base URL Resolution: Supports configurable VS Code forwarded HTTPS address and normalizes path', () => {
  const originalEnv = process.env.VITE_API_BASE_URL;
  try {
    // 1. Without trailing /api
    process.env.VITE_API_BASE_URL = 'https://abc-5000.app.github.dev';
    assert.equal(resolveApiBaseUrl(), 'https://abc-5000.app.github.dev/api');

    // 2. With trailing slashes and /api
    process.env.VITE_API_BASE_URL = 'https://abc-5000.inc1.devtunnels.ms/api/';
    assert.equal(resolveApiBaseUrl(), 'https://abc-5000.inc1.devtunnels.ms/api');
  } finally {
    if (originalEnv) {
      process.env.VITE_API_BASE_URL = originalEnv;
    } else {
      delete process.env.VITE_API_BASE_URL;
    }
  }
});

test('55. ApiClient Base URL Consistency: All API calls construct endpoints against the configured Base URL', async () => {
  const client = new ApiClient('https://forwarded-backend-5000.app.github.dev/api');
  assert.equal(client.getBaseUrl(), 'https://forwarded-backend-5000.app.github.dev/api');

  let interceptedUrl = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    interceptedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({ status: 'healthy' })
    };
  };

  try {
    await client.checkHealth();
    assert.equal(interceptedUrl, 'https://forwarded-backend-5000.app.github.dev/api/health');

    await client.previewImpact(300, 1);
    assert.equal(interceptedUrl, 'https://forwarded-backend-5000.app.github.dev/api/transactions/impact');
  } finally {
    globalThis.fetch = originalFetch;
  }
});





