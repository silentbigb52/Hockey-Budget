/* Settings page: appearance, general preferences, expense categories, and data (backup, restore, export, erase). */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const T = HB.theme;
  const esc = U.escapeHtml;

  const CHOICE_KEYS = ['theme', 'fontFamily', 'density', 'radius', 'chartStyle', 'currency', 'dateFormat'];
  const TOGGLE_KEYS = ['animations', 'showCents', 'backupReminder'];
  const THEME_ICONS = { system: 'monitor', light: 'sun', dark: 'moon' };
  const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
  const SECTIONS = [
    { id: 'set-appearance', label: 'Appearance' },
    { id: 'set-general', label: 'General' },
    { id: 'set-categories', label: 'Categories' },
    { id: 'set-data', label: 'Backup & data' },
  ];
  const reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ---------- Helpers ---------- */
  function localDate(timestamp) {
    const d = new Date(timestamp);
    return Number.isNaN(d.getTime()) ? null : U.toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function countsText(data) {
    return `${U.plural(data.players.length, 'player')}, ${U.plural(data.expenses.length, 'expense')}, ${U.plural(data.plans.length, 'payment plan')} and ${U.plural(
      (data.trips || []).length,
      'trip'
    )}`;
  }

  function isDefaultAppearance(settings) {
    const D = T.APPEARANCE_DEFAULTS;
    return Object.keys(D).every((key) => settings[key] === D[key]);
  }

  function nextCategoryColor() {
    const used = new Set(store.state.categories.map((c) => String(c.color).toLowerCase()));
    return store.PLAYER_COLORS.find((hex) => !used.has(hex)) || store.PLAYER_COLORS[store.state.categories.length % store.PLAYER_COLORS.length];
  }

  // Replacing or erasing everything makes remembered filters and selections on other pages meaningless.
  function resetViews(ctx) {
    ctx.year = calc.currentYear(store.state);
    ctx.views = {};
  }

  /* ---------- Markup helpers ---------- */
  function card({ id, iconName, title, sub = '', body, actions = '' }) {
    return `<section class="card settings-card" id="${id}" aria-labelledby="${id}-title"><div class="card-header"><div><h2 id="${id}-title" tabindex="-1">${ui.icon(
      iconName
    )}<span>${esc(title)}</span></h2>${sub ? `<p class="card-sub">${sub}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>${body}</section>`;
  }

  function section(title, desc, controls, cls = '') {
    return `<div class="settings-section${cls ? ` ${cls}` : ''}"><div class="desc"><h3>${esc(title)}</h3>${desc ? `<p>${desc}</p>` : ''}</div><div class="settings-controls">${controls}</div></div>`;
  }

  function radio({ group, key, value, checked, content, cls = '' }) {
    const id = `set-${group}-${value}`;
    return `<label${cls ? ` class="${cls}"` : ''}><input type="radio" id="${esc(id)}" name="set-${esc(group)}" value="${esc(value)}" data-change="set-choice" data-key="${esc(key)}"${
      checked ? ' checked' : ''
    }>${content}</label>`;
  }

  function segmented({ legend, group, key, list, current, decorate }) {
    const items = list.map((o) => radio({ group, key, value: o.id, checked: o.id === current, content: `${decorate ? decorate(o) : ''}<span>${esc(o.label)}</span>` })).join('');
    return `<fieldset><legend>${esc(legend)}</legend><div class="segmented">${items}</div></fieldset>`;
  }

  function toggle({ key, label, hint = '', checked }) {
    return `<label class="check"><input type="checkbox" id="set-${key}" data-change="set-toggle" data-key="${esc(key)}"${checked ? ' checked' : ''}><span>${esc(label)}${
      hint ? `<small>${hint}</small>` : ''
    }</span></label>`;
  }

  function miniPalette(style, accent) {
    let dots = '';
    for (let i = 0; i < 5; i += 1) dots += `<i style="background:${HB.charts.colorFor('month', null, { style, accent }, i, 5)}"></i>`;
    return `<span class="mini-palette" aria-hidden="true">${dots}</span>`;
  }

  /* ---------- Jump links ---------- */
  function jumpNav() {
    return `<nav class="settings-nav chips" aria-label="Settings sections">${SECTIONS.map(
      (s) => `<button type="button" class="chip" id="${s.id}-jump" data-action="set-jump" data-target="${s.id}">${esc(s.label)}</button>`
    ).join('')}</nav>`;
  }

  /* ---------- Appearance ---------- */
  function themeControls(s) {
    const options = T.THEMES.map((t) => {
      const preview =
        t.id === 'system'
          ? '<span class="theme-preview system" aria-hidden="true"></span>'
          : `<span class="theme-preview ${t.id}" aria-hidden="true"><span class="side"></span><span class="body"><i></i><i></i><i></i></span></span>`;
      return radio({
        group: 'theme',
        key: 'theme',
        value: t.id,
        checked: s.theme === t.id,
        cls: 'theme-option',
        content: `${preview}<span class="label-row">${ui.icon(THEME_ICONS[t.id] || 'sun')}<span>${esc(t.label)}</span></span>`,
      });
    }).join('');
    const note = s.theme === 'system' ? `<p class="hint">Your device is set to ${T.mode()} mode right now, so the app is too.</p>` : '';
    return `<fieldset><legend class="sr-only">Theme</legend><div class="theme-options">${options}</div></fieldset>${note}`;
  }

  function accentControls(s) {
    const accent = U.normalizeHex(s.accent) || T.APPEARANCE_DEFAULTS.accent;
    const preset = T.ACCENTS.find((a) => a.hex === accent);
    const swatches = T.ACCENTS.map(
      (a) =>
        `<button type="button" class="swatch" id="set-accent-${a.id}" data-action="set-accent" data-color="${a.hex}" style="--swatch:${a.hex};--swatch-fg:${U.readableTextOn(
          a.hex
        )}" aria-pressed="${a.hex === accent}" aria-label="${esc(a.label)}" title="${esc(a.label)}">${ui.icon('check')}</button>`
    ).join('');
    const custom = `<label class="custom-color${preset ? '' : ' is-active'}" title="Pick any color"><input type="color" id="set-accent-custom" value="${accent}" data-change="set-accent-custom"><span>Custom</span></label>`;
    const current = preset ? esc(preset.label) : `custom (${esc(accent)})`;
    return `<div class="swatches" role="group" aria-label="Accent color">${swatches}${custom}</div><p class="hint">Current color: ${current}. Buttons, links, highlights and charts use it.</p>`;
  }

  function textControls(s) {
    const size = s.fontSize;
    const font = ui.field({
      label: 'Font',
      name: 'fontFamily',
      type: 'select',
      id: 'set-font',
      value: s.fontFamily,
      options: ui.options(T.FONTS),
      extra: { 'data-change': 'set-choice', 'data-key': 'fontFamily' },
    });
    const range = `<div class="field"><label for="set-font-size">Text size</label><div class="range-row"><span class="range-end small" aria-hidden="true">A</span><input type="range" id="set-font-size" min="12" max="22" step="1" value="${size}" aria-valuetext="${size} pixels" data-input="set-font-size-preview" data-change="set-font-size"><span class="range-end large" aria-hidden="true">A</span><output id="set-font-size-out" for="set-font-size">${size}px</output></div><p class="hint">The default is ${
      T.APPEARANCE_DEFAULTS.fontSize
    }px.</p></div>`;
    const preview = `<div class="font-preview" aria-hidden="true"><div class="big">${esc(fmt.money(48500))} spent this season</div><div class="muted">Tournament fees, ice time and new skates, all in one place.</div></div>`;
    return font + range + preview;
  }

  function layoutControls(s) {
    return (
      segmented({ legend: 'Spacing', group: 'density', key: 'density', list: T.DENSITIES, current: s.density }) +
      segmented({
        legend: 'Corners',
        group: 'radius',
        key: 'radius',
        list: T.RADII,
        current: s.radius,
        decorate: (r) => `<span class="corner-sample" style="--r:${Number(r.px) || 0}px" aria-hidden="true"></span>`,
      })
    );
  }

  function chartControls(s) {
    const accent = U.normalizeHex(s.accent) || T.APPEARANCE_DEFAULTS.accent;
    const reduced = reducedMotion && reducedMotion.matches;
    return (
      segmented({
        legend: 'Chart colors',
        group: 'chart-style',
        key: 'chartStyle',
        list: store.CHART_STYLES,
        current: s.chartStyle,
        decorate: (o) => miniPalette(o.id, accent),
      }) +
      toggle({
        key: 'animations',
        label: 'Animations',
        hint: reduced ? 'Your device asks for reduced motion, so animations stay off even when this is on.' : 'Smooth transitions and animated charts.',
        checked: s.animations,
      })
    );
  }

  function appearanceCard(state) {
    const s = state.settings;
    const body =
      section('Theme', 'Light, dark, or follow your device setting automatically.', themeControls(s)) +
      section('Accent color', 'The main color used across the app.', accentControls(s)) +
      section('Text', 'Choose a font and make text larger or smaller everywhere.', textControls(s)) +
      section('Layout', 'How roomy the app feels and how rounded the corners are.', layoutControls(s)) +
      section('Charts & motion', 'Colors used in charts, and whether things animate.', chartControls(s));
    const reset = `<button type="button" class="btn small ghost" id="set-reset-appearance" data-action="set-reset-appearance">${ui.icon('reset')}<span>Reset to defaults</span></button>`;
    return card({ id: 'set-appearance', iconName: 'eye', title: 'Appearance', sub: 'Changes apply right away.', body, actions: reset });
  }

  /* ---------- General ---------- */
  function seasonHint(state) {
    const sm = state.settings.seasonStartMonth;
    const label = esc(calc.yearLabel(state, calc.currentYear(state)));
    if (sm === 1) return `Years run from January to December. This year is <strong>${label}</strong>.`;
    return `Seasons run from ${U.MONTHS_LONG[sm - 1]} to ${U.MONTHS_LONG[(sm + 10) % 12]}. The current season is <strong>${label}</strong>.`;
  }

  function generalCard(state) {
    const s = state.settings;
    const currencies = fmt.CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} - ${c.label}` }));
    if (!currencies.some((c) => c.value === s.currency)) currencies.unshift({ value: s.currency, label: s.currency });
    const months = U.MONTHS_LONG.map((m, i) => ({ value: i + 1, label: i === 0 ? `${m} (calendar year)` : m }));

    const name = ui.field({
      label: 'App name',
      name: 'appName',
      id: 'set-app-name',
      value: s.appName,
      hint: 'Shown in the sidebar and the browser tab.',
      extra: { maxlength: 40, autocomplete: 'off', spellcheck: 'false', 'data-input': 'set-app-name', 'data-change': 'set-app-name-done' },
    });

    const money =
      `<div class="form-grid">${ui.field({
        label: 'Currency',
        name: 'currency',
        type: 'select',
        id: 'set-currency',
        value: s.currency,
        options: currencies,
        extra: { 'data-change': 'set-choice', 'data-key': 'currency' },
      })}${ui.field({
        label: 'Date format',
        name: 'dateFormat',
        type: 'select',
        id: 'set-date-format',
        value: s.dateFormat,
        options: ui.options(fmt.DATE_FORMATS),
        extra: { 'data-change': 'set-choice', 'data-key': 'dateFormat' },
      })}</div>` +
      toggle({ key: 'showCents', label: 'Show cents', hint: 'Turn off to round amounts to whole numbers on screen. Exact amounts are always kept.', checked: s.showCents }) +
      `<p class="setting-preview">${ui.icon('eye')}<span>Preview: <strong>${esc(fmt.money(123450))}</strong> on <strong>${esc(fmt.date(U.todayISO()))}</strong></span></p>`;

    const season = ui.field({
      label: 'Season starts in',
      name: 'seasonStartMonth',
      type: 'select',
      id: 'set-season-start',
      value: s.seasonStartMonth,
      options: months,
      hint: seasonHint(state),
      extra: { 'data-change': 'set-season-start' },
    });

    const body =
      section('Name', 'Make the app your own.', name) +
      section('Money & dates', 'Changing the currency only changes the symbol. Amounts are not converted.', money) +
      section('Season', 'Budgets, the dashboard and year-over-year reports group expenses by season. Hockey seasons often start in August or September.', season);
    return card({ id: 'set-general', iconName: 'settings', title: 'General', body });
  }

  /* ---------- Categories ---------- */
  function categoriesCard(state) {
    const usage = new Map(state.categories.map((c) => [c.id, { expenses: 0, plans: 0, total: 0 }]));
    for (const e of state.expenses) {
      const u = usage.get(e.categoryId);
      if (u) {
        u.expenses += 1;
        u.total += e.amount;
      }
    }
    for (const p of state.plans) {
      const u = usage.get(p.categoryId);
      if (u) u.plans += 1;
    }
    const items = state.categories
      .map((c) => {
        const u = usage.get(c.id);
        const isOther = c.id === store.OTHER_ID;
        const parts = [];
        if (u.expenses) parts.push(`<span>${esc(U.plural(u.expenses, 'expense'))} · ${esc(fmt.money(u.total))}</span>`);
        if (u.plans) parts.push(`<span>${esc(U.plural(u.plans, 'payment plan'))}</span>`);
        if (!parts.length) parts.push('<span>Not used yet</span>');
        if (isOther) parts.push('<span>Expenses from deleted categories move here</span>');
        const del = isOther
          ? ''
          : `<button type="button" class="icon-btn" data-action="set-delete-category" data-id="${esc(c.id)}" aria-label="Delete ${esc(c.name)}" title="Delete">${ui.icon('trash')}</button>`;
        return `<li class="list-item"><span class="cat-icon" style="--cat:${esc(c.color)};--cat-fg:${U.readableTextOn(c.color)}" aria-hidden="true">${ui.icon(
          'tag'
        )}</span><div class="grow"><div class="title">${esc(c.name)}</div><div class="sub">${parts.join('')}</div></div><button type="button" class="icon-btn" data-action="set-edit-category" data-id="${esc(
          c.id
        )}" aria-label="Edit ${esc(c.name)}" title="Edit">${ui.icon('edit')}</button>${del}</li>`;
      })
      .join('');
    const add = `<button type="button" class="btn small" id="set-add-category" data-action="set-add-category">${ui.icon('plus')}<span>Add category</span></button>`;
    return card({
      id: 'set-categories',
      iconName: 'tag',
      title: 'Expense categories',
      sub: 'Rename, recolor or add categories to match how you track hockey costs.',
      body: `<ul class="list category-list">${items}</ul>`,
      actions: add,
    });
  }

  function categoryForm(existing) {
    const isNew = !existing;
    const isOther = !isNew && existing.id === store.OTHER_ID;
    const body = `<div class="form-grid">${ui.field({
      label: 'Name',
      name: 'name',
      value: isNew ? '' : existing.name,
      required: true,
      cls: 'full',
      hint: isOther ? 'Expenses from deleted categories move to this one.' : '',
      extra: { maxlength: 60, autocomplete: 'off' },
    })}${HB.forms.colorPicker('color', isNew ? nextCategoryColor() : existing.color)}</div>`;

    ui.modal({
      title: isNew ? 'Add category' : 'Edit category',
      size: 'sm',
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost', value: 'cancel' },
        { label: isNew ? 'Add category' : 'Save changes', kind: 'primary', submit: true },
      ],
      onOpen: (dialog, form) => HB.forms.wireColorPicker(form),
      onSubmit(form) {
        const v = ui.formValues(form);
        const name = String(v.name || '').trim().replace(/\s+/g, ' ');
        if (!name) {
          ui.setError(form, 'name', 'Enter a name.');
          return false;
        }
        const taken = store.state.categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase() && (isNew || c.id !== existing.id));
        if (taken) {
          ui.setError(form, 'name', 'There is already a category with this name.');
          return false;
        }
        if (isNew) {
          store.addCategory({ name, color: v.color });
          ui.toast(`Added the ${name} category`);
        } else {
          store.updateCategory(existing.id, { name, color: v.color });
          ui.toast('Category saved');
        }
        return true;
      },
    });
  }

  async function deleteCategory(id) {
    const state = store.state;
    const category = state.categories.find((c) => c.id === id);
    if (!category || id === store.OTHER_ID) return;
    const usage = store.usageOfCategory(id);
    const other = store.category(store.OTHER_ID).name;
    const moving = [];
    if (usage.expenses) moving.push(U.plural(usage.expenses, 'expense'));
    if (usage.plans) moving.push(U.plural(usage.plans, 'payment plan'));
    const charts = state.charts.filter((c) => c.categoryIds.includes(id)).length;
    const message = `<p>Delete the <strong>${esc(category.name)}</strong> category?</p>${
      moving.length ? `<p>${esc(moving.join(' and '))} will move to <strong>${esc(other)}</strong>. Nothing else is deleted.</p>` : '<p>No expenses or payment plans use it.</p>'
    }${charts ? `<p class="muted">${esc(U.plural(charts, 'saved chart'))} filtered by this category will drop that filter.</p>` : ''}`;
    const answer = await ui.confirm({ title: 'Delete category?', message, confirmLabel: 'Delete category', danger: true });
    if (!answer) return;
    const undo = store.checkpoint();
    store.deleteCategory(id);
    ui.toast(`Deleted the ${category.name} category`, { action: { label: 'Undo', run: undo } });
  }

  /* ---------- Data ---------- */
  function dataCard(state) {
    const s = state.settings;
    const lastBackup = s.lastBackupAt ? localDate(s.lastBackupAt) : null;
    const size = formatBytes(JSON.stringify(state).length);
    const storage = store.storageOk
      ? `<p class="storage-line">${ui.icon('shield')}<span>Everything is saved automatically in this browser (about ${esc(size)}).</span></p>`
      : `<p class="storage-line danger">${ui.icon('alert')}<span><strong>Changes can't be saved in this browser right now.</strong> Download a backup so you don't lose your data.</span></p>`;
    const stats = `<ul class="data-stats">${[
      U.plural(state.players.length, 'player'),
      U.plural(state.expenses.length, 'expense'),
      U.plural(state.plans.length, 'payment plan'),
      U.plural(state.trips.length, 'trip'),
      U.plural(state.categories.length, 'category', 'categories'),
      U.plural(state.charts.length, 'saved chart'),
    ]
      .map((t) => `<li>${esc(t)}</li>`)
      .join('')}</ul>`;
    const last = lastBackup
      ? `Last backup downloaded ${esc(fmt.date(lastBackup))} (${esc(fmt.relativeDays(lastBackup))}).`
      : 'You haven’t downloaded a backup yet.';

    const backup =
      `${storage}${stats}<p class="hint">${last}</p><div class="backup-actions"><button type="button" class="btn primary" id="set-backup" data-action="backup">${ui.icon(
        'download'
      )}<span>Download backup</span></button><button type="button" class="btn" id="set-restore" data-action="set-restore">${ui.icon(
        'upload'
      )}<span>Restore from backup</span></button><input type="file" id="set-restore-file" accept=".json,application/json" data-change="set-restore-file" hidden></div>` +
      toggle({ key: 'backupReminder', label: 'Remind me to back up', hint: 'Shows a reminder on the dashboard when your last backup is more than 30 days old.', checked: s.backupReminder });

    const exportCsv = `<div class="backup-actions"><button type="button" class="btn" id="set-export-csv" data-action="set-export-csv"${state.expenses.length ? '' : ' disabled'}>${ui.icon(
      'table'
    )}<span>Export all expenses (CSV)</span></button></div>${state.expenses.length ? '' : '<p class="hint">Add an expense to enable the export.</p>'}`;

    const sample = `<div class="backup-actions"><button type="button" class="btn" id="set-load-sample" data-action="load-sample">${ui.icon('play')}<span>${
      state.meta.sample ? 'Reload sample data' : 'Load sample data'
    }</span></button>${
      state.meta.sample ? `<button type="button" class="btn ghost" id="set-clear-sample" data-action="clear-sample">${ui.icon('trash')}<span>Remove sample data</span></button>` : ''
    }</div>`;

    const erase = `<div class="backup-actions"><button type="button" class="btn danger" id="set-erase" data-action="set-erase">${ui.icon('trash')}<span>Erase all data</span></button></div>`;

    const body =
      section(
        'Backup & restore',
        'Your data lives only in this browser. Download a backup file now and then, especially before clearing your browser data or switching computers.',
        backup
      ) +
      section('Export to a spreadsheet', 'Download every expense as a CSV file for Excel, Numbers or Google Sheets.', exportCsv) +
      section('Sample data', 'Try the app with made-up players, budgets, expenses, payment plans and trips. This replaces what is here now, and you can undo it.', sample) +
      section(
        'Erase all data',
        'Permanently remove players, budgets, expenses, payment plans, trips, categories and charts from this browser.',
        erase,
        'danger-zone'
      );
    return card({ id: 'set-data', iconName: 'shield', title: 'Backup & data', body });
  }

  function aboutCard() {
    const chartVersion = window.Chart && window.Chart.version ? ` ${window.Chart.version}` : '';
    return card({
      id: 'set-about',
      iconName: 'info',
      title: 'About',
      body: `<div class="about"><p>This app runs entirely in your browser. Your data stays on this device and is never sent anywhere.</p><p class="muted">Backup format version ${esc(
        store.SCHEMA_VERSION
      )} · Charts by Chart.js${esc(chartVersion)} (MIT license)</p></div>`,
    });
  }

  /* ---------- Actions ---------- */
  function resetAppearance() {
    if (isDefaultAppearance(store.state.settings)) {
      ui.toast('Appearance is already using the default settings.', { type: 'info' });
      return;
    }
    const undo = store.checkpoint();
    store.updateSettings({ ...T.APPEARANCE_DEFAULTS });
    ui.toast('Appearance reset to the defaults', { action: { label: 'Undo', run: undo } });
  }

  function exportAllCsv() {
    const state = store.state;
    if (!state.expenses.length) {
      ui.toast('There are no expenses to export yet.', { type: 'info' });
      return;
    }
    const list = [...state.expenses].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
    const rows = [['Date', 'Player', 'Category', 'Description', 'Notes', `Amount (${state.settings.currency})`, 'Payment plan', 'Season']];
    for (const e of list) {
      const player = store.player(e.playerId);
      const plan = e.planId ? store.plan(e.planId) : null;
      rows.push([
        e.date,
        player ? player.name : '',
        store.category(e.categoryId).name,
        e.description,
        e.notes,
        e.amount / 100,
        plan ? `${plan.description}${e.planSeq ? ` (payment ${e.planSeq})` : ''}` : '',
        calc.yearLabel(state, calc.yearOf(state, e.date)),
      ]);
    }
    U.downloadFile(`hockey-expenses-all-${U.todayISO()}.csv`, U.toCSV(rows), 'text/csv;charset=utf-8');
    ui.toast(`Exported ${U.plural(list.length, 'expense')} to a CSV file`);
  }

  async function restoreFromFile(input, ctx) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      ui.toast('That file is too large to be a backup from this app.', { type: 'error' });
      return;
    }
    let text;
    try {
      text = await file.text();
    } catch (err) {
      ui.toast("That file couldn't be read. Try choosing it again.", { type: 'error' });
      return;
    }
    const result = store.parseBackup(text);
    if (!result.ok) {
      ui.toast(result.error, { type: 'error' });
      return;
    }
    const made = result.exportedAt ? localDate(result.exportedAt) : null;
    const message = `<p>Replace everything here with the backup${made ? ` from <strong>${esc(fmt.date(made))}</strong>` : ''}?</p><dl class="restore-compare"><dt>In the backup</dt><dd>${esc(
      countsText(result.state)
    )}</dd><dt>In the app now</dt><dd>${esc(countsText(store.state))}</dd></dl><p class="muted">Your current data and settings will be replaced. You can undo this right after.</p>`;
    const answer = await ui.confirm({ title: 'Restore from backup?', message, confirmLabel: 'Restore backup', danger: true });
    if (!answer) return;
    const undo = store.checkpoint();
    const posted = store.restore(result.state);
    resetViews(ctx);
    const extra = posted ? ` ${U.plural(posted, 'scheduled payment')} came due and ${posted === 1 ? 'was' : 'were'} recorded.` : '';
    ui.toast(`Backup restored.${extra}`, { action: { label: 'Undo', run: undo }, duration: 10000 });
  }

  async function eraseEverything(ctx) {
    const state = store.state;
    const what = store.isEmpty()
      ? '<p>There are no players, expenses or trips yet. Erasing resets categories and saved charts to the defaults.</p>'
      : `<p>This permanently removes ${esc(countsText(state))} from this browser, and resets categories and saved charts to the defaults.</p>`;
    const answer = await ui.confirm({
      title: 'Erase all data?',
      message: `${what}<p class="muted">Download a backup first if you might want this data later.</p>`,
      confirmLabel: 'Erase everything',
      danger: true,
      checkbox: { label: 'Also reset settings', checked: false, hint: 'Appearance, app name, currency, date format and season start go back to the defaults.' },
    });
    if (!answer) return;
    const undo = store.checkpoint();
    if (answer.checked) store.restore(store.defaultState());
    else store.eraseAll();
    resetViews(ctx);
    ui.toast(answer.checked ? 'All data and settings erased' : 'All data erased', { action: { label: 'Undo', run: undo }, duration: 10000 });
  }

  const actions = {
    'set-jump'(target) {
      const panel = document.getElementById(target.dataset.target);
      if (!panel) return;
      panel.scrollIntoView({ behavior: T.animationsEnabled() ? 'smooth' : 'auto', block: 'start' });
      const heading = panel.querySelector('h2');
      if (heading) heading.focus({ preventScroll: true });
    },
    'set-accent'(target) {
      const color = U.normalizeHex(target.dataset.color);
      if (color && color !== store.state.settings.accent) store.updateSettings({ accent: color });
    },
    'set-reset-appearance': resetAppearance,
    'set-add-category': () => categoryForm(),
    'set-edit-category'(target) {
      const category = store.state.categories.find((c) => c.id === target.dataset.id);
      if (category) categoryForm(category);
    },
    'set-delete-category': (target) => deleteCategory(target.dataset.id),
    'set-restore'() {
      const input = document.getElementById('set-restore-file');
      if (input) input.click();
    },
    'set-export-csv': exportAllCsv,
    'set-erase': (target, event, ctx) => eraseEverything(ctx),
  };

  const changes = {
    'set-choice'(target) {
      const key = target.dataset.key;
      if (!CHOICE_KEYS.includes(key) || (target.type === 'radio' && !target.checked)) return;
      if (store.state.settings[key] !== target.value) store.updateSettings({ [key]: target.value });
    },
    'set-toggle'(target) {
      const key = target.dataset.key;
      if (TOGGLE_KEYS.includes(key)) store.updateSettings({ [key]: target.checked });
    },
    'set-accent-custom'(target) {
      const color = U.normalizeHex(target.value);
      if (color && color !== store.state.settings.accent) store.updateSettings({ accent: color });
    },
    'set-font-size'(target) {
      const size = Number(target.value);
      if (size === store.state.settings.fontSize) T.apply(store.state.settings);
      else store.updateSettings({ fontSize: size });
    },
    'set-season-start'(target, event, ctx) {
      const month = Number(target.value);
      if (!(month >= 1 && month <= 12) || month === store.state.settings.seasonStartMonth) return;
      store.updateSettings({ seasonStartMonth: month });
      if (ctx.views) delete ctx.views.years;
      const state = store.state;
      const label = calc.yearLabel(state, calc.currentYear(state));
      ui.toast(month === 1 ? `Years now follow the calendar. This year is ${label}.` : `Seasons now start in ${U.MONTHS_LONG[month - 1]}. This season is ${label}.`);
    },
    // Saved while typing; if the field is left empty, show the name that is actually in use.
    'set-app-name-done'(target) {
      if (!target.value.trim()) target.value = store.state.settings.appName;
    },
    'set-restore-file': (target, event, ctx) => restoreFromFile(target, ctx),
  };

  const inputs = {
    // Live preview while dragging; the setting is saved on "change".
    'set-font-size-preview'(target) {
      const size = Number(target.value);
      T.apply({ ...store.state.settings, fontSize: size });
      target.setAttribute('aria-valuetext', `${size} pixels`);
      const out = document.getElementById('set-font-size-out');
      if (out) out.textContent = `${size}px`;
    },
    'set-app-name'(target, event) {
      if (event && event.isComposing) return;
      store.updateSettings({ appName: target.value }, { silent: true });
    },
  };

  function render(state) {
    return jumpNav() + appearanceCard(state) + generalCard(state) + categoriesCard(state) + dataCard(state) + aboutCard();
  }

  HB.pages = HB.pages || {};
  HB.pages.settings = { title: 'Settings', render, actions, changes, inputs };
})();
