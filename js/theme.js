/* Applies appearance settings (theme, accent, font, size, density, corners, motion) to the page.
 * Loaded in <head> so the saved theme is applied before the first paint. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;

  const STORAGE_KEY = 'hockeyBudgetTracker.v1';

  const FONTS = [
    { id: 'system', label: 'System default', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
    { id: 'segoe', label: 'Segoe UI', stack: '"Segoe UI", system-ui, sans-serif' },
    { id: 'bahnschrift', label: 'Bahnschrift (sporty)', stack: 'Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif' },
    { id: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
    { id: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
    { id: 'tahoma', label: 'Tahoma', stack: 'Tahoma, Verdana, sans-serif' },
    { id: 'trebuchet', label: 'Trebuchet MS', stack: '"Trebuchet MS", "Lucida Grande", sans-serif' },
    { id: 'calibri', label: 'Calibri', stack: 'Calibri, Carlito, "Segoe UI", sans-serif' },
    { id: 'georgia', label: 'Georgia (serif)', stack: 'Georgia, "Times New Roman", serif' },
    { id: 'cambria', label: 'Cambria (serif)', stack: 'Cambria, Georgia, serif' },
    { id: 'consolas', label: 'Consolas (monospace)', stack: 'Consolas, "Cascadia Mono", "Courier New", monospace' },
    { id: 'comic', label: 'Comic Sans MS', stack: '"Comic Sans MS", "Comic Neue", cursive' },
  ];

  const ACCENTS = [
    { id: 'royal', label: 'Royal blue', hex: '#2563eb' },
    { id: 'ice', label: 'Ice blue', hex: '#0284c7' },
    { id: 'red', label: 'Goal-light red', hex: '#dc2626' },
    { id: 'green', label: 'Forest green', hex: '#15803d' },
    { id: 'teal', label: 'Teal', hex: '#0f766e' },
    { id: 'purple', label: 'Purple', hex: '#7c3aed' },
    { id: 'orange', label: 'Orange', hex: '#ea580c' },
    { id: 'gold', label: 'Gold', hex: '#ca8a04' },
    { id: 'pink', label: 'Pink', hex: '#db2777' },
    { id: 'navy', label: 'Navy', hex: '#1e3a8a' },
    { id: 'slate', label: 'Slate', hex: '#334155' },
  ];

  const RADII = [
    { id: 'square', label: 'Square', px: 2 },
    { id: 'soft', label: 'Soft', px: 6 },
    { id: 'rounded', label: 'Rounded', px: 12 },
    { id: 'round', label: 'Extra round', px: 18 },
  ];

  const DENSITIES = [
    { id: 'compact', label: 'Compact' },
    { id: 'comfortable', label: 'Comfortable' },
    { id: 'spacious', label: 'Spacious' },
  ];

  const THEMES = [
    { id: 'system', label: 'Match system' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];

  const APPEARANCE_DEFAULTS = {
    theme: 'system',
    accent: '#2563eb',
    fontFamily: 'system',
    fontSize: 16,
    density: 'comfortable',
    radius: 'rounded',
    chartStyle: 'vibrant',
    animations: true,
  };

  // Surface colors used to keep accent-colored text readable in each mode.
  const SURFACES = { light: '#ffffff', dark: '#172033' };

  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let current = { ...APPEARANCE_DEFAULTS };

  function resolveMode(theme) {
    if (theme === 'light' || theme === 'dark') return theme;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }

  // Lighten/darken the accent until text drawn in it is readable on the surface.
  function readableAccent(accent, mode) {
    const surface = SURFACES[mode];
    const target = mode === 'dark' ? '#ffffff' : '#000000';
    let color = accent;
    for (let i = 1; i <= 10 && U.contrastRatio(color, surface) < 4.5; i++) {
      color = U.mixColors(accent, target, i * 0.1);
    }
    return color;
  }

  function apply(settings) {
    current = { ...APPEARANCE_DEFAULTS, ...(settings || {}) };
    const root = document.documentElement;
    const mode = resolveMode(current.theme);
    const accent = U.normalizeHex(current.accent) || APPEARANCE_DEFAULTS.accent;
    const font = FONTS.find((f) => f.id === current.fontFamily) || FONTS[0];
    const radius = RADII.find((r) => r.id === current.radius) || RADII[2];
    const size = U.clamp(Number(current.fontSize) || 16, 12, 22);

    root.dataset.theme = mode;
    root.dataset.density = DENSITIES.some((d) => d.id === current.density) ? current.density : 'comfortable';
    root.dataset.motion = current.animations === false ? 'off' : 'on';
    root.style.colorScheme = mode;

    const style = root.style;
    style.setProperty('--font-family', font.stack);
    style.setProperty('--font-size', size + 'px');
    style.setProperty('--radius', radius.px + 'px');
    style.setProperty('--radius-sm', Math.max(2, Math.round(radius.px * 0.6)) + 'px');
    style.setProperty('--radius-lg', Math.round(radius.px * 1.35) + 'px');
    style.setProperty('--accent', accent);
    style.setProperty('--accent-hover', U.mixColors(accent, mode === 'dark' ? '#ffffff' : '#000000', 0.14));
    style.setProperty('--accent-contrast', U.readableTextOn(accent));
    style.setProperty('--accent-text', readableAccent(accent, mode));
    style.setProperty('--accent-soft', U.withAlpha(accent, mode === 'dark' ? 0.22 : 0.12));
    style.setProperty('--accent-softer', U.withAlpha(accent, mode === 'dark' ? 0.12 : 0.06));
    style.setProperty('--accent-ring', U.withAlpha(accent, 0.45));

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#0d1424' : accent);
    return mode;
  }

  function readSavedSettings() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const data = parsed && parsed.data && parsed.app ? parsed.data : parsed;
      return data && data.settings ? data.settings : null;
    } catch (err) {
      return null;
    }
  }

  function animationsEnabled() {
    if (current.animations === false) return false;
    return !(reducedMotionQuery && reducedMotionQuery.matches);
  }

  if (darkQuery) {
    const onSystemChange = () => {
      if (current.theme === 'system') {
        apply(current);
        document.dispatchEvent(new CustomEvent('hb:themechange'));
      }
    };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onSystemChange);
    else if (darkQuery.addListener) darkQuery.addListener(onSystemChange);
  }

  HB.theme = {
    STORAGE_KEY,
    FONTS,
    ACCENTS,
    RADII,
    DENSITIES,
    THEMES,
    APPEARANCE_DEFAULTS,
    apply,
    resolveMode,
    mode: () => resolveMode(current.theme),
    animationsEnabled,
  };

  apply(readSavedSettings());
})();
