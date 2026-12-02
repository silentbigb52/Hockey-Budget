/* Pure calculations: payment-plan schedules, budgets, year summaries and chart aggregation. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;

  const FREQUENCIES = [
    { id: 'weekly', label: 'Weekly', short: 'week', unit: 'day', step: 7, perMonth: 52 / 12 },
    { id: 'biweekly', label: 'Every 2 weeks', short: '2 weeks', unit: 'day', step: 14, perMonth: 26 / 12 },
    { id: 'monthly', label: 'Monthly', short: 'month', unit: 'month', step: 1, perMonth: 1 },
    { id: 'bimonthly', label: 'Every 2 months', short: '2 months', unit: 'month', step: 2, perMonth: 1 / 2 },
    { id: 'quarterly', label: 'Quarterly', short: 'quarter', unit: 'month', step: 3, perMonth: 1 / 3 },
  ];
  const FREQ_BY_ID = Object.fromEntries(FREQUENCIES.map((f) => [f.id, f]));
  const MAX_OCCURRENCES = 1000;

  function frequency(id) {
    return FREQ_BY_ID[id] || FREQ_BY_ID.monthly;
  }

  /* ---------- Payment plans ---------- */
  function planOccurrence(plan, index) {
    const f = frequency(plan.frequency);
    if (f.unit === 'day') return U.addDays(plan.startDate, index * f.step);
    return U.addMonths(plan.startDate, index * f.step, U.parseISO(plan.startDate).d);
  }
  function planIsFinished(plan) {
    return !!plan.stoppedAt || (plan.payments != null && plan.postedCount >= plan.payments);
  }
  function planStatus(plan, today = U.todayISO()) {
    if (plan.stoppedAt) return 'stopped';
    if (plan.payments != null && plan.postedCount >= plan.payments) return 'completed';
    if (plan.postedCount === 0 && plan.startDate > today) return 'upcoming';
    return 'active';
  }
  function planNextPayment(plan) {
    if (planIsFinished(plan)) return null;
    return { index: plan.postedCount, date: planOccurrence(plan, plan.postedCount), amount: plan.amount, plan };
  }
  function planLastDate(plan) {
    if (plan.payments == null || plan.payments <= 0) return null;
    return planOccurrence(plan, plan.payments - 1);
  }
  // Unposted (future) payments, optionally only up to a date.
  function planUpcoming(plan, untilIso, limit = MAX_OCCURRENCES) {
    const list = [];
    if (plan.stoppedAt) return list;
    for (let i = plan.postedCount; list.length < limit && i - plan.postedCount < MAX_OCCURRENCES; i++) {
      if (plan.payments != null && i >= plan.payments) break;
      const date = planOccurrence(plan, i);
      if (untilIso && date > untilIso) break;
      list.push({ index: i, date, amount: plan.amount, plan });
    }
    return list;
  }
  // How many scheduled payments fall on or before a date (used to skip past-due payments).
  function planCountThrough(plan, iso) {
    let count = 0;
    while (count < MAX_OCCURRENCES && (plan.payments == null || count < plan.payments) && planOccurrence(plan, count) <= iso) count++;
    return count;
  }
  function planMonthlyEquivalent(plan) {
    return Math.round(plan.amount * frequency(plan.frequency).perMonth);
  }
  function planTotal(plan) {
    return plan.payments == null ? null : plan.amount * plan.payments;
  }

  /* ---------- Years / budgets ---------- */
  function seasonStart(state) {
    return (state.settings && state.settings.seasonStartMonth) || 1;
  }
  function currentYear(state, today = U.todayISO()) {
    return U.periodOf(today, seasonStart(state));
  }
  function yearRange(state, year) {
    const sm = seasonStart(state);
    return { start: U.periodStart(year, sm), end: U.periodEnd(year, sm) };
  }
  function yearLabel(state, year) {
    return U.periodLabel(year, seasonStart(state));
  }
  function yearOf(state, iso) {
    return U.periodOf(iso, seasonStart(state));
  }

  // Budgets are set per year and carry forward until changed.
  function budgetFor(player, year) {
    const budgets = player.budgets || {};
    if (budgets[year] != null) return { cents: budgets[year], explicit: true, fromYear: year };
    let best = null;
    for (const key of Object.keys(budgets)) {
      const y = Number(key);
      if (y < year && (best == null || y > best)) best = y;
    }
    return best == null ? { cents: 0, explicit: false, fromYear: null } : { cents: budgets[best], explicit: false, fromYear: best };
  }

  function expensesForYear(state, year) {
    const r = yearRange(state, year);
    return state.expenses.filter((e) => e.date >= r.start && e.date <= r.end);
  }

  function scheduledForYear(state, year) {
    const r = yearRange(state, year);
    const out = [];
    for (const plan of state.plans) {
      for (const occ of planUpcoming(plan, r.end)) if (occ.date >= r.start) out.push(occ);
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  function playersForYear(state, year, yearExpenses, yearScheduled) {
    const cur = currentYear(state);
    const active = new Set((yearExpenses || expensesForYear(state, year)).map((e) => e.playerId));
    for (const occ of yearScheduled || scheduledForYear(state, year)) active.add(occ.plan.playerId);
    return state.players.filter((p) => {
      if (active.has(p.id)) return true;
      const budget = budgetFor(p, year);
      if (budget.explicit) return true;
      if (p.archived) return false;
      return year >= cur || budget.cents > 0;
    });
  }

  function categoryTotals(state, expenses) {
    const map = new Map();
    for (const e of expenses) {
      const entry = map.get(e.categoryId) || { cents: 0, count: 0 };
      entry.cents += e.amount;
      entry.count += 1;
      map.set(e.categoryId, entry);
    }
    return state.categories
      .filter((c) => map.has(c.id))
      .map((c) => ({ category: c, cents: map.get(c.id).cents, count: map.get(c.id).count }))
      .sort((a, b) => b.cents - a.cents);
  }

  function monthTotals(state, expenses) {
    const sm = seasonStart(state);
    const months = new Array(12).fill(0);
    for (const e of expenses) months[U.periodMonthIndex(e.date, sm)] += e.amount;
    return months;
  }

  function budgetStatus(spent, budgetCents) {
    if (budgetCents <= 0) return spent > 0 ? 'nobudget' : 'none';
    const ratio = spent / budgetCents;
    if (ratio > 1) return 'over';
    if (ratio >= 0.85) return 'warn';
    return 'ok';
  }

  function yearSummary(state, year, { playerIds } = {}) {
    const filter = playerIds && playerIds.length ? new Set(playerIds) : null;
    let expenses = expensesForYear(state, year);
    let scheduled = scheduledForYear(state, year);
    if (filter) {
      expenses = expenses.filter((e) => filter.has(e.playerId));
      scheduled = scheduled.filter((o) => filter.has(o.plan.playerId));
    }
    const players = playersForYear(state, year, expenses, scheduled).filter((p) => !filter || filter.has(p.id));
    const rows = players.map((player) => {
      const list = expenses.filter((e) => e.playerId === player.id);
      const spent = U.sumBy(list, (e) => e.amount);
      const upcoming = scheduled.filter((o) => o.plan.playerId === player.id);
      const sched = U.sumBy(upcoming, (o) => o.amount);
      const budget = budgetFor(player, year);
      return {
        player,
        budget,
        spent,
        count: list.length,
        scheduled: sched,
        upcoming,
        projected: spent + sched,
        remaining: budget.cents - spent,
        ratio: budget.cents > 0 ? spent / budget.cents : null,
        status: budgetStatus(spent, budget.cents),
        byCategory: categoryTotals(state, list),
        expenses: list,
      };
    });
    const totalBudget = U.sumBy(rows, (r) => r.budget.cents);
    const totalSpent = U.sumBy(expenses, (e) => e.amount);
    const totalScheduled = U.sumBy(scheduled, (o) => o.amount);
    return {
      year,
      label: yearLabel(state, year),
      range: yearRange(state, year),
      rows,
      expenses,
      scheduled,
      byCategory: categoryTotals(state, expenses),
      byMonth: monthTotals(state, expenses),
      totals: {
        budget: totalBudget,
        spent: totalSpent,
        scheduled: totalScheduled,
        projected: totalSpent + totalScheduled,
        remaining: totalBudget - totalSpent,
        count: expenses.length,
        ratio: totalBudget > 0 ? totalSpent / totalBudget : null,
        status: budgetStatus(totalSpent, totalBudget),
      },
    };
  }

  // Spending in a year up to the same point in the year as `today` (for year-to-date comparisons).
  function spentToDate(state, year, today = U.todayISO(), playerIds) {
    const sm = seasonStart(state);
    const curYear = U.periodOf(today, sm);
    const offset = U.daysBetween(U.periodStart(curYear, sm), today);
    const start = U.periodStart(year, sm);
    const cutoff = U.addDays(start, offset);
    const filter = playerIds && playerIds.length ? new Set(playerIds) : null;
    return U.sumBy(
      state.expenses.filter((e) => e.date >= start && e.date <= cutoff && (!filter || filter.has(e.playerId))),
      (e) => e.amount
    );
  }

  // Every year that has data, plus the current year.
  function dataYears(state) {
    const sm = seasonStart(state);
    const years = new Set([currentYear(state)]);
    for (const e of state.expenses) years.add(U.periodOf(e.date, sm));
    for (const p of state.players) for (const y of Object.keys(p.budgets || {})) years.add(Number(y));
    return [...years].filter((y) => Number.isFinite(y)).sort((a, b) => a - b);
  }

  // Years offered in year pickers: data years, the next year and anything scheduled before then.
  function pickerYears(state) {
    const cur = currentYear(state);
    const years = new Set(dataYears(state));
    years.add(cur + 1);
    for (const plan of state.plans) {
      const next = planNextPayment(plan);
      if (next) {
        const y = yearOf(state, next.date);
        if (y <= cur + 1) years.add(y);
      }
    }
    return [...years].sort((a, b) => b - a);
  }

  /* ---------- Chart aggregation ---------- */
  const GROUP_OPTIONS = [
    { id: 'year', label: 'Year' },
    { id: 'month', label: 'Month' },
    { id: 'category', label: 'Category' },
    { id: 'player', label: 'Player' },
  ];
  const SERIES_OPTIONS = [
    { id: 'none', label: 'Nothing (one series)' },
    { id: 'year', label: 'Year' },
    { id: 'player', label: 'Player' },
    { id: 'category', label: 'Category' },
    { id: 'budgetVsSpent', label: 'Budget vs. spent' },
  ];
  const CHART_TYPES = [
    { id: 'bar', label: 'Bar' },
    { id: 'stacked', label: 'Stacked bar' },
    { id: 'hbar', label: 'Horizontal bar' },
    { id: 'line', label: 'Line' },
    { id: 'pie', label: 'Pie' },
    { id: 'doughnut', label: 'Doughnut' },
  ];

  function effectiveSeries(spec) {
    let seriesBy = spec.seriesBy || 'none';
    if (spec.type === 'pie' || spec.type === 'doughnut') return 'none';
    if (seriesBy === spec.groupBy) return 'none';
    if (seriesBy === 'budgetVsSpent' && spec.groupBy !== 'year' && spec.groupBy !== 'player') return 'none';
    return seriesBy;
  }

  function aggregate(state, spec, ctx = {}) {
    const sm = seasonStart(state);
    const cur = currentYear(state);
    const today = U.todayISO();
    const years = (spec.years && spec.years.length ? spec.years : ctx.years && ctx.years.length ? ctx.years : [cur])
      .slice()
      .sort((a, b) => a - b);
    const playerIds = spec.playerIds && spec.playerIds.length ? spec.playerIds : ctx.playerIds || [];
    const pSet = playerIds.length ? new Set(playerIds) : null;
    const cSet = spec.categoryIds && spec.categoryIds.length ? new Set(spec.categoryIds) : null;
    const yearSet = new Set(years);
    const groupBy = spec.groupBy || 'year';
    const seriesBy = effectiveSeries(spec);
    const measure = seriesBy === 'budgetVsSpent' ? 'spent' : spec.measure === 'count' ? 'count' : 'spent';
    const value = (e) => (measure === 'count' ? 1 : e.amount);

    const rows = state.expenses.filter(
      (e) => (!pSet || pSet.has(e.playerId)) && (!cSet || cSet.has(e.categoryId)) && yearSet.has(U.periodOf(e.date, sm))
    );

    const includedByYear = new Map(years.map((y) => [y, playersForYear(state, y).filter((p) => !pSet || pSet.has(p.id))]));
    const playerById = new Map(state.players.map((p) => [p.id, p]));
    const catById = new Map(state.categories.map((c) => [c.id, c]));

    function categoryKeys() {
      const totals = new Map();
      for (const e of rows) totals.set(e.categoryId, (totals.get(e.categoryId) || 0) + Math.abs(value(e)));
      return state.categories.filter((c) => totals.has(c.id)).sort((a, b) => totals.get(b.id) - totals.get(a.id)).map((c) => c.id);
    }
    function playerKeys() {
      const ids = new Set(rows.map((e) => e.playerId));
      if (groupBy === 'player' || seriesBy === 'player') {
        for (const list of includedByYear.values()) for (const p of list) ids.add(p.id);
      }
      return state.players.filter((p) => ids.has(p.id)).map((p) => p.id);
    }
    const monthOrder = U.periodMonths(sm);
    const dims = {
      year: { keyOf: (e) => U.periodOf(e.date, sm), keys: () => years, label: (y) => U.periodLabel(y, sm) },
      month: { keyOf: (e) => U.periodMonthIndex(e.date, sm), keys: () => monthOrder.map((_, i) => i), label: (i) => U.MONTHS_SHORT[monthOrder[i] - 1] },
      category: { keyOf: (e) => e.categoryId, keys: categoryKeys, label: (id) => (catById.get(id) || { name: 'Unknown' }).name },
      player: { keyOf: (e) => e.playerId, keys: playerKeys, label: (id) => (playerById.get(id) || { name: 'Unknown' }).name },
    };

    const xDim = dims[groupBy] || dims.year;
    const xKeys = xDim.keys();
    const xIndex = new Map(xKeys.map((k, i) => [k, i]));
    const empty = () => xKeys.map(() => 0);
    let series;

    if (seriesBy === 'none' || seriesBy === 'budgetVsSpent') {
      const spent = empty();
      for (const e of rows) {
        const i = xIndex.get(xDim.keyOf(e));
        if (i != null) spent[i] += value(e);
      }
      series = [{ key: 'total', kind: 'total', label: measure === 'count' ? 'Expenses' : 'Spent', data: spent }];
      if (seriesBy === 'budgetVsSpent') {
        const budget = empty();
        if (groupBy === 'year') {
          xKeys.forEach((y, i) => {
            budget[i] = U.sumBy(includedByYear.get(y) || [], (p) => budgetFor(p, y).cents);
          });
        } else {
          xKeys.forEach((id, i) => {
            for (const y of years) {
              if ((includedByYear.get(y) || []).some((p) => p.id === id)) budget[i] += budgetFor(playerById.get(id), y).cents;
            }
          });
        }
        series = [
          { key: 'budget', kind: 'budget', label: 'Budget', data: budget },
          { key: 'spent', kind: 'spent', label: 'Spent', data: spent },
        ];
      }
    } else {
      const sDim = dims[seriesBy];
      const sKeys = sDim.keys();
      const sIndex = new Map(sKeys.map((k, i) => [k, i]));
      series = sKeys.map((k) => ({ key: k, kind: seriesBy, label: sDim.label(k), data: empty() }));
      for (const e of rows) {
        const xi = xIndex.get(xDim.keyOf(e));
        const si = sIndex.get(sDim.keyOf(e));
        if (xi != null && si != null) series[si].data[xi] += value(e);
      }
    }

    // Months that haven't happened yet are blank rather than zero.
    if (groupBy === 'month') {
      const curMonth = U.periodMonthIndex(today, sm);
      for (const s of series) {
        const year = seriesBy === 'year' ? s.key : years.length === 1 ? years[0] : null;
        if (year == null) {
          if (years.every((y) => y >= cur)) s.data = s.data.map((v, i) => (years[0] > cur || i > curMonth ? null : v));
          continue;
        }
        if (year > cur) s.data = s.data.map(() => null);
        else if (year === cur) s.data = s.data.map((v, i) => (i > curMonth ? null : v));
      }
    }

    if (spec.cumulative && (groupBy === 'month' || groupBy === 'year')) {
      for (const s of series) {
        let running = 0;
        s.data = s.data.map((v) => (v == null ? null : (running += v)));
      }
    }

    const hasData = series.some((s) => s.data.some((v) => v != null && v !== 0));
    return {
      labels: xKeys.map(xDim.label),
      keys: xKeys,
      groupBy,
      seriesBy,
      measure,
      years,
      series,
      empty: !hasData,
    };
  }

  HB.calc = {
    FREQUENCIES,
    frequency,
    planOccurrence,
    planIsFinished,
    planStatus,
    planNextPayment,
    planLastDate,
    planUpcoming,
    planCountThrough,
    planMonthlyEquivalent,
    planTotal,
    seasonStart,
    currentYear,
    yearRange,
    yearLabel,
    yearOf,
    budgetFor,
    expensesForYear,
    scheduledForYear,
    playersForYear,
    categoryTotals,
    monthTotals,
    budgetStatus,
    yearSummary,
    spentToDate,
    dataYears,
    pickerYears,
    GROUP_OPTIONS,
    SERIES_OPTIONS,
    CHART_TYPES,
    effectiveSeries,
    aggregate,
  };
})();
