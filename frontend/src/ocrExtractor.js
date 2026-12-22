/**
 * SpendSense AR - Robust OCR Price Extraction Pipeline
 * Specialized extraction rules for Product Price Tags and Bills/Receipts.
 * 
 * Key Guarantees:
 * 1. Normalized numeric parsing with contextual letter-digit disambiguation (O/0, I/1, S/5, B/8).
 * 2. Proper Indian currency parsing (₹, Rs, Rs., INR, comma-separated amounts, suffix /- and /=).
 * 3. Filters out barcodes, dates, timestamps/clocks (e.g. 4:00), network indicators (4G), battery %, units (8 N, 8 pcs), phone numbers, and invoice IDs.
 * 4. Price-Tag: Prioritizes Offer/Selling price (including "OUR PRICE") over MRP; uses MRP if only MRP is present.
 * 5. Spatial context & word bounding box support: associates nearby labels and honors larger font heights.
 * 6. Bill: Identifies final payable amount (Grand Total / Net Payable) and excludes subtotal, tax, cash tendered, change.
 * 7. Ambiguity detection: Returns null with a clear reason if confidence is low or labels are missing.
 * 8. Development Diagnostics: Detailed inspection of lines, words, candidates, confidences, and decisions.
 * 9. Never fabricates or invents a price.
 */

import Tesseract from 'tesseract.js';

// Strict Label RegExes (with word boundaries to avoid false positives like 'for sale in india')
export const OFFER_PRICE_REGEX = /\b(?:our\s*price|offer\s*price|special\s*price|deal\s*price|sale\s*price|selling\s*price|discount(?:ed)?\s*price|you\s*pay|pay\s*only|now\s*only|net\s*price)\b/i;
export const OFFER_COLON_REGEX = /\b(?:offer|deal|our\s*price)\s*[:\-]\s*/i;
export const SALE_COLON_REGEX = /\b(?:sale)\s*[:\-]\s*/i;

export const MRP_REGEX = /\b(?:m\.?r\.?p\.?|max(?:imum)?\s*retail\s*price|inclusive\s*of\s*all\s*taxes)\b/i;
export const STANDARD_PRICE_REGEX = /\b(?:price|unit\s*price|rate)\b/i;

// Excluded phrases that contain words like "sale" or "offer" but are legally non-price text
export const EXCLUDED_PHRASES_REGEX = /\b(?:for\s*sale\s*in\s*india|not\s*for\s*sale|not\s*for\s*resale|wholesale|sales\s*tax|offer\s*valid\s*till|buy\s*\d+\s*get|best\s*before|use\s*by)\b/i;

// Bill Scanner Labels
export const BILL_FINAL_TOTAL_TIER1 = [
  'grand total', 'amount payable', 'total payable', 'net payable',
  'net amount', 'final total', 'bill total', 'balance due', 'total due'
];

export const BILL_FINAL_TOTAL_TIER2 = [
  'total amount', 'total', 'net'
];

export const BILL_EXCLUSION_LABELS = [
  'sub total', 'sub-total', 'subtotal', 'items total', 'item total',
  'cgst', 'sgst', 'igst', 'gst', 'tax', 'vat', 'service tax', 'service charge',
  'cess', 'discount', 'savings', 'you saved', 'cash tendered', 'tendered',
  'cash paid', 'amount received', 'cash received', 'change due', 'change returned',
  'balance returned', 'change', 'round off', 'round-off', 'invoice no', 'bill no',
  'table no', 'date', 'time', 'phone', 'mobile', 'qty', 'quantity'
];

/* ==========================================================================
   Persistent Tesseract.js Worker Pool & Bounded Execution Pipeline
   ========================================================================== */
let persistentOCRWorker = null;
let workerInitPromise = null;
let activeOCRLogger = null;

/**
 * Sets an active logger callback for Tesseract OCR progress reporting.
 */
export function setOCRLogger(callback) {
  activeOCRLogger = typeof callback === 'function' ? callback : null;
}

