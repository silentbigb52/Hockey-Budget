/* Hockey Budget Tracker - shared helpers: dates, seasons, money, colors, formatting. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});

  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const pad2 = (n) => String(n).padStart(2, '0');

  let counter = 0;
  function uid(prefix = 'id') {
    counter = (counter + 1) % 1296;
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
  }

  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
  }

  /* ---------- Dates (local calendar dates stored as YYYY-MM-DD) ---------- */
  function toISO(y, m, d) {
    return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
  }
  function parseISO(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
    return match ? { y: +match[1], m: +match[2], d: +match[3] } : null;
  }
  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  function isValidISO(iso) {
    const p = parseISO(iso);
    return !!p && p.y >= 1900 && p.y <= 2999 && p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= daysInMonth(p.y, p.m);
  }
  function todayISO() {
    const d = new Date();
    return toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function addDays(iso, days) {
    const p = parseISO(iso);
    const t = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
    return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  // Adds months, keeping the anchor day where possible (Jan 31 -> Feb 28 -> Mar 31).
  function addMonths(iso, months, anchorDay) {
    const p = parseISO(iso);
    const total = p.y * 12 + (p.m - 1) + months;
    const y = Math.floor(total / 12);
    const m = total - y * 12 + 1;
    return toISO(y, m, Math.min(anchorDay || p.d, daysInMonth(y, m)));
  }
  function daysBetween(fromIso, toIso) {
    const a = parseISO(fromIso);
    const b = parseISO(toIso);
    return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
  }

  /* ---------- Years / seasons ----------
   * A "year" is either a calendar year (startMonth = 1) or a season that starts in startMonth.
   * It is identified by the calendar year it starts in (Sep 2025 - Aug 2026 => 2025). */
  function periodOf(iso, startMonth = 1) {
    const p = parseISO(iso);
    if (!p) return null;
    return p.m >= startMonth ? p.y : p.y - 1;
  }
  function periodLabel(year, startMonth = 1) {
    if (startMonth === 1) return String(year);
    return `${year}-${pad2((((year + 1) % 100) + 100) % 100)}`;
  }
  function periodStart(year, startMonth = 1) {
    return toISO(year, startMonth, 1);
  }
  function periodEnd(year, startMonth = 1) {
    return addDays(periodStart(year + 1, startMonth), -1);
  }
  function periodMonthIndex(iso, startMonth = 1) {
    const p = parseISO(iso);
    return (p.m - startMonth + 12) % 12;
  }
  // Month numbers (1-12) in the order they occur within a year/season.
  function periodMonths(startMonth = 1) {
    return Array.from({ length: 12 }, (_, i) => ((startMonth - 1 + i) % 12) + 1);
  }

  /* ---------- Money (stored as integer cents) ---------- */
  // Accepts "1,234.56", "$1234.5", "1.234,56", "(25)" or "-25". Returns NaN when invalid.
  function parseMoney(input) {
    if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : NaN;
    let s = String(input ?? '').replace(/\s/g, '');
    if (!s) return NaN;
    let negative = false;
    if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1);
    }
    if (s.includes('-')) {
      negative = !negative;
      s = s.replace(/-/g, '');
    }
    if (/[^0-9.,$€£¥₹a-zA-Z]/.test(s)) return NaN;
    s = s.replace(/[^0-9.,]/g, '');
    if (!/\d/.test(s)) return NaN;
    const sepIndex = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    let whole = s;
    let fraction = '';
    // The last separator is a decimal point only when followed by 0-2 digits; otherwise it groups thousands.
    if (sepIndex > -1 && s.length - sepIndex - 1 <= 2) {
      whole = s.slice(0, sepIndex);
      fraction = s.slice(sepIndex + 1);
    }
    whole = whole.replace(/[.,]/g, '');
    if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return NaN;
    const cents = Number(whole || '0') * 100 + Number((fraction + '00').slice(0, 2));
    if (!Number.isSafeInteger(cents)) return NaN;
    return negative ? -cents : cents;
  }
  // Plain editable value for inputs, e.g. 123456 -> "1234.56", 5000 -> "50".
  function centsToInput(cents) {
    if (cents == null || !Number.isFinite(cents)) return '';
    const negative = cents < 0;
    const abs = Math.abs(Math.round(cents));
    const whole = Math.floor(abs / 100);
    const frac = abs % 100;
    return `${negative ? '-' : ''}${whole}${frac ? '.' + pad2(frac) : ''}`;
  }
  // Splits a total into n integer parts that add back up to the total exactly.
  function splitCents(total, n) {
    const base = Math.trunc(total / n);
    let remainder = total - base * n;
    const step = remainder >= 0 ? 1 : -1;
    return Array.from({ length: n }, () => {
      if (remainder !== 0) {
        remainder -= step;
        return base + step;
      }
      return base;
    });
  }

  /* ---------- Colors ---------- */
  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    let h = value.trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(h)) h = '#' + h.slice(1).split('').map((c) => c + c).join('');
    return /^#[0-9a-f]{6}$/.test(h) ? h : null;
  }
  function hexToRgb(hex) {
    const h = normalizeHex(hex) || '#000000';
    return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) };
  }
  function rgbToHex({ r, g, b }) {
    const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${c(r)}${c(g)}${c(b)}`;
  }
  function mixColors(hexA, hexB, weightB) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const w = Math.max(0, Math.min(1, weightB));
    return rgbToHex({ r: a.r + (b.r - a.r) * w, g: a.g + (b.g - a.g) * w, b: a.b + (b.b - a.b) * w });
  }
  function withAlpha(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function contrastRatio(hexA, hexB) {
    const la = luminance(hexA);
    const lb = luminance(hexB);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function readableTextOn(hex) {
    return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#111827') ? '#ffffff' : '#111827';
  }

  /* ---------- Misc ---------- */
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }
  function sumBy(list, fn) {
    let total = 0;
    for (const item of list) total += fn(item);
    return total;
  }
  function debounce(fn, ms) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }
  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }
  function plural(n, singular, pluralForm) {
    return `${n} ${n === 1 ? singular : pluralForm || singular + 's'}`;
  }
  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  function compareText(a, b) {
    return String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
  }
  function downloadFile(filename, content, mime = 'text/plain') {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function csvCell(value) {
    if (value == null) return '';
    let s = String(value);
    // Keep spreadsheet apps from treating text such as "=SUM(...)" as a formula.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function toCSV(rows) {
    return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  }
  // Small deterministic PRNG used for sample data.
  function seededRandom(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  HB.utils = {
    MONTHS_SHORT,
    MONTHS_LONG,
    pad2,
    uid,
    escapeHtml,
    toISO,
    parseISO,
    daysInMonth,
    isValidISO,
    todayISO,
    addDays,
    addMonths,
    daysBetween,
    periodOf,
    periodLabel,
    periodStart,
    periodEnd,
    periodMonthIndex,
    periodMonths,
    parseMoney,
    centsToInput,
    splitCents,
    normalizeHex,
    hexToRgb,
    rgbToHex,
    mixColors,
    withAlpha,
    luminance,
    contrastRatio,
    readableTextOn,
    clamp,
    sumBy,
    debounce,
    deepClone,
    plural,
    initials,
    compareText,
    downloadFile,
    csvCell,
    toCSV,
    seededRandom,
  };

  /* ---------- Display formatting (driven by Settings) ---------- */
  const CURRENCIES = [
    { code: 'USD', label: 'US dollar ($)' },
    { code: 'CAD', label: 'Canadian dollar ($)' },
    { code: 'EUR', label: 'Euro (€)' },
    { code: 'GBP', label: 'British pound (£)' },
    { code: 'SEK', label: 'Swedish krona (kr)' },
    { code: 'NOK', label: 'Norwegian krone (kr)' },
    { code: 'DKK', label: 'Danish krone (kr)' },
    { code: 'CHF', label: 'Swiss franc (CHF)' },
    { code: 'CZK', label: 'Czech koruna (Kč)' },
    { code: 'AUD', label: 'Australian dollar ($)' },
    { code: 'NZD', label: 'New Zealand dollar ($)' },
    { code: 'JPY', label: 'Japanese yen (¥)' },
  ];
  const DATE_FORMATS = [
    { id: 'auto', label: 'Automatic (e.g. Nov 24, 2026)' },
    { id: 'mdy', label: 'MM/DD/YYYY' },
    { id: 'dmy', label: 'DD/MM/YYYY' },
    { id: 'ymd', label: 'YYYY-MM-DD' },
    { id: 'dmy-text', label: 'DD Mon YYYY (24 Nov 2026)' },
  ];

  const fmtState = { currency: 'USD', showCents: true, dateFormat: 'auto' };
  const cache = new Map();

  function numberFormat(key, options) {
    if (!cache.has(key)) {
      let nf;
      try {
        nf = new Intl.NumberFormat(undefined, options);
      } catch (err) {
        nf = new Intl.NumberFormat(undefined, { ...options, currency: 'USD', currencyDisplay: 'symbol' });
      }
      cache.set(key, nf);
    }
    return cache.get(key);
  }

  function moneyFormatter(decimals) {
    return numberFormat(`money:${fmtState.currency}:${decimals}`, {
      style: 'currency',
      currency: fmtState.currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  HB.fmt = {
    CURRENCIES,
    DATE_FORMATS,
    configure(settings) {
      fmtState.currency = (settings && settings.currency) || 'USD';
      fmtState.showCents = !settings || settings.showCents !== false;
      fmtState.dateFormat = (settings && settings.dateFormat) || 'auto';
      cache.clear();
    },
    money(cents, { cents: forceCents } = {}) {
      const value = (Number(cents) || 0) / 100;
      const decimals = forceCents || fmtState.showCents ? 2 : 0;
      return moneyFormatter(decimals).format(value);
    },
    moneyCompact(cents) {
      const value = (Number(cents) || 0) / 100;
      if (Math.abs(value) < 1000) return moneyFormatter(0).format(value);
      return numberFormat(`compact:${fmtState.currency}`, {
        style: 'currency',
        currency: fmtState.currency,
        currencyDisplay: 'narrowSymbol',
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(value);
    },
    currencySymbol() {
      const parts = moneyFormatter(0).formatToParts(0);
      const symbol = parts.find((p) => p.type === 'currency');
      return symbol ? symbol.value : '$';
    },
    number(n) {
      return numberFormat('number', { maximumFractionDigits: 0 }).format(n);
    },
    percent(ratio, digits = 0) {
      if (ratio == null || !Number.isFinite(ratio)) return '-';
      return numberFormat(`pct:${digits}`, { style: 'percent', maximumFractionDigits: digits, minimumFractionDigits: digits }).format(ratio);
    },
    date(iso) {
      const p = parseISO(iso);
      if (!p) return '';
      switch (fmtState.dateFormat) {
        case 'mdy':
          return `${pad2(p.m)}/${pad2(p.d)}/${p.y}`;
        case 'dmy':
          return `${pad2(p.d)}/${pad2(p.m)}/${p.y}`;
        case 'ymd':
          return iso;
        case 'dmy-text':
          return `${p.d} ${MONTHS_SHORT[p.m - 1]} ${p.y}`;
        default:
          return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
            new Date(Date.UTC(p.y, p.m - 1, p.d))
          );
      }
    },
    dateShort(iso) {
      const p = parseISO(iso);
      if (!p) return '';
      switch (fmtState.dateFormat) {
        case 'mdy':
          return `${pad2(p.m)}/${pad2(p.d)}`;
        case 'dmy':
          return `${pad2(p.d)}/${pad2(p.m)}`;
        case 'ymd':
          return `${pad2(p.m)}-${pad2(p.d)}`;
        case 'dmy-text':
          return `${p.d} ${MONTHS_SHORT[p.m - 1]}`;
        default:
          return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
            new Date(Date.UTC(p.y, p.m - 1, p.d))
          );
      }
    },
    relativeDays(iso, today = todayISO()) {
      const diff = daysBetween(today, iso);
      if (diff === 0) return 'today';
      if (diff === 1) return 'tomorrow';
      if (diff === -1) return 'yesterday';
      if (diff > 1) return `in ${diff} days`;
      return `${-diff} days ago`;
    },
  };
})();
