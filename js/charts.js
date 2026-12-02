/* Chart.js wrapper: turns chart specs into themed charts, data tables and PNG downloads. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;
  const esc = U.escapeHtml;

  const PALETTES = {
    vibrant: ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#14b8a6'],
    soft: ['#93c5fd', '#fcd34d', '#6ee7b7', '#fca5a5', '#c4b5fd', '#67e8f9', '#f9a8d4', '#bef264', '#fdba74', '#5eead4'],
  };
  const BUDGET_COLOR = '#94a3b8';
  const instances = new Set();

  if (window.Chart) {
    window.Chart.register({
      id: 'hbBackground',
      beforeDraw(chart, args, options) {
        if (!options || !options.color) return;
        const { ctx } = chart;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = options.color;
        ctx.fillRect(0, 0, chart.width, chart.height);
        ctx.restore();
      },
    });
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function theme() {
    const settings = HB.store.state.settings;
    return {
      text: cssVar('--text') || '#0f172a',
      muted: cssVar('--text-muted') || '#64748b',
      grid: cssVar('--chart-grid') || 'rgba(100,116,139,0.18)',
      surface: cssVar('--surface') || '#ffffff',
      accent: U.normalizeHex(settings.accent) || '#2563eb',
      font: cssVar('--font-family') || 'system-ui, sans-serif',
      fontSize: Math.round((settings.fontSize || 16) * 0.8),
      style: settings.chartStyle || 'vibrant',
      dark: HB.theme.mode() === 'dark',
    };
  }

  function styled(hex, t) {
    if (t.style === 'soft') return U.mixColors(hex, '#ffffff', 0.38);
    return hex;
  }

  // Shades of the accent color for the "Accent shades" chart style.
  function monoShade(t, index, total) {
    if (total <= 1) return t.accent;
    const pos = index / (total - 1);
    return pos < 0.5 ? U.mixColors(t.accent, '#000000', (0.5 - pos) * 0.7) : U.mixColors(t.accent, '#ffffff', (pos - 0.5) * 1.2);
  }

  function colorFor(kind, key, t, index, total) {
    if (t.style === 'mono') {
      if (kind === 'budget') return BUDGET_COLOR;
      return monoShade(t, index, total);
    }
    if (kind === 'player') {
      const p = HB.store.player(key);
      return styled((p && p.color) || '#64748b', t);
    }
    if (kind === 'category') return styled(HB.store.category(key).color, t);
    if (kind === 'year') {
      const pal = PALETTES[t.style] || PALETTES.vibrant;
      return pal[((Number(key) % pal.length) + pal.length) % pal.length];
    }
    if (kind === 'month') {
      const pal = PALETTES[t.style] || PALETTES.vibrant;
      return pal[index % pal.length];
    }
    if (kind === 'budget') return BUDGET_COLOR;
    if (kind === 'spent' || kind === 'total') return styled(t.accent, t);
    return (PALETTES[t.style] || PALETTES.vibrant)[index % 10];
  }

  function moneyTick(value) {
    return HB.fmt.moneyCompact(Math.round(value * 100));
  }

  function buildConfig(spec, result, { animate = false } = {}) {
    const t = theme();
    const isPie = spec.type === 'pie' || spec.type === 'doughnut';
    const isMoney = result.measure === 'spent';
    const scale = (v) => (v == null ? null : isMoney ? v / 100 : v);
    const radius = Math.min(parseInt(cssVar('--radius'), 10) || 6, 8);
    let datasets;

    if (isPie) {
      const s = result.series[0];
      const colors = result.keys.map((k, i) => colorFor(result.groupBy, k, t, i, result.keys.length));
      datasets = [
        {
          label: s.label,
          data: s.data.map(scale),
          backgroundColor: colors,
          borderColor: t.surface,
          borderWidth: 2,
          hoverOffset: 6,
        },
      ];
    } else {
      datasets = result.series.map((s, i) => {
        const color = colorFor(s.kind, s.key, t, i, result.series.length);
        const base = { label: s.label, data: s.data.map(scale) };
        if (spec.type === 'line') {
          const current = s.kind === 'year' && s.key === HB.calc.currentYear(HB.store.state);
          return {
            ...base,
            borderColor: color,
            backgroundColor: U.withAlpha(color, 0.15),
            pointBackgroundColor: color,
            borderWidth: current ? 3.5 : 2.25,
            pointRadius: result.labels.length > 24 ? 0 : 3,
            pointHoverRadius: 5,
            tension: 0.3,
            spanGaps: false,
            fill: result.series.length === 1 ? 'origin' : false,
          };
        }
        if (s.kind === 'budget') {
          return {
            ...base,
            backgroundColor: U.withAlpha(BUDGET_COLOR, t.dark ? 0.35 : 0.3),
            borderColor: BUDGET_COLOR,
            borderWidth: 1.5,
            borderRadius: radius,
            maxBarThickness: 56,
          };
        }
        return { ...base, backgroundColor: color, borderColor: color, borderWidth: 0, borderRadius: radius, maxBarThickness: 56 };
      });
    }

    const valueText = (v) => (v == null ? 'n/a' : isMoney ? HB.fmt.money(Math.round(v * 100)) : HB.fmt.number(v));
    const tooltip = {
      callbacks: {
        label(item) {
          const v = item.parsed && typeof item.parsed === 'object' ? (spec.type === 'hbar' ? item.parsed.x : item.parsed.y) : item.parsed;
          if (isPie) {
            const total = item.dataset.data.reduce((a, b) => a + (b || 0), 0);
            const pct = total ? ` (${HB.fmt.percent(v / total, 0)})` : '';
            return ` ${item.label}: ${valueText(v)}${pct}`;
          }
          return ` ${item.dataset.label}: ${valueText(v)}`;
        },
      },
    };
    if (!isPie && result.series.length > 1 && spec.type === 'stacked') {
      tooltip.callbacks.footer = (items) => {
        const sum = items.reduce((a, i) => a + ((spec.type === 'hbar' ? i.parsed.x : i.parsed.y) || 0), 0);
        return `Total: ${valueText(sum)}`;
      };
    }

    const valueAxis = {
      beginAtZero: true,
      grid: { color: t.grid },
      border: { display: false },
      ticks: { color: t.muted, callback: isMoney ? moneyTick : undefined, precision: isMoney ? undefined : 0, maxTicksLimit: 7 },
      stacked: spec.type === 'stacked',
    };
    const categoryAxis = { grid: { display: false }, border: { color: t.grid }, ticks: { color: t.muted, autoSkip: true, maxRotation: 0 }, stacked: spec.type === 'stacked' };

    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: animate && HB.theme.animationsEnabled() ? { duration: 550 } : false,
      color: t.muted,
      font: { family: t.font, size: t.fontSize },
      interaction: isPie ? undefined : { mode: 'index', intersect: false },
      plugins: {
        hbBackground: { color: t.surface },
        legend: {
          display: isPie || result.series.length > 1,
          position: 'bottom',
          labels: { color: t.text, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 14, font: { family: t.font, size: t.fontSize } },
        },
        tooltip: {
          ...tooltip,
          titleFont: { family: t.font, size: t.fontSize, weight: '600' },
          bodyFont: { family: t.font, size: t.fontSize },
          footerFont: { family: t.font, size: t.fontSize },
          padding: 10,
          boxPadding: 4,
          usePointStyle: true,
        },
      },
    };
    if (isPie) {
      if (spec.type === 'doughnut') options.cutout = '62%';
    } else if (spec.type === 'hbar') {
      options.indexAxis = 'y';
      options.scales = { x: valueAxis, y: categoryAxis };
    } else {
      options.scales = { x: categoryAxis, y: valueAxis };
    }

    return {
      type: isPie ? spec.type : spec.type === 'line' ? 'line' : 'bar',
      data: { labels: result.labels, datasets },
      options,
    };
  }

  function render(canvas, spec, result, opts = {}) {
    if (!window.Chart || !canvas) return null;
    const chart = new window.Chart(canvas, buildConfig(spec, result, opts));
    // Untracked charts (like the chart builder preview) survive page re-renders and are destroyed by their owner.
    if (opts.track !== false) instances.add(chart);
    return chart;
  }

  function destroyAll() {
    for (const chart of instances) chart.destroy();
    instances.clear();
  }

  function findChart(canvas) {
    return window.Chart ? window.Chart.getChart(canvas) : null;
  }

  function downloadPng(canvas, title) {
    const chart = findChart(canvas);
    if (!chart) return;
    const link = document.createElement('a');
    link.href = chart.toBase64Image('image/png', 1);
    link.download = `${(title || 'chart').replace(/[^\w\- ]+/g, '').trim() || 'chart'}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function tableHtml(result, { caption = '', cumulative = false } = {}) {
    const isMoney = result.measure === 'spent';
    const fmt = (v) => (v == null ? '<span class="muted">-</span>' : isMoney ? esc(HB.fmt.money(v)) : esc(HB.fmt.number(v)));
    const showTotal = result.series.length > 1 && !cumulative && !result.series.some((s) => s.kind === 'budget');
    const head = `<tr><th scope="col">${esc(caption || '')}</th>${result.series.map((s) => `<th scope="col" class="num">${esc(s.label)}</th>`).join('')}${
      showTotal ? '<th scope="col" class="num">Total</th>' : ''
    }</tr>`;
    const rows = result.labels
      .map((label, i) => {
        const cells = result.series.map((s) => `<td class="num">${fmt(s.data[i])}</td>`).join('');
        const total = showTotal ? result.series.reduce((a, s) => a + (s.data[i] || 0), 0) : null;
        return `<tr><th scope="row">${esc(label)}</th>${cells}${showTotal ? `<td class="num strong">${fmt(total)}</td>` : ''}</tr>`;
      })
      .join('');
    return `<div class="table-wrap"><table class="table compact"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  }

  HB.charts = { PALETTES, render, destroyAll, downloadPng, tableHtml, colorFor, theme };
})();