/**
 * Returns a warm, persistent Tesseract OCR worker configured for fast English/Numeric extraction.
 * Reuses the single background Web Worker instance across frames to prevent 2-4s re-initialization lag.
 *
 * @param {Function} [loggerCallback] Optional progress logger callback
 * @returns {Promise<Object>} Tesseract worker instance
 */
export async function getOCRWorker(loggerCallback = null) {
  if (loggerCallback) {
    setOCRLogger(loggerCallback);
  }

  if (persistentOCRWorker) {
    return persistentOCRWorker;
  }

  if (!workerInitPromise) {
    workerInitPromise = (async () => {
      const worker = await Tesseract.createWorker('eng', 1, {
        logger: (m) => {
          if (activeOCRLogger) {
            try {
              activeOCRLogger(m);
            } catch (_) {}
          }
        }
      });

      // Optimize worker parameters: SPARSE_TEXT page segmentation for receipts/tags
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: '11' // SPARSE_TEXT finds text with no specific order
        });
      } catch (_) {}

      persistentOCRWorker = worker;
      return persistentOCRWorker;
    })().catch(err => {
      workerInitPromise = null;
      throw err;
    });
  }

  return workerInitPromise;
}

/**
 * Terminates the persistent OCR worker and frees memory.
 */
export async function terminateOCRWorker() {
  if (persistentOCRWorker) {
    try {
      await persistentOCRWorker.terminate();
    } catch (_) {}
    persistentOCRWorker = null;
  }
  workerInitPromise = null;
}

/**
 * Executes OCR bounded by a strict execution timeout.
 * Prevents indefinite UI freezes and yields a standardized OCR_TIMEOUT error.
 *
 * @param {HTMLCanvasElement|string|Object} imageInput Canvas element, image element, or data URL
 * @param {Object} [options={}] Options including timeoutMs, worker override, and progress logger
 * @returns {Promise<Object>} Tesseract recognize data
 */
export async function runBoundedOCR(imageInput, options = {}) {
  const timeoutMs = options.timeoutMs || 5000;
  if (options.logger) {
    setOCRLogger(options.logger);
  }

  const worker = options.worker || await getOCRWorker();
  let timer = null;

  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`OCR processing timed out after ${timeoutMs}ms.`);
      err.code = 'OCR_TIMEOUT';
      reject(err);
    }, timeoutMs);
  });

  try {
    const ocrPromise = worker.recognize(imageInput);
    const result = await Promise.race([ocrPromise, timeoutPromise]);
    return result;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Normalizes text lines, correcting whitespace.
 */
export function normalizeOCRText(text) {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0);
}

/**
 * Checks if raw token contains currency prefix or suffix indicators.
 */
export function hasCurrencyIndicators(rawStr) {
  if (!rawStr) return { hasPrefix: false, hasSuffix: false, isStrong: false };
  const hasPrefix = /(?:₹|rs\.?|inr)/i.test(rawStr);
  const hasSuffix = /(?:\/[-=]|\/--?|\/-)(?:\s|$)/.test(rawStr);
  return { hasPrefix, hasSuffix, isStrong: hasPrefix || hasSuffix };
}

/**
 * Parses numeric currency amount from token with contextual OCR repair.
 * Handles Indian formats: ₹850, Rs. 850, INR 1,299.00, 300/-, 300/=, ₹12,500.
 */
