/* App state: validation, localStorage persistence, mutations, recurring payments, backup/restore, undo. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;
  const C = HB.calc;

  const KEY = HB.theme.STORAGE_KEY;
  // Trips live under their own key, so a tab still running an older copy of the app can't drop them when it saves.
  const TRIPS_KEY = `${KEY}.trips`;
  const APP_ID = 'hockey-budget-tracker';
  // 3: hotels save a total price instead of a nightly rate, so older copies refuse these backups.
  const SCHEMA_VERSION = 3;
  const OTHER_ID = 'cat_other';
  const UNKNOWN_PLAYER_ID = 'player_unknown';
  const MAX_PAYMENTS = 520;
  const MAX_AMOUNT = 1e12;
  const MAX_TRIP_HOTELS = 20;
  const MAX_HOTEL_ROOMS = 99;

  const PLAYER_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#ca8a04', '#4f46e5', '#059669', '#b91c1c', '#0f766e'];

  const DEFAULT_CATEGORIES = [
    { id: 'cat_registration', name: 'Registration & Team Fees', color: '#3b82f6' },
    { id: 'cat_ice', name: 'Ice Time & Practices', color: '#06b6d4' },
    { id: 'cat_equipment', name: 'Equipment & Gear', color: '#f59e0b' },
    { id: 'cat_tournaments', name: 'Tournaments', color: '#8b5cf6' },
    { id: 'cat_travel', name: 'Travel & Hotels', color: '#ef4444' },
    { id: 'cat_training', name: 'Camps, Clinics & Lessons', color: '#22c55e' },
    { id: 'cat_sharpening', name: 'Sharpening & Repairs', color: '#0d9488' },
    { id: 'cat_apparel', name: 'Team Apparel', color: '#ec4899' },
    { id: OTHER_ID, name: 'Other', color: '#94a3b8' },
  ];

  const DEFAULT_CHARTS = [
    { id: 'chart_budget_year', title: 'Budget vs. spent by year', type: 'bar', groupBy: 'year', seriesBy: 'budgetVsSpent', measure: 'spent', cumulative: false },
    { id: 'chart_cumulative', title: 'Cumulative spending through the year', type: 'line', groupBy: 'month', seriesBy: 'year', measure: 'spent', cumulative: true },
    { id: 'chart_category', title: 'Spending by category', type: 'hbar', groupBy: 'category', seriesBy: 'year', measure: 'spent', cumulative: false },
    { id: 'chart_player', title: 'Spending by player', type: 'stacked', groupBy: 'year', seriesBy: 'player', measure: 'spent', cumulative: false },
  ];

  const CHART_STYLES = [
    { id: 'vibrant', label: 'Vibrant' },
    { id: 'soft', label: 'Soft pastel' },
    { id: 'mono', label: 'Accent shades' },
  ];

  const SETTINGS_DEFAULTS = {
    ...HB.theme.APPEARANCE_DEFAULTS,
    appName: 'Hockey Budget',
    currency: 'USD',
    showCents: true,
    dateFormat: 'auto',
    seasonStartMonth: 1,
    backupReminder: true,
    lastBackupAt: null,
    backupSnoozeUntil: null,
  };

  /* ---------- Validation helpers ---------- */
  const arr = (v) => (Array.isArray(v) ? v : []);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function str(v, max = 200) {
    if (v == null) return '';
    return String(v).trim().slice(0, max);
  }
  function int(v) {
    if (v === null || v === '' || typeof v === 'boolean') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  function stamp(v) {
    return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString();
  }
  function isoDate(v) {
    return U.isValidISO(v) ? v : null;
  }
  function cents(v) {
    const n = int(v);
    return n == null ? 0 : U.clamp(n, 0, MAX_AMOUNT);
  }

  /* ---------- Trips (kept separate from player budgets) ---------- */
  function normalizeHotel(raw, startDate, endDate, ids) {
    const h = obj(raw);
    let id = str(h.id, 80) || U.uid('hotel');
    if (ids.has(id)) id = U.uid('hotel');
    ids.add(id);
    let checkIn = isoDate(h.checkIn) || startDate;
    let checkOut = isoDate(h.checkOut) || (checkIn > endDate ? checkIn : endDate);
    if (checkOut < checkIn) [checkIn, checkOut] = [checkOut, checkIn];
    const rooms = U.clamp(int(h.rooms) || 1, 1, MAX_HOTEL_ROOMS);
    const rating = int(h.rating);
    // Older copies saved a nightly price per room instead of the hotel's total price.
    const total = h.total != null ? cents(h.total) : cents(cents(h.rate) * rooms * U.daysBetween(checkIn, checkOut));
    return {
      id,
      name: str(h.name, 120) || 'Hotel',
      address: str(h.address, 300),
      checkIn,
      checkOut,
      rooms,
      total,
      rating: rating == null ? 0 : U.clamp(rating, 0, 5),
      notes: str(h.notes, 2000),
    };
  }

  function normalizeTrips(list) {
    const today = U.todayISO();
    const tripIds = new Set();
    const hotelIds = new Set();
    const trips = [];
    for (const t of arr(list)) {
      if (!t || typeof t !== 'object') continue;
      let id = str(t.id, 80) || U.uid('trip');
      if (tripIds.has(id)) id = U.uid('trip');
      tripIds.add(id);
      let startDate = isoDate(t.startDate) || isoDate(t.endDate) || today;
      let endDate = isoDate(t.endDate) || startDate;
      if (endDate < startDate) [startDate, endDate] = [endDate, startDate];
      const hotels = arr(t.hotels)
        .filter((h) => h && typeof h === 'object')
        .slice(0, MAX_TRIP_HOTELS)
        .map((h) => normalizeHotel(h, startDate, endDate, hotelIds));
      trips.push({
        id,
        name: str(t.name, 120) || 'Trip',
        startDate,
        endDate,
        hotels,
        food: cents(t.food),
        gas: cents(t.gas),
        souvenirs: cents(t.souvenirs),
        misc: cents(t.misc),
        notes: str(t.notes, 2000),
        createdAt: stamp(t.createdAt),
        updatedAt: stamp(t.updatedAt || t.createdAt),
      });
    }
    return trips;
  }

  function normalizeSettings(raw) {
    const s = obj(raw);
    const T = HB.theme;
    const pick = (value, list, fallback) => (list.some((o) => o.id === value) ? value : fallback);
    const D = SETTINGS_DEFAULTS;
    const fontSize = int(s.fontSize);
    const seasonStartMonth = int(s.seasonStartMonth);
    let currency = typeof s.currency === 'string' && /^[A-Z]{3}$/.test(s.currency) ? s.currency : D.currency;
    try {
      new Intl.NumberFormat(undefined, { style: 'currency', currency });
    } catch (err) {
      currency = D.currency;
    }
    return {
      theme: pick(s.theme, T.THEMES, D.theme),
      accent: U.normalizeHex(s.accent) || D.accent,
      fontFamily: pick(s.fontFamily, T.FONTS, D.fontFamily),
      fontSize: fontSize == null ? D.fontSize : U.clamp(fontSize, 12, 22),
      density: pick(s.density, T.DENSITIES, D.density),
      radius: pick(s.radius, T.RADII, D.radius),
      chartStyle: pick(s.chartStyle, CHART_STYLES, D.chartStyle),
      animations: s.animations !== false,
      appName: str(s.appName, 40) || D.appName,
      currency,
      showCents: s.showCents !== false,
      dateFormat: pick(s.dateFormat, HB.fmt.DATE_FORMATS, D.dateFormat),
      seasonStartMonth: seasonStartMonth >= 1 && seasonStartMonth <= 12 ? seasonStartMonth : D.seasonStartMonth,
      backupReminder: s.backupReminder !== false,
      lastBackupAt: typeof s.lastBackupAt === 'string' && !Number.isNaN(Date.parse(s.lastBackupAt)) ? s.lastBackupAt : null,
      backupSnoozeUntil: typeof s.backupSnoozeUntil === 'string' && !Number.isNaN(Date.parse(s.backupSnoozeUntil)) ? s.backupSnoozeUntil : null,
    };
  }

  function normalizeChart(raw, playerIds, categoryIds) {
    const c = obj(raw);
    const pick = (value, list, fallback) => (list.some((o) => o.id === value) ? value : fallback);
    const years = arr(c.years).map(int).filter((y) => y != null && y >= 1900 && y <= 2999);
    return {
      id: str(c.id, 80) || U.uid('chart'),
      title: str(c.title, 80) || 'Chart',
      type: pick(c.type, C.CHART_TYPES, 'bar'),
      groupBy: pick(c.groupBy, C.GROUP_OPTIONS, 'year'),
      seriesBy: pick(c.seriesBy, C.SERIES_OPTIONS, 'none'),
      measure: c.measure === 'count' ? 'count' : 'spent',
      cumulative: !!c.cumulative,
      years: years.length ? [...new Set(years)].sort((a, b) => a - b) : null,
      playerIds: arr(c.playerIds).filter((id) => playerIds.has(id)),
      categoryIds: arr(c.categoryIds).filter((id) => categoryIds.has(id)),
    };
  }

  function nextPlayerColor(players) {
    const used = new Set(players.map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[players.length % PLAYER_COLORS.length];
  }

  function normalizeState(raw) {
    const src = obj(raw);
    const today = U.todayISO();
    const settings = normalizeSettings(src.settings);

    const categories = [];
    const categoryIds = new Set();
    const sourceCategories = Array.isArray(src.categories) ? src.categories : DEFAULT_CATEGORIES;
    for (const c of sourceCategories) {
      if (!c || typeof c !== 'object') continue;
      const id = str(c.id, 80) || U.uid('cat');
      if (categoryIds.has(id)) continue;
      categoryIds.add(id);
      categories.push({ id, name: str(c.name, 60) || 'Category', color: U.normalizeHex(c.color) || '#94a3b8' });
    }
    if (!categoryIds.has(OTHER_ID)) {
      categories.push({ ...DEFAULT_CATEGORIES.find((c) => c.id === OTHER_ID) });
      categoryIds.add(OTHER_ID);
    }
    const categoryOr = (id) => (categoryIds.has(id) ? id : OTHER_ID);

    const players = [];
    const playerIds = new Set();
    for (const p of arr(src.players)) {
      if (!p || typeof p !== 'object') continue;
      let id = str(p.id, 80) || U.uid('player');
      if (playerIds.has(id)) id = U.uid('player');
      playerIds.add(id);
      const budgets = {};
      for (const [key, value] of Object.entries(obj(p.budgets))) {
        const year = Number(key);
        const cents = int(value);
        if (Number.isInteger(year) && year >= 1900 && year <= 2999 && cents != null && cents >= 0 && cents <= MAX_AMOUNT) budgets[year] = cents;
      }
      players.push({
        id,
        name: str(p.name, 60) || 'Player',
        number: str(p.number, 10),
        team: str(p.team, 60),
        color: U.normalizeHex(p.color) || nextPlayerColor(players),
        notes: str(p.notes, 2000),
        archived: !!p.archived,
        budgets,
        createdAt: stamp(p.createdAt),
      });
    }
    // Anything pointing at a missing player is kept under an archived "Unknown player".
    const playerOr = (id) => {
      if (playerIds.has(id)) return id;
      if (!playerIds.has(UNKNOWN_PLAYER_ID)) {
        players.push({
          id: UNKNOWN_PLAYER_ID,
          name: 'Unknown player',
          number: '',
          team: '',
          color: '#64748b',
          notes: 'Created automatically for items whose player was missing.',
          archived: true,
          budgets: {},
          createdAt: new Date().toISOString(),
        });
        playerIds.add(UNKNOWN_PLAYER_ID);
      }
      return UNKNOWN_PLAYER_ID;
    };

    const plans = [];
    const planIds = new Set();
    for (const pl of arr(src.plans)) {
      if (!pl || typeof pl !== 'object') continue;
      const amount = int(pl.amount);
      if (amount == null || amount <= 0 || amount > MAX_AMOUNT) continue;
      let id = str(pl.id, 80) || U.uid('plan');
      if (planIds.has(id)) id = U.uid('plan');
      planIds.add(id);
      let payments = pl.payments == null || pl.payments === '' ? null : int(pl.payments);
      if (payments != null) payments = U.clamp(payments, 1, MAX_PAYMENTS);
      let postedCount = Math.max(0, int(pl.postedCount) || 0);
      if (payments != null) postedCount = Math.min(postedCount, payments);
      plans.push({
        id,
        playerId: playerOr(pl.playerId),
        categoryId: categoryOr(pl.categoryId),
        description: str(pl.description, 120) || 'Payment plan',
        amount,
        frequency: C.FREQUENCIES.some((f) => f.id === pl.frequency) ? pl.frequency : 'monthly',
        startDate: isoDate(pl.startDate) || today,
        payments,
        postedCount,
        stoppedAt: isoDate(pl.stoppedAt),
        notes: str(pl.notes, 2000),
        createdAt: stamp(pl.createdAt),
      });
    }

    const expenses = [];
    const expenseIds = new Set();
    for (const e of arr(src.expenses)) {
      if (!e || typeof e !== 'object') continue;
      const amount = int(e.amount);
      if (amount == null || Math.abs(amount) > MAX_AMOUNT) continue;
      let id = str(e.id, 80) || U.uid('exp');
      if (expenseIds.has(id)) id = U.uid('exp');
      expenseIds.add(id);
      const planId = planIds.has(e.planId) ? e.planId : null;
      expenses.push({
        id,
        playerId: playerOr(e.playerId),
        date: isoDate(e.date) || (typeof e.createdAt === 'string' && isoDate(e.createdAt.slice(0, 10))) || today,
        amount,
        categoryId: categoryOr(e.categoryId),
        description: str(e.description, 120),
        notes: str(e.notes, 2000),
        planId,
        planSeq: planId ? int(e.planSeq) : null,
        createdAt: stamp(e.createdAt),
        updatedAt: stamp(e.updatedAt || e.createdAt),
      });
    }

    const charts = (Array.isArray(src.charts) ? src.charts : DEFAULT_CHARTS).map((c) => normalizeChart(c, playerIds, categoryIds));
    const meta = obj(src.meta);
    return {
      version: SCHEMA_VERSION,
      players,
      categories,
      expenses,
      plans,
      trips: normalizeTrips(src.trips),
      charts,
      settings,
      meta: { createdAt: stamp(meta.createdAt), updatedAt: stamp(meta.updatedAt), sample: !!meta.sample },
    };
  }

  function defaultState(settings) {
    return normalizeState({ settings, categories: DEFAULT_CATEGORIES, charts: DEFAULT_CHARTS });
  }

  /* ---------- Store ---------- */
  let state = null;
  let storageOk = true;
  let storageError = null;
  const listeners = new Set();
  let lookups = null;

  function rebuildLookups() {
    lookups = {
      players: new Map(state.players.map((p) => [p.id, p])),
      categories: new Map(state.categories.map((c) => [c.id, c])),
      plans: new Map(state.plans.map((p) => [p.id, p])),
      expenses: new Map(state.expenses.map((e) => [e.id, e])),
      trips: new Map(state.trips.map((t) => [t.id, t])),
    };
  }

  function applySettings() {
    HB.fmt.configure(state.settings);
    HB.theme.apply(state.settings);
  }

  function persist() {
    try {
      const { trips, ...rest } = state;
      window.localStorage.setItem(KEY, JSON.stringify(rest));
      window.localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
      storageOk = true;
      storageError = null;
      return true;
    } catch (err) {
      storageOk = false;
      storageError = err && err.name === 'QuotaExceededError' ? 'quota' : 'blocked';
      return false;
    }
  }

  function emit(change) {
    for (const fn of listeners) {
      try {
        fn(change || {});
      } catch (err) {
        console.error(err);
      }
    }
  }

  function commit(change = {}) {
    state.meta.updatedAt = new Date().toISOString();
    rebuildLookups();
    const saved = persist();
    if (change.settings) applySettings();
    emit({ ...change, saved });
  }

  function replaceState(next, change = {}) {
    state = next;
    rebuildLookups();
    applySettings();
    const saved = persist();
    emit({ type: 'replace', ...change, saved });
  }

  function readStored(key) {
    let raw = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch (err) {
      storageOk = false;
      storageError = 'blocked';
    }
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (err) {
      // Keep a copy of unreadable data instead of silently overwriting it.
      try {
        window.localStorage.setItem(`${key}.unreadable-${Date.now()}`, raw);
      } catch (e) {
        /* ignore */
      }
      return null;
    }
  }

  function load() {
    let parsed = readStored(KEY);
    const storedTrips = readStored(TRIPS_KEY);
    if (parsed && parsed.app === APP_ID && parsed.data) parsed = parsed.data;
    if (parsed && typeof parsed === 'object') {
      state = normalizeState({ ...parsed, trips: storedTrips != null ? storedTrips : parsed.trips });
    } else {
      state = defaultState();
      if (storedTrips != null) state.trips = normalizeTrips(storedTrips);
    }
    rebuildLookups();
    applySettings();
    if (storageOk) {
      try {
        window.localStorage.setItem(`${KEY}.probe`, '1');
        window.localStorage.removeItem(`${KEY}.probe`);
      } catch (err) {
        storageOk = false;
        storageError = 'blocked';
      }
    }
    return state;
  }

  // Keep several open tabs in sync.
  window.addEventListener('storage', (event) => {
    if ((event.key !== KEY && event.key !== TRIPS_KEY) || !event.newValue || !state) return;
    try {
      const next = JSON.parse(event.newValue);
      if (event.key === TRIPS_KEY) {
        state.trips = normalizeTrips(next);
        rebuildLookups();
      } else {
        state = normalizeState({ ...next, trips: state.trips });
        rebuildLookups();
        applySettings();
      }
      emit({ type: 'external' });
    } catch (err) {
      /* ignore malformed updates */
    }
  });

  /* ---------- Recurring payments ---------- */
  function postDueInternal(today) {
    let posted = 0;
    const now = new Date().toISOString();
    for (const plan of state.plans) {
      if (plan.stoppedAt) continue;
      let guard = 0;
      while ((plan.payments == null || plan.postedCount < plan.payments) && guard < MAX_PAYMENTS) {
        const date = C.planOccurrence(plan, plan.postedCount);
        if (date > today) break;
        plan.postedCount += 1;
        guard += 1;
        state.expenses.push({
          id: U.uid('exp'),
          playerId: plan.playerId,
          date,
          amount: plan.amount,
          categoryId: plan.categoryId,
          description: plan.description,
          notes: '',
          planId: plan.id,
          planSeq: plan.postedCount,
          createdAt: now,
          updatedAt: now,
        });
        posted += 1;
      }
    }
    return posted;
  }

  function postDuePayments(today = U.todayISO()) {
    const posted = postDueInternal(today);
    if (posted) commit({ type: 'plans-posted', posted });
    return posted;
  }

  /* ---------- Public API ---------- */
  const store = {
    APP_ID,
    SCHEMA_VERSION,
    OTHER_ID,
    UNKNOWN_PLAYER_ID,
    MAX_PAYMENTS,
    MAX_TRIP_HOTELS,
    MAX_HOTEL_ROOMS,
    PLAYER_COLORS,
    DEFAULT_CATEGORIES,
    DEFAULT_CHARTS,
    CHART_STYLES,
    SETTINGS_DEFAULTS,
    normalizeState,
    normalizeTrips,
    defaultState,
    load,
    get state() {
      return state;
    },
    get storageOk() {
      return storageOk;
    },
    get storageError() {
      return storageError;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    player: (id) => lookups.players.get(id) || null,
    category: (id) => lookups.categories.get(id) || lookups.categories.get(OTHER_ID),
    plan: (id) => lookups.plans.get(id) || null,
    expense: (id) => lookups.expenses.get(id) || null,
    trip: (id) => lookups.trips.get(id) || null,
    isEmpty: () => !state.players.length && !state.expenses.length && !state.trips.length,
    nextPlayerColor: () => nextPlayerColor(state.players),

    // Returns a function that restores the current state (used for Undo).
    checkpoint() {
      const snapshot = JSON.stringify(state);
      return () => replaceState(normalizeState(JSON.parse(snapshot)), { type: 'undo' });
    },

    /* Players */
    addPlayer(data) {
      const player = {
        id: U.uid('player'),
        name: str(data.name, 60) || 'Player',
        number: str(data.number, 10),
        team: str(data.team, 60),
        color: U.normalizeHex(data.color) || nextPlayerColor(state.players),
        notes: str(data.notes, 2000),
        archived: false,
        budgets: {},
        createdAt: new Date().toISOString(),
      };
      if (data.budget != null && data.budgetYear != null) player.budgets[data.budgetYear] = Math.max(0, data.budget);
      state.players.push(player);
      commit({ type: 'player' });
      return player;
    },
    updatePlayer(id, patch) {
      const p = store.player(id);
      if (!p) return;
      if ('name' in patch) p.name = str(patch.name, 60) || p.name;
      if ('number' in patch) p.number = str(patch.number, 10);
      if ('team' in patch) p.team = str(patch.team, 60);
      if ('color' in patch) p.color = U.normalizeHex(patch.color) || p.color;
      if ('notes' in patch) p.notes = str(patch.notes, 2000);
      if ('archived' in patch) p.archived = !!patch.archived;
      commit({ type: 'player' });
    },
    setBudget(playerId, year, cents) {
      const p = store.player(playerId);
      if (!p) return;
      if (cents == null) delete p.budgets[year];
      else p.budgets[year] = Math.max(0, Math.round(cents));
      commit({ type: 'budget' });
    },
    movePlayer(id, delta) {
      const i = state.players.findIndex((p) => p.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= state.players.length) return;
      const [p] = state.players.splice(i, 1);
      state.players.splice(j, 0, p);
      commit({ type: 'player' });
    },
    deletePlayer(id) {
      state.players = state.players.filter((p) => p.id !== id);
      state.expenses = state.expenses.filter((e) => e.playerId !== id);
      state.plans = state.plans.filter((p) => p.playerId !== id);
      for (const c of state.charts) c.playerIds = c.playerIds.filter((pid) => pid !== id);
      commit({ type: 'player' });
    },

    /* Expenses */
    addExpenses(entries) {
      const now = new Date().toISOString();
      const created = entries.map((e) => ({
        id: U.uid('exp'),
        playerId: e.playerId,
        date: e.date,
        amount: Math.round(e.amount),
        categoryId: store.category(e.categoryId).id,
        description: str(e.description, 120),
        notes: str(e.notes, 2000),
        planId: null,
        planSeq: null,
        createdAt: now,
        updatedAt: now,
      }));
      state.expenses.push(...created);
      commit({ type: 'expense' });
      return created;
    },
    updateExpense(id, patch) {
      const e = store.expense(id);
      if (!e) return;
      for (const key of ['playerId', 'date', 'amount', 'categoryId', 'description', 'notes']) {
        if (key in patch) e[key] = key === 'description' ? str(patch[key], 120) : key === 'notes' ? str(patch[key], 2000) : patch[key];
      }
      e.updatedAt = new Date().toISOString();
      commit({ type: 'expense' });
    },
    deleteExpenses(ids) {
      const set = new Set(ids);
      state.expenses = state.expenses.filter((e) => !set.has(e.id));
      commit({ type: 'expense' });
    },

    /* Categories */
    addCategory(data) {
      const category = { id: U.uid('cat'), name: str(data.name, 60) || 'Category', color: U.normalizeHex(data.color) || '#64748b' };
      const otherIndex = state.categories.findIndex((c) => c.id === OTHER_ID);
      state.categories.splice(otherIndex < 0 ? state.categories.length : otherIndex, 0, category);
      commit({ type: 'category' });
      return category;
    },
    updateCategory(id, patch) {
      const c = lookups.categories.get(id);
      if (!c) return;
      if ('name' in patch) c.name = str(patch.name, 60) || c.name;
      if ('color' in patch) c.color = U.normalizeHex(patch.color) || c.color;
      commit({ type: 'category' });
    },
    deleteCategory(id) {
      if (id === OTHER_ID) return;
      state.categories = state.categories.filter((c) => c.id !== id);
      for (const e of state.expenses) if (e.categoryId === id) e.categoryId = OTHER_ID;
      for (const p of state.plans) if (p.categoryId === id) p.categoryId = OTHER_ID;
      for (const c of state.charts) c.categoryIds = c.categoryIds.filter((cid) => cid !== id);
      commit({ type: 'category' });
    },
    usageOfCategory(id) {
      return {
        expenses: state.expenses.filter((e) => e.categoryId === id).length,
        plans: state.plans.filter((p) => p.categoryId === id).length,
      };
    },

    /* Payment plans */
    addPlan(data, { recordPastDue = true } = {}) {
      const plan = {
        id: U.uid('plan'),
        playerId: data.playerId,
        categoryId: store.category(data.categoryId).id,
        description: str(data.description, 120) || 'Payment plan',
        amount: Math.round(data.amount),
        frequency: C.frequency(data.frequency).id,
        startDate: data.startDate,
        payments: data.payments == null ? null : U.clamp(Math.round(data.payments), 1, MAX_PAYMENTS),
        postedCount: 0,
        stoppedAt: null,
        notes: str(data.notes, 2000),
        createdAt: new Date().toISOString(),
      };
      if (!recordPastDue) plan.postedCount = C.planCountThrough(plan, U.todayISO());
      state.plans.push(plan);
      const posted = postDueInternal(U.todayISO());
      commit({ type: 'plan', posted });
      return { plan, posted };
    },
    updatePlan(id, patch, { applyToRecorded = false } = {}) {
      const plan = store.plan(id);
      if (!plan) return { posted: 0 };
      if ('playerId' in patch && store.player(patch.playerId)) plan.playerId = patch.playerId;
      if ('categoryId' in patch) plan.categoryId = store.category(patch.categoryId).id;
      if ('description' in patch) plan.description = str(patch.description, 120) || plan.description;
      if ('amount' in patch) plan.amount = Math.round(patch.amount);
      if ('frequency' in patch) plan.frequency = C.frequency(patch.frequency).id;
      if ('startDate' in patch) plan.startDate = patch.startDate;
      if ('payments' in patch) {
        plan.payments = patch.payments == null ? null : U.clamp(Math.round(patch.payments), 1, MAX_PAYMENTS);
        if (plan.payments != null && plan.postedCount > plan.payments) plan.postedCount = plan.payments;
      }
      if ('notes' in patch) plan.notes = str(patch.notes, 2000);
      if (applyToRecorded) {
        const now = new Date().toISOString();
        for (const e of state.expenses) {
          if (e.planId !== plan.id) continue;
          e.playerId = plan.playerId;
          e.categoryId = plan.categoryId;
          e.description = plan.description;
          e.amount = plan.amount;
          if (e.planSeq) e.date = C.planOccurrence(plan, e.planSeq - 1);
          e.updatedAt = now;
        }
      }
      const posted = postDueInternal(U.todayISO());
      commit({ type: 'plan', posted });
      return { posted };
    },
    stopPlan(id) {
      const plan = store.plan(id);
      if (!plan) return;
      plan.stoppedAt = U.todayISO();
      commit({ type: 'plan' });
    },
    // Resuming skips any payments that came due while the plan was stopped.
    resumePlan(id) {
      const plan = store.plan(id);
      if (!plan) return;
      plan.stoppedAt = null;
      plan.postedCount = Math.max(plan.postedCount, C.planCountThrough(plan, U.todayISO()));
      commit({ type: 'plan' });
    },
    deletePlan(id, { deleteExpenses = false } = {}) {
      state.plans = state.plans.filter((p) => p.id !== id);
      if (deleteExpenses) state.expenses = state.expenses.filter((e) => e.planId !== id);
      else
        for (const e of state.expenses)
          if (e.planId === id) {
            e.planId = null;
            e.planSeq = null;
          }
      commit({ type: 'plan' });
    },
    planExpenses(id) {
      return state.expenses.filter((e) => e.planId === id);
    },
    postDuePayments,

    /* Trips (kept separate from player budgets) */
    addTrip(data) {
      const now = new Date().toISOString();
      const [trip] = normalizeTrips([{ ...data, id: U.uid('trip'), createdAt: now, updatedAt: now }]);
      state.trips.push(trip);
      commit({ type: 'trip' });
      return trip;
    },
    updateTrip(id, data) {
      const i = state.trips.findIndex((t) => t.id === id);
      if (i < 0) return null;
      const prev = state.trips[i];
      const [trip] = normalizeTrips([{ ...prev, ...data, id, createdAt: prev.createdAt, updatedAt: new Date().toISOString() }]);
      state.trips[i] = trip;
      commit({ type: 'trip' });
      return trip;
    },
    deleteTrip(id) {
      state.trips = state.trips.filter((t) => t.id !== id);
      commit({ type: 'trip' });
    },

    /* Charts */
    addChart(spec) {
      const chart = normalizeChart({ ...spec, id: U.uid('chart') }, lookups.players, lookups.categories);
      state.charts.push(chart);
      commit({ type: 'chart' });
      return chart;
    },
    updateChart(id, spec) {
      const i = state.charts.findIndex((c) => c.id === id);
      if (i < 0) return;
      state.charts[i] = normalizeChart({ ...state.charts[i], ...spec, id }, lookups.players, lookups.categories);
      commit({ type: 'chart' });
    },
    duplicateChart(id) {
      const i = state.charts.findIndex((c) => c.id === id);
      if (i < 0) return;
      const copy = normalizeChart({ ...U.deepClone(state.charts[i]), id: U.uid('chart'), title: `${state.charts[i].title} (copy)` }, lookups.players, lookups.categories);
      state.charts.splice(i + 1, 0, copy);
      commit({ type: 'chart' });
    },
    moveChart(id, delta) {
      const i = state.charts.findIndex((c) => c.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= state.charts.length) return;
      const [c] = state.charts.splice(i, 1);
      state.charts.splice(j, 0, c);
      commit({ type: 'chart' });
    },
    deleteChart(id) {
      state.charts = state.charts.filter((c) => c.id !== id);
      commit({ type: 'chart' });
    },
    resetCharts() {
      state.charts = DEFAULT_CHARTS.map((c) => normalizeChart(c, lookups.players, lookups.categories));
      commit({ type: 'chart' });
    },

    /* Settings */
    updateSettings(patch, { silent = false } = {}) {
      state.settings = normalizeSettings({ ...state.settings, ...patch });
      commit({ type: 'settings', settings: true, silent, keys: Object.keys(patch) });
    },

    /* Backup / restore */
    exportData() {
      return JSON.stringify({ app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data: state }, null, 2);
    },
    markBackedUp() {
      state.settings.lastBackupAt = new Date().toISOString();
      state.settings.backupSnoozeUntil = null;
      commit({ type: 'settings', settings: true, keys: ['lastBackupAt'] });
    },
    parseBackup(text) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        return { ok: false, error: "That file isn't a valid backup (it couldn't be read as JSON)." };
      }
      const data = parsed && parsed.app === APP_ID ? parsed.data : parsed;
      if (!data || typeof data !== 'object' || !Array.isArray(data.players) || !Array.isArray(data.expenses)) {
        return { ok: false, error: "That file doesn't look like a Hockey Budget backup." };
      }
      if (parsed.schemaVersion && parsed.schemaVersion > SCHEMA_VERSION) {
        return { ok: false, error: 'That backup was made by a newer version of this app.' };
      }
      const next = normalizeState(data);
      return { ok: true, state: next, exportedAt: parsed.exportedAt || null };
    },
    restore(next) {
      state = next;
      const posted = postDueInternal(U.todayISO());
      commit({ type: 'replace', settings: true, posted });
      return posted;
    },
    loadSample() {
      state = normalizeState(HB.sample.build(state.settings));
      postDueInternal(U.todayISO());
      commit({ type: 'replace', settings: true });
    },
    // Keeps the sample data as the user's own (hides the "sample data" banner).
    keepSampleData() {
      state.meta.sample = false;
      commit({ type: 'meta' });
    },
    eraseAll() {
      const keep = { ...state.settings, lastBackupAt: null, backupSnoozeUntil: null };
      replaceState(defaultState(keep), { type: 'erase' });
    },
  };

  HB.store = store;
})();
