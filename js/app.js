/* App shell: routing, navigation, top bar, banners, rendering and app-wide actions. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const forms = HB.forms;
  const esc = U.escapeHtml;

  const NAV = [
    { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'dashboard' },
    { id: 'players', label: 'Players & budgets', short: 'Players', icon: 'players' },
    { id: 'expenses', label: 'Expenses', icon: 'expenses' },
    { id: 'plans', label: 'Payment plans', short: 'Plans', icon: 'plans' },
    { id: 'years', label: 'Year over year', short: 'Years', icon: 'years' },
    { id: 'travel', label: 'Travel', icon: 'travel' },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];
  const DAY_MS = 86400000;
  const BACKUP_REMINDER_DAYS = 30;
  const POST_INTERVAL_MS = 30 * 60 * 1000;

  const ctx = { route: null, params: {}, year: null, views: {}, renderedRoute: null };
  const el = {
    app: document.querySelector('.app'),
    nav: document.getElementById('nav'),
    bottomNav: document.getElementById('bottom-nav'),
    topbar: document.getElementById('topbar'),
    main: document.getElementById('main'),
    brandName: document.getElementById('brand-name'),
    brandLogo: document.getElementById('brand-logo'),
    footer: document.getElementById('sidebar-footer'),
  };

  /* ---------- Per-page view state (filters, selections, ...) ---------- */
  function view(route, defaults = {}) {
    if (!ctx.views[route]) ctx.views[route] = U.deepClone(defaults);
    return ctx.views[route];
  }

  /* ---------- Year selection ---------- */
  function yearOptions(state) {
    const years = calc.pickerYears(state);
    if (!years.includes(ctx.year)) {
      years.push(ctx.year);
      years.sort((a, b) => b - a);
    }
    return years;
  }

  function setYear(year) {
    if (!Number.isFinite(year) || year === ctx.year) return;
    ctx.year = year;
    scheduleRender();
  }

  function stepYear(delta) {
    const years = yearOptions(store.state);
    const i = years.indexOf(ctx.year) + delta;
    if (i >= 0 && i < years.length) setYear(years[i]);
  }

  function yearPicker(state) {
    const years = yearOptions(state);
    const i = years.indexOf(ctx.year);
    const label = (y) => esc(calc.yearLabel(state, y));
    return `<div class="year-picker" role="group" aria-label="Year">
      <button type="button" class="icon-btn" id="year-prev" data-action="year-prev" aria-label="Previous year"${i >= years.length - 1 ? ' disabled' : ''}>${ui.icon('left')}</button>
      <select id="year-select" data-change="set-year" aria-label="Year">${years
        .map((y) => `<option value="${y}"${y === ctx.year ? ' selected' : ''}>${label(y)}</option>`)
        .join('')}</select>
      <button type="button" class="icon-btn" id="year-next" data-action="year-next" aria-label="Next year"${i <= 0 ? ' disabled' : ''}>${ui.icon('right')}</button>
    </div>`;
  }

  /* ---------- Chrome: navigation, top bar, sidebar footer ---------- */
  function renderNav() {
    const links = (short) =>
      NAV.map((n) => `<a href="#/${n.id}" data-route="${n.id}">${ui.icon(n.icon)}<span>${esc(short ? n.short || n.label : n.label)}</span></a>`).join('');
    el.nav.innerHTML = links(false);
    el.bottomNav.innerHTML = links(true);
    el.brandLogo.innerHTML = ui.icon('puck');
  }

  function updateNav() {
    document.querySelectorAll('[data-route]').forEach((a) => {
      if (a.dataset.route === ctx.route) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function updateBrand() {
    const name = store.state.settings.appName;
    el.brandName.textContent = name;
    const page = HB.pages[ctx.route];
    document.title = page ? `${page.title} - ${name}` : name;
  }

  function storageStatus() {
    const ok = store.storageOk;
    return `${ui.icon(ok ? 'shield' : 'alert')}<span>${
      ok ? 'Saved automatically in this browser.' : '<strong class="text-danger">Changes are not being saved.</strong>'
    }</span>`;
  }

  function renderTopbar(page, state) {
    const extra = page.topActions ? page.topActions(state, ctx) : '';
    const addButton =
      ctx.route !== 'settings' && ctx.route !== 'travel' && state.players.length
        ? `<button type="button" class="btn primary" id="top-add-expense" data-action="add-expense">${ui.icon('plus')}<span>Add expense</span></button>`
        : '';
    el.topbar.innerHTML = `<div class="topbar-title"><a class="brand-logo mobile-brand" href="#/dashboard" aria-label="Dashboard">${ui.icon('puck')}</a><h1>${esc(
      page.title
    )}</h1></div><div class="topbar-actions">${page.yearPicker ? yearPicker(state) : ''}${extra}${addButton}</div>`;
  }

  function daysAgo(iso) {
    return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY_MS));
  }

  function renderFooter(state) {
    const s = state.settings;
    let backup = 'No backup downloaded yet.';
    if (s.lastBackupAt) {
      const d = daysAgo(s.lastBackupAt);
      backup = `Last backup: ${d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}.`;
    }
    el.footer.innerHTML = `<div class="storage-status" id="storage-status">${storageStatus()}</div><div>${esc(backup)}</div><button type="button" class="btn small block" data-action="backup">${ui.icon('download')}<span>Download backup</span></button>`;
  }

  /* ---------- Banners ---------- */
  function banner(kind, iconName, html, actions = '') {
    return `<div class="banner ${kind}">${ui.icon(iconName)}<div class="grow">${html}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
  }

  function needsBackupReminder(state) {
    const s = state.settings;
    if (!s.backupReminder || state.meta.sample || state.expenses.length < 5) return false;
    if (s.backupSnoozeUntil && Date.parse(s.backupSnoozeUntil) > Date.now()) return false;
    return !s.lastBackupAt || daysAgo(s.lastBackupAt) >= BACKUP_REMINDER_DAYS;
  }

  function banners(state) {
    const out = [];
    const backupBtn = `<button type="button" class="btn small" data-action="backup">${ui.icon('download')}<span>Download backup</span></button>`;
    if (!store.storageOk) {
      out.push(
        banner(
          'danger',
          'alert',
          store.storageError === 'quota'
            ? '<strong>Browser storage is full</strong>, so your latest changes could not be saved. Download a backup to keep them.'
            : '<strong>This browser is blocking storage for this page</strong>, so changes will be lost when you close it. Download a backup to keep your data, or try another browser.',
          backupBtn
        )
      );
    }
    if (state.meta.sample) {
      out.push(
        banner(
          'info',
          'info',
          '<strong>You are looking at sample data.</strong> Explore freely. When you are ready, start fresh with your own players, or keep this data and edit it.',
          `<button type="button" class="btn small primary" data-action="clear-sample">Start fresh</button><button type="button" class="btn small ghost" data-action="keep-sample">Keep this data</button>`
        )
      );
    } else if (ctx.route === 'dashboard' && needsBackupReminder(state)) {
      const s = state.settings;
      const lead = s.lastBackupAt ? `Your last backup was ${daysAgo(s.lastBackupAt)} days ago.` : 'Your data is only saved in this browser.';
      out.push(
        banner(
          'warn',
          'shield',
          `<strong>${esc(lead)}</strong> Download a backup file now and then, so nothing is lost if the browser data gets cleared.`,
          `${backupBtn}<button type="button" class="btn small ghost" data-action="snooze-backup">Remind me later</button>`
        )
      );
    }
    return out.join('');
  }

  function errorView(err) {
    return `<section class="card">${ui.emptyState({
      iconName: 'alert',
      title: 'This page could not be shown',
      text: `Something went wrong while drawing this page (${esc((err && err.message) || String(err))}). Your data is safe. Try reloading the page.`,
    })}</section>`;
  }

  /* ---------- Rendering ---------- */
  let queued = false;
  function scheduleRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      render();
    });
  }

  // A selector that finds the "same" element again after the page is re-rendered.
  function focusKey(node) {
    if (!node || node === document.body || !el.app.contains(node)) return null;
    if (node.id) return `#${CSS.escape(node.id)}`;
    const action = node.getAttribute('data-action');
    if (!action) return null;
    const id = node.getAttribute('data-id');
    return `[data-action="${CSS.escape(action)}"]${id ? `[data-id="${CSS.escape(id)}"]` : ''}`;
  }

  function render() {
    const page = HB.pages[ctx.route];
    if (!page) return;
    const state = store.state;
    const routeChanged = ctx.renderedRoute !== ctx.route;
    const active = document.activeElement;
    const key = routeChanged ? null : focusKey(active);
    let selection = null;
    try {
      if (key && typeof active.selectionStart === 'number') selection = [active.selectionStart, active.selectionEnd];
    } catch (err) {
      selection = null;
    }
    const openKept = new Set([...el.main.querySelectorAll('details[data-keep][open]')].map((d) => d.dataset.keep));
    const scrollY = window.scrollY;

    HB.charts.destroyAll();
    updateBrand();
    renderTopbar(page, state);
    renderFooter(state);
    let html;
    try {
      html = banners(state) + page.render(state, ctx);
    } catch (err) {
      console.error(err);
      html = errorView(err);
    }
    el.main.innerHTML = html;
    if (!routeChanged) {
      el.main.querySelectorAll('details[data-keep]').forEach((d) => {
        if (openKept.has(d.dataset.keep)) d.open = true;
      });
    }
    try {
      if (page.afterRender) page.afterRender(el.main, state, ctx, { animate: routeChanged });
    } catch (err) {
      console.error(err);
    }
    ctx.renderedRoute = ctx.route;

    if (routeChanged) {
      window.scrollTo(0, 0);
      return;
    }
    if (Math.abs(window.scrollY - scrollY) > 1) window.scrollTo(0, scrollY);
    if (key) {
      const target = document.querySelector(key);
      if (target && target !== document.activeElement && !target.disabled) {
        target.focus({ preventScroll: true });
        if (selection) {
          try {
            target.setSelectionRange(selection[0], selection[1]);
          } catch (err) {
            /* not a text input */
          }
        }
      }
    }
  }

  /* ---------- Routing ---------- */
  function go(route, params) {
    const query = params
      ? new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString()
      : '';
    const hash = `#/${route}${query ? `?${query}` : ''}`;
    if (window.location.hash === hash) onHashChange();
    else window.location.hash = hash;
  }

  function onHashChange() {
    const raw = window.location.hash;
    if (raw && !raw.startsWith('#/')) return; // e.g. the skip link
    const path = raw.replace(/^#\/?/, '');
    const q = path.indexOf('?');
    const name = q >= 0 ? path.slice(0, q) : path;
    const params = Object.fromEntries(new URLSearchParams(q >= 0 ? path.slice(q + 1) : ''));
    const route = HB.pages[name] ? name : 'dashboard';
    ctx.route = route;
    ctx.params = params;
    const page = HB.pages[route];
    if (page.onEnter) {
      try {
        page.onEnter(ctx, params);
      } catch (err) {
        console.error(err);
      }
    }
    // Query parameters are one-shot (e.g. "view this player's expenses"); drop them from the address.
    if (q >= 0 || name !== route) {
      try {
        history.replaceState(null, '', `#/${route}`);
      } catch (err) {
        /* ignore */
      }
    }
    updateNav();
    render();
  }

  /* ---------- App-wide actions ---------- */
  function withPlayer(target, fn) {
    const player = store.player(target.dataset.id || target.dataset.player);
    if (player) fn(player);
  }

  function withPlan(target, fn) {
    const plan = store.plan(target.dataset.id);
    if (plan) fn(plan);
  }

  function downloadBackup() {
    U.downloadFile(`hockey-budget-backup-${U.todayISO()}.json`, store.exportData(), 'application/json');
    store.markBackedUp();
    ui.toast('Backup downloaded. Keep the file somewhere safe, like a cloud drive or your email.');
  }

  async function loadSample() {
    if (!store.isEmpty()) {
      const answer = await ui.confirm({
        title: 'Replace your data with sample data?',
        message: '<p>Your players, expenses, payment plans and trips will be replaced by sample data. Download a backup first if you want to keep them.</p>',
        confirmLabel: 'Load sample data',
        danger: true,
      });
      if (!answer) return;
    }
    const undo = store.checkpoint();
    store.loadSample();
    ctx.year = calc.currentYear(store.state);
    ctx.views = {};
    go('dashboard');
    ui.toast('Sample data loaded', { action: { label: 'Undo', run: undo } });
  }

  async function clearSample() {
    const answer = await ui.confirm({
      title: 'Start fresh?',
      message: '<p>The sample players, expenses, payment plans and trips will be removed. Your settings stay as they are.</p>',
      confirmLabel: 'Remove sample data',
      danger: true,
    });
    if (!answer) return;
    const undo = store.checkpoint();
    store.eraseAll();
    ctx.year = calc.currentYear(store.state);
    ctx.views = {};
    go('dashboard');
    ui.toast('Sample data removed. Add your first player to get started.', { action: { label: 'Undo', run: undo } });
  }

  function resumePlan(plan) {
    const before = plan.postedCount;
    store.resumePlan(plan.id);
    const skipped = (store.plan(plan.id) || plan).postedCount - before;
    ui.toast(skipped ? `Payment plan resumed. ${U.plural(skipped, 'payment')} due while it was stopped ${skipped === 1 ? 'was' : 'were'} skipped.` : 'Payment plan resumed');
  }

  const handlers = {
    click: {
      'add-expense': (t) => forms.expense({ playerId: t.dataset.player || undefined, date: t.dataset.date || undefined }),
      'edit-expense': (t) => {
        const expense = store.expense(t.dataset.id);
        if (expense) forms.expense({ expense });
      },
      'delete-expense': (t) => forms.deleteExpenses([t.dataset.id]),
      'add-player': () => forms.player({ year: ctx.year }),
      'edit-player': (t) => withPlayer(t, (player) => forms.player({ player })),
      'edit-budget': (t) => withPlayer(t, (player) => forms.budget({ player, year: Number(t.dataset.year) || ctx.year })),
      'delete-player': (t) => withPlayer(t, forms.deletePlayer),
      'add-plan': (t) => forms.plan({ playerId: t.dataset.player || undefined }),
      'edit-plan': (t) => withPlan(t, (plan) => forms.plan({ plan })),
      'stop-plan': (t) => withPlan(t, forms.stopPlan),
      'resume-plan': (t) => withPlan(t, resumePlan),
      'delete-plan': (t) => withPlan(t, forms.deletePlan),
      'view-expenses': (t) => go('expenses', { player: t.dataset.player, year: t.dataset.year, category: t.dataset.category }),
      'load-sample': loadSample,
      'keep-sample': () => {
        store.keepSampleData();
        ui.toast('The sample data is now yours to edit.');
      },
      'clear-sample': clearSample,
      backup: downloadBackup,
      'snooze-backup': () => {
        store.updateSettings({ backupSnoozeUntil: new Date(Date.now() + 7 * DAY_MS).toISOString() });
        ui.toast("OK, we'll remind you again in a week.");
      },
      'year-prev': () => stepYear(1),
      'year-next': () => stepYear(-1),
    },
    change: {
      'set-year': (t) => setYear(Number(t.value)),
    },
    input: {},
  };

  function reportError(err) {
    console.error(err);
    ui.toast('Something went wrong. Please try again.', { type: 'error' });
  }

  function dispatch(type, event) {
    const attr = type === 'click' ? 'data-action' : `data-${type}`;
    const target = event.target.closest(`[${attr}]`);
    if (!target || target.closest('dialog')) return;
    const name = target.getAttribute(attr);
    const page = HB.pages[ctx.route] || {};
    const pageMap = type === 'click' ? page.actions : type === 'change' ? page.changes : page.inputs;
    const fn = (pageMap && pageMap[name]) || handlers[type][name];
    if (!fn) return;
    if (type === 'click') {
      if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      event.preventDefault();
    }
    try {
      const result = fn(target, event, ctx);
      if (result && typeof result.catch === 'function') result.catch(reportError);
    } catch (err) {
      reportError(err);
    }
  }

  /* ---------- Recurring payments ---------- */
  function postDue() {
    const posted = store.postDuePayments();
    if (posted) ui.toast(`${U.plural(posted, 'scheduled payment')} recorded from your payment plans.`, { type: 'info' });
  }

  /* ---------- Offline support & installing as an app ---------- */
  const UPDATE_CHECK_MS = 60 * 60 * 1000;

  function isInstalledApp() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function setupOffline() {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    // Service workers need https:// (or localhost); opening index.html from a folder skips this.
    if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || local)) return;
    const sw = navigator.serviceWorker;
    let hadController = Boolean(sw.controller);
    sw.addEventListener('controllerchange', () => {
      if (hadController) {
        ui.toast('A new version of Hockey Budget is ready.', {
          type: 'info',
          duration: 60000,
          action: { label: 'Reload', run: () => location.reload() },
        });
      }
      hadController = true;
    });
    sw.register('sw.js')
      .then((registration) => {
        let lastCheck = Date.now();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_MS) return;
          lastCheck = Date.now();
          registration.update().catch(() => {});
        });
      })
      .catch((err) => console.warn('Offline support is unavailable:', err));
    // Ask the browser not to clear an installed app's data when the device runs low on space.
    if (isInstalledApp() && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  /* ---------- Start ---------- */
  function init() {
    HB.pages = HB.pages || {};
    store.load();
    ctx.year = calc.currentYear(store.state);
    renderNav();

    store.subscribe((change) => {
      if (change.type === 'settings' && change.silent) {
        updateBrand();
        return;
      }
      if (change.keys && change.keys.includes('seasonStartMonth')) ctx.year = calc.currentYear(store.state);
      if (['replace', 'erase', 'undo', 'external'].includes(change.type) && !calc.pickerYears(store.state).includes(ctx.year)) {
        ctx.year = calc.currentYear(store.state);
      }
      scheduleRender();
    });

    document.addEventListener('click', (e) => dispatch('click', e));
    document.addEventListener('change', (e) => dispatch('change', e));
    document.addEventListener('input', (e) => dispatch('input', e));
    document.addEventListener('hb:themechange', scheduleRender);
    document.querySelector('.skip-link').addEventListener('click', (event) => {
      event.preventDefault();
      el.main.focus();
    });
    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') postDue();
    });
    setInterval(postDue, POST_INTERVAL_MS);

    onHashChange();
    postDue();
    setupOffline();
  }

  HB.app = { ctx, NAV, go, setYear, view, render: scheduleRender, renderNow: render, downloadBackup };
  init();
})();