export function parseCurrencyAmount(rawToken) {
  if (!rawToken) return null;
  let token = rawToken.trim();

  // Strip currency prefixes
  token = token.replace(/^(?:₹|rs\.?|inr|inr\.)\s*/i, '');
  // Strip currency suffixes including /- or /=
  token = token.replace(/\s*(?:\/[-=]|\/--?|\/-)\s*$/i, '');
  token = token.replace(/\s*(?:₹|rs\.?|inr)$/i, '');

  // Contextual OCR repair for common letter-digit confusion (only when in numeric context)
  if (/^[0-9OIlSB,\.]+$/.test(token) && (/[0-9]/.test(token) || token.length >= 2)) {
    token = token
      .replace(/O/g, '0')
      .replace(/o/g, '0')
      .replace(/[Ili|]/g, '1')
      .replace(/S/g, '5')
      .replace(/B/g, '8');
  }

  // Clean trailing punctuation
  token = token.replace(/[\.:,\-]+$/, '');

  // Match Indian currency pattern: e.g. 12,500.00 or 300 or 1,299.50
  const match = token.match(/^([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)$/);
  if (!match) return null;

  const cleanNum = match[1].replace(/,/g, '');
  const val = parseFloat(cleanNum);
  return isNaN(val) ? null : val;
}

/**
 * Checks if a numeric string is likely a barcode, serial, date, clock time, unit count, or weight.
 */
export function isUnrelatedNumericString(numStr, lineText) {
  // Strip currency prefixes and suffixes
  let digitsOnly = numStr
    .replace(/^(?:₹|rs\.?|inr)\s*/i, '')
    .replace(/\s*(?:\/[-=]|\/--?|\/-)\s*$/i, '')
    .replace(/\s*(?:₹|rs\.?|inr)$/i, '')
    .trim();

  // Contextual OCR character normalization
  digitsOnly = digitsOnly
    .replace(/O/g, '0')
    .replace(/o/g, '0')
    .replace(/[Ili|]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8');

  const cleanNum = digitsOnly.replace(/,/g, '');
  const val = parseFloat(cleanNum);

  // 1. If not a valid number or <= 0 or > 10,000,000
  if (isNaN(val) || val <= 0 || val > 10000000) {
    return true;
  }

  // 2. Barcodes / serials / phone numbers: integers with 7+ digits without decimal
  if (!cleanNum.includes('.') && cleanNum.length >= 7) {
    return true;
  }

  // 3. Dates: Check if cleanNum is an exact constituent part of a date pattern like DD/MM/YYYY or MM/YY
  const dateMatches = lineText.match(/\b\d{1,2}[\/\-\.]\d{1,2}(?:[\/\-\.]\d{2,4})?\b/g);
  if (dateMatches) {
    for (const dm of dateMatches) {
      const parts = dm.split(/[\/\-\.]/);
      if (parts.includes(cleanNum)) {
        return true;
      }
    }
  }

  // 4. Clocks / Timestamps: e.g. 4:00, 14:30, 04:00, 09:15 AM
  const timeMatches = lineText.match(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm))?\b/gi);
  if (timeMatches) {
    for (const tm of timeMatches) {
      const parts = tm.split(/[:\s]/);
      if (parts.includes(cleanNum) || parts.includes(cleanNum.padStart(2, '0'))) {
        return true;
      }
    }
  }

  // 5. Cellular / network indicator: e.g. 4G, 5G, LTE
  if (/\b(?:[345]g|lte|volte)\b/i.test(lineText) && (cleanNum === '3' || cleanNum === '4' || cleanNum === '5')) {
    return true;
  }

  // 6. Weight / volume / legal metrology unit suffixes: e.g. 500g, 100ml, 1kg, 8 N, 8 pcs
  const escaped = cleanNum.replace('.', '\\.');
  const unitRegex = new RegExp(`(?:^|\\s)${escaped}\\s*(?:n|u|pcs|nos|units?|g|gm|gms|kg|kgs|ml|l|ltr|ltrs|cm|mm|m|packs?|tablets?|capsules?)\\b`, 'i');
  if (unitRegex.test(lineText)) {
    return true;
  }

  // 7. Preceded by quantity/batch/date keywords: e.g. "Net Qty: 8", "Batch: 8", "Size: 8"
  const prefixRegex = new RegExp(`(?:net\\s*qty|net\\s*quantity|net\\s*wt|net\\s*weight|qty|quantity|size|pack\\s*of|batch|b\\.?\\s*no)\\s*[:\\-]?\\s*${escaped}\\b`, 'i');
  if (prefixRegex.test(lineText)) {
    return true;
  }

  // 8. Percentage: e.g. 20% off, 4%
  const percentRegex = new RegExp(`(?:^|\\s)${escaped}\\s*%`, 'i');
  if (percentRegex.test(lineText)) {
    return true;
  }

  return false;
}

/**
 * Extracts candidate amounts and their currency indicators from a line.
 */
export function extractLineTokens(line) {
  const tokens = [];
  // Supports currency prefix, digits, optional decimals, and optional /-, /= suffix
  const pattern = /(?:(?:₹|rs\.?|inr)\s*)?[0-9OIlSB]{1,3}(?:,[0-9OIlSB]{2,3})*(?:\.[0-9OIlSB]{1,2})?(?:\s*(?:\/[-=]|\/--?|\/-))?|[0-9OIlSB]+(?:\.[0-9OIlSB]{1,2})?(?:\s*(?:\/[-=]|\/--?|\/-))?/gi;
  
  let match;
  while ((match = pattern.exec(line)) !== null) {
    const raw = match[0].trim();
    if (!raw || !/[0-9]/.test(raw)) continue;
    
    if (isUnrelatedNumericString(raw, line)) continue;

    const val = parseCurrencyAmount(raw);
    if (val !== null && val > 0) {
      const indicators = hasCurrencyIndicators(raw);
      tokens.push({
        raw,
        value: val,
        index: match.index,
        lineText: line,
        hasCurrencyPrefix: indicators.hasPrefix,
        hasCurrencySuffix: indicators.hasSuffix,
        isStrongCurrency: indicators.isStrong
      });
    }
  }
  return tokens;
}

/**
 * Strategy A: PRICE-TAG SCANNER
 * Detects printed price, prioritizes Offer/Selling price (including "OUR PRICE") over MRP,
 * falls back to MRP when no discounted price is identified.
 * Supports bounding box spatial data, font prominence, and diagnostics.
 * 
 * @param {Array<string>|Object} input Either an array of lines or Tesseract result.data object
 * @param {Object} spatialOptions Optional spatial tracking metadata
 */
export function extractPriceTagAmount(input, spatialOptions = null) {
  let lines = [];
  let rawText = '';
  let spatialLines = null;
  let wordList = [];

  if (Array.isArray(input)) {
    lines = input;
    rawText = input.join('\n');
  } else if (input && typeof input === 'object') {
    rawText = input.text || '';
    if (Array.isArray(input.lines)) {
      spatialLines = input.lines;
      lines = input.lines.map(l => (typeof l === 'string' ? l : l.text || '')).filter(Boolean);
    } else {
      lines = normalizeOCRText(rawText);
    }
    if (Array.isArray(input.words)) {
      wordList = input.words;
    }
  }

  const diagnostics = {
    rawText,
    linesAnalyzed: [],
    wordsAnalyzed: [],
    candidates: [],
    selectedAmount: null,
    selectedCandidate: null
  };

  if (!lines || lines.length === 0) {
    const failurePhase = 'EMPTY_FRAME';
    const failureReason = 'No readable text was detected in the scanned frame.';
    diagnostics.failurePhase = failurePhase;
    diagnostics.failureReason = failureReason;
    diagnostics.rejectedCandidates = [];

    return {
      success: false,
      amount: null,
      label: null,
      sourceType: 'PRICE_TAG',
      failurePhase,
      failureReason,
      message: 'Could not confidently identify the price. Please capture a clearer image.',
      diagnostics
    };
  }

  // Populate word diagnostics if available
  if (wordList.length > 0) {
    diagnostics.wordsAnalyzed = wordList.map(w => ({
      text: w.text,
      confidence: w.confidence,
      bbox: w.bbox
    }));
  }

  // Calculate median line height for font prominence if bounding boxes exist
  let medianHeight = null;
  if (spatialLines && spatialLines.length > 0) {
    const heights = spatialLines
      .map(l => l.bbox ? (l.bbox.y1 - l.bbox.y0) : null)
      .filter(h => h && h > 0)
      .sort((a, b) => a - b);
    if (heights.length > 0) {
      medianHeight = heights[Math.floor(heights.length / 2)];
    }
  }

  // Pass 1: Catalog all label occurrences across lines
  const labelsCatalog = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (EXCLUDED_PHRASES_REGEX.test(line)) continue;

    const hasOffer = OFFER_PRICE_REGEX.test(line) || OFFER_COLON_REGEX.test(line) || SALE_COLON_REGEX.test(line);
    const hasMRP = MRP_REGEX.test(line);
    const hasStandard = STANDARD_PRICE_REGEX.test(line);

    if (hasOffer) {
      labelsCatalog.push({ type: 'OFFER_PRICE', name: 'Offer / Selling Price', lineIndex: i, text: line });
    }
    if (hasMRP) {
      labelsCatalog.push({ type: 'MRP', name: 'Maximum Retail Price (MRP)', lineIndex: i, text: line });
    }
    if (hasStandard && !hasOffer) {
      labelsCatalog.push({ type: 'PRICE', name: 'Price', lineIndex: i, text: line });
    }
  }

  const candidates = [];

  // Pass 2: Extract numeric tokens from each line and correlate with labels
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isExcludedPhrase = EXCLUDED_PHRASES_REGEX.test(line);
    const lineConfidence = spatialLines?.[i]?.confidence ?? null;

    diagnostics.linesAnalyzed.push({
      text: line,
      confidence: lineConfidence,
      bbox: spatialLines?.[i]?.bbox ?? null
    });

    const tokens = extractLineTokens(line);

    for (const t of tokens) {
      let labelType = 'NONE';
      let labelName = 'Unlabelled Amount';
      let score = 0;
      let rejectReason = null;

      // Rule: Bare small number (< 10) without currency symbol or suffix must be rejected
      // (prevents clock digits, battery %, item counts, or stray 4/8 from being selected)
      if (t.value < 10 && !t.isStrongCurrency) {
        score = 0;
        rejectReason = 'Small number without currency indicators (₹, Rs., /-) rejected';
        diagnostics.candidates.push({
          amount: t.value,
          raw: t.raw,
          lineText: line,
          lineIndex: i,
          labelType: 'NONE',
          labelName: 'Unlabelled',
          score: 0,
          accepted: false,
          rejectReason
        });
        continue;
      }

      // 1. Same-line label match
      if (!isExcludedPhrase) {
        const hasOffer = OFFER_PRICE_REGEX.test(line) || OFFER_COLON_REGEX.test(line) || SALE_COLON_REGEX.test(line);
        const hasMRP = MRP_REGEX.test(line);

        if (hasOffer && hasMRP) {
          const offerIdx = line.search(/our\s*price|offer|sale/i);
          const mrpIdx = line.search(/mrp|retail/i);
          if (t.index > offerIdx && (t.index < mrpIdx || offerIdx > mrpIdx)) {
            labelType = 'OFFER_PRICE';
            labelName = 'Offer / Selling Price';
            score += 100;
          } else {
            labelType = 'MRP';
            labelName = 'Maximum Retail Price (MRP)';
            score += 50;
          }
        } else if (hasOffer) {
          labelType = 'OFFER_PRICE';
          labelName = 'Offer / Selling Price';
          score += 100;
        } else if (STANDARD_PRICE_REGEX.test(line)) {
          labelType = 'PRICE';
          labelName = 'Price';
          score += 70;
        } else if (hasMRP) {
          labelType = 'MRP';
          labelName = 'Maximum Retail Price (MRP)';
          score += 50;
        }
      }

      // 2. Multiline contextual association: Check preceding lines within distance <= 2
      if (labelType === 'NONE') {
        let nearestLabel = null;
        let minDistance = Infinity;

        for (const lbl of labelsCatalog) {
          const dist = i - lbl.lineIndex;
          if (dist > 0 && dist <= 2) {
            if (dist < minDistance) {
              minDistance = dist;
              nearestLabel = lbl;
            }
          }
        }

        if (nearestLabel) {
          labelType = nearestLabel.type;
          labelName = nearestLabel.name;
          if (labelType === 'OFFER_PRICE') score += (minDistance === 1 ? 95 : 85);
          else if (labelType === 'PRICE') score += (minDistance === 1 ? 65 : 55);
          else if (labelType === 'MRP') score += (minDistance === 1 ? 45 : 35);
        }
      }

      // 3. Currency symbol / suffix scoring bonus
      if (t.hasCurrencyPrefix) score += 30;
      if (t.hasCurrencySuffix) score += 30; // /- or /= is a strong price indicator
      if (t.raw.includes('.00')) score += 10;

      // 4. Plausible retail price bonus (e.g. ₹10 to ₹100,000)
      if (t.value >= 10 && t.value <= 100000) {
        score += 15;
      }

      // 5. Spatial / font size prominence bonus
      if (spatialLines?.[i]?.bbox && medianHeight) {
        const h = spatialLines[i].bbox.y1 - spatialLines[i].bbox.y0;
        if (h > 1.25 * medianHeight) score += 25;
      }

      const cand = {
        amount: t.value,
        raw: t.raw,
        lineText: line,
        lineIndex: i,
        labelType,
        labelName,
        score,
        hasCurrencyPrefix: t.hasCurrencyPrefix,
        hasCurrencySuffix: t.hasCurrencySuffix,
        isStrongCurrency: t.isStrongCurrency,
        accepted: score > 0,
        rejectReason
      };

      diagnostics.candidates.push(cand);
      if (cand.accepted) {
        candidates.push(cand);
      }
    }
  }

  if (candidates.length === 0) {
    let failurePhase = 'NO_NUMERIC_TOKENS';
    let failureReason = 'Text was detected, but no numeric price amounts were found.';

    if (!lines || lines.length === 0) {
      failurePhase = 'EMPTY_FRAME';
      failureReason = 'No readable text was detected in the scanned frame.';
    } else if (diagnostics.candidates.length > 0) {
      failurePhase = 'ALL_CANDIDATES_REJECTED';
      failureReason = 'Numbers were detected, but none met valid price criteria (unlabelled small digits, clock times, or non-price numbers were rejected).';
    }

    diagnostics.failurePhase = failurePhase;
    diagnostics.failureReason = failureReason;
    diagnostics.rejectedCandidates = diagnostics.candidates.filter(c => !c.accepted);

    return {
      success: false,
      amount: null,
      label: null,
      sourceType: 'PRICE_TAG',
      failurePhase,
      failureReason,
      message: 'Could not confidently identify the price. Please capture a clearer image.',
      diagnostics
    };
  }

  // Sort candidates by score descending
  candidates.sort((a, b) => b.score - a.score);

  // Selection Hierarchy:
  // 1. Offer / Selling Price candidate (including "OUR PRICE")
  // 2. Price candidate
  // 3. MRP candidate (when no discounted selling price exists)
  // 4. Strong currency candidate (e.g. ₹300 or 300/-)
  const offerCand = candidates.find(c => c.labelType === 'OFFER_PRICE');
  const priceCand = candidates.find(c => c.labelType === 'PRICE');
  const mrpCand = candidates.find(c => c.labelType === 'MRP');

  let selected = null;
  if (offerCand) {
    selected = offerCand;
  } else if (priceCand) {
    selected = priceCand;
  } else if (mrpCand) {
    selected = mrpCand;
  } else if (candidates[0].isStrongCurrency || candidates[0].score >= 30) {
    selected = candidates[0];
  }

  if (!selected) {
    const failurePhase = 'AMBIGUOUS_CANDIDATES';
    const failureReason = 'Multiple numbers were detected, but none could be confidently identified as the purchase price without a clear label (e.g. OUR PRICE, MRP, or ₹ indicator).';
    diagnostics.failurePhase = failurePhase;
    diagnostics.failureReason = failureReason;
    diagnostics.rejectedCandidates = diagnostics.candidates.map(c => ({
      ...c,
      rejectReason: c.rejectReason || 'Lacked confident price label or currency prefix/suffix'
    }));

    return {
      success: false,
      amount: null,
      label: null,
      sourceType: 'PRICE_TAG',
      failurePhase,
      failureReason,
      message: 'Could not confidently identify the price. Please capture a clearer image.',
      diagnostics
    };
  }

  diagnostics.selectedAmount = selected.amount;
  diagnostics.selectedCandidate = selected;
  diagnostics.failurePhase = null;
  diagnostics.failureReason = null;
  diagnostics.rejectedCandidates = diagnostics.candidates.filter(c => c !== selected);

  return {
    success: true,
    amount: selected.amount,
    label: selected.labelName,
    sourceType: 'PRICE_TAG',
    message: `Detected Price: ₹${selected.amount.toFixed(2)}`,
    evidence: `Matched ${selected.labelName}: ${selected.lineText} (${selected.raw})`,
    selected,
    diagnostics
  };
}

/**
 * Strategy B: BILL / RECEIPT SCANNER
 * Identifies the final payable amount (Grand Total / Net Payable),
 * strictly excluding subtotal, taxes, discounts, cash tendered, change, and line items.
 * Supports bounding box spatial data and diagnostics.
 * 
 * @param {Array<string>|Object} input Either an array of lines or Tesseract result.data object
 */
export function extractBillPayableAmount(input) {
  let lines = [];
  let rawText = '';
  let spatialLines = null;

  if (Array.isArray(input)) {
    lines = input;
    rawText = input.join('\n');
  } else if (input && typeof input === 'object') {
    rawText = input.text || '';
    if (Array.isArray(input.lines)) {
      spatialLines = input.lines;
      lines = input.lines.map(l => (typeof l === 'string' ? l : l.text || '')).filter(Boolean);
    } else {
      lines = normalizeOCRText(rawText);
    }
  }

  const diagnostics = {
    rawText,
    linesAnalyzed: [],
    candidates: [],
    excludedValues: [],
    selectedAmount: null
  };

  if (!lines || lines.length === 0) {
    const failurePhase = 'EMPTY_FRAME';
    const failureReason = 'No readable text was detected in the scanned bill or receipt.';
    diagnostics.failurePhase = failurePhase;
    diagnostics.failureReason = failureReason;
    diagnostics.rejectedCandidates = [];

    return {
      success: false,
      amount: null,
      label: null,
      sourceType: 'BILL',
      failurePhase,
      failureReason,
      message: 'Could not confidently identify the payable amount. Please capture a clearer image.',
      diagnostics
    };
  }

  let tier1Candidates = []; // Grand Total, Amount Payable, Net Payable
  let tier2Candidates = []; // Total Amount, Total
  let excludedValues = new Set();

  // Step 1: Identify all excluded values (Subtotal, Taxes, Cash Tendered, Change)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();
    const tokens = extractLineTokens(line);

    for (const excl of BILL_EXCLUSION_LABELS) {
      if (lower.includes(excl)) {
        tokens.forEach(t => {
          excludedValues.add(t.value);
          diagnostics.excludedValues.push({ value: t.value, label: excl, line });
        });
      }
    }
  }

  // Step 2: Search for Tier 1 and Tier 2 final payable totals
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();
    const tokens = extractLineTokens(line);

    let nextLineTokens = [];
    if (tokens.length === 0 && i + 1 < lines.length) {
      nextLineTokens = extractLineTokens(lines[i + 1]);
    }

    const effectiveTokens = tokens.length > 0 ? tokens : nextLineTokens;
    if (effectiveTokens.length === 0) continue;

    // Check if line is an exclusion line (e.g. "Sub Total: 450", "Cash Tendered: 1000")
    const isExcluded = BILL_EXCLUSION_LABELS.some(excl => lower.includes(excl) && !BILL_FINAL_TOTAL_TIER1.some(t => lower.includes(t)));
    if (isExcluded) continue;

    // Tier 1 Check: Explicit final total
    const matchedTier1 = BILL_FINAL_TOTAL_TIER1.find(lbl => lower.includes(lbl));
    if (matchedTier1) {
      const chosenToken = effectiveTokens[effectiveTokens.length - 1];
      tier1Candidates.push({
        amount: chosenToken.value,
        label: matchedTier1.toUpperCase(),
        lineIndex: i,
        lineText: line
      });
      diagnostics.candidates.push({ amount: chosenToken.value, tier: 1, label: matchedTier1.toUpperCase(), line });
      continue;
    }

    // Tier 2 Check: General "Total" (making sure it's not subtotal or cash)
    const matchedTier2 = BILL_FINAL_TOTAL_TIER2.find(lbl => {
      const re = new RegExp(`\\b${lbl}\\b`, 'i');
      return re.test(lower);
    });

    if (matchedTier2 && !lower.includes('sub') && !lower.includes('tender') && !lower.includes('cash') && !lower.includes('change')) {
      const chosenToken = effectiveTokens[effectiveTokens.length - 1];
      tier2Candidates.push({
        amount: chosenToken.value,
        label: 'TOTAL',
        lineIndex: i,
        lineText: line
      });
      diagnostics.candidates.push({ amount: chosenToken.value, tier: 2, label: 'TOTAL', line });
    }
  }

  // 1. Prefer Tier 1 (Grand Total / Amount Payable / Net Payable)
  if (tier1Candidates.length > 0) {
    const best = tier1Candidates[tier1Candidates.length - 1];
    diagnostics.selectedAmount = best.amount;
    diagnostics.failurePhase = null;
    diagnostics.failureReason = null;
    diagnostics.rejectedCandidates = tier1Candidates.filter(c => c !== best);

    return {
      success: true,
      amount: best.amount,
      label: best.label,
      sourceType: 'BILL',
      message: `Detected Final Payable Amount (${best.label}): ₹${best.amount.toFixed(2)}`,
      evidence: `Matched ${best.label}: ${best.lineText}`,
      diagnostics
    };
  }

  // 2. Tier 2: Validated Total
  if (tier2Candidates.length > 0) {
    const validTier2 = tier2Candidates.filter(c => !excludedValues.has(c.amount));
    if (validTier2.length > 0) {
      const best = validTier2[validTier2.length - 1];
      diagnostics.selectedAmount = best.amount;
      diagnostics.failurePhase = null;
      diagnostics.failureReason = null;
      diagnostics.rejectedCandidates = tier2Candidates.filter(c => c !== best);

      return {
        success: true,
        amount: best.amount,
        label: best.label,
        sourceType: 'BILL',
        message: `Detected Total Payable: ₹${best.amount.toFixed(2)}`,
        evidence: `Matched Total: ${best.lineText}`,
        diagnostics
      };
    }
  }

  // Ambiguous or missing payable total
  let failurePhase = 'AMBIGUOUS_CANDIDATES';
  let failureReason = 'Bill text was detected, but could not isolate a final payable total (only subtotals, taxes, or unlabelled line items were found).';

  if (tier1Candidates.length === 0 && tier2Candidates.length === 0) {
    if (excludedValues.size > 0) {
      failurePhase = 'ALL_CANDIDATES_REJECTED';
      failureReason = 'Numbers were detected, but all belonged to non-payable lines (such as Subtotal, GST, or Cash Tendered).';
    } else {
      failurePhase = 'NO_NUMERIC_TOKENS';
      failureReason = 'No numeric bill amounts were detected in the receipt frame.';
    }
  }

  diagnostics.failurePhase = failurePhase;
  diagnostics.failureReason = failureReason;
  diagnostics.rejectedCandidates = diagnostics.candidates;

  return {
    success: false,
    amount: null,
    label: null,
    sourceType: 'BILL',
    failurePhase,
    failureReason,
    message: 'Could not confidently identify the bill amount. Please capture a clearer image.',
    diagnostics
  };
}
