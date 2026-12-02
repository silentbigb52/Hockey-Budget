/* Year over year: compare spending and budgets across years with highlights, tables and custom charts. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const DASH = '<span class="muted">-</span>';
  const FOCUS_TTL = 1500;
  let chartQueue = [];
  let pendingFocus = null;

  const getView = () => HB.app.view('years', { years: null, players: [], tables: {} });

  /* ---------- Small helpers ---------- */
  function optionLabel(list, id) {
    const found = list.find((o) => o.id === id);
    return found ? found.label : String(id);
  }

  function listText(items) {
    if (items.length <= 2) return items.join(' and ');
    return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  }

  function namesText(names, noun) {
    return names.length <= 3 ? listText(names) : `${fmt.number(names.length)} ${noun}`;
  }

  function countText(n, singular, pluralForm) {
    return `${fmt.number(n)} ${n === 1 ? singular : pluralForm || `${singular}s`}`;
  }

  const round1 = (x) => Math.round(x * 10) / 10;
  const pctChange = (now, before) => (before > 0 && now != null ? round1(((now - before) / before) * 100) : '');
  const sumOf = (list, f) => list.reduce((s, x) => s + f(x), 0);

  // Chart ids can be any string after a restore, so DOM ids use a sanitized key.
  const domKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');
  const cardId = (id) => `yoy-card-${domKey(id)}`;
  const canvasId = (id) => `yoy-chart-${domKey(id)}`;
  const findChart = (id) => store.state.charts.find((c) => c.id === id) || null;

  // Focus to move after the next render. The app restores focus first, so this is applied a frame later.
  function setFocus(target) {
    pendingFocus = { ...target, at: Date.now() };
  }

  function chartFocusTarget(id, which) {
    return () => {
      const card = document.getElementById(cardId(id));
      if (!card) return document.getElementById('yoy-new-chart');
      return which === 'edit' ? card.querySelector('[data-action="yoy-edit-chart"]') : card.querySelector('details.menu > summary');
    };
  }

  function applyFocus(target) {
    if (target.scrollId) {
      const card = document.getElementById(target.scrollId);
      if (card) card.scrollIntoView({ block: target.block || 'nearest', behavior: HB.theme.animationsEnabled() ? 'smooth' : 'auto' });
    }
    const el = target.find ? target.find() : null;
    if (el && !el.disabled) el.focus({ preventScroll: !!target.scrollId });
  }

  /* ---------- Model ---------- */
  // Archived players stay in the filter only if they have expenses to compare.
  function filterPlayers(state) {
    const withExpenses = new Set(state.expenses.map((e) => e.playerId));
    return state.players.filter((p) => !p.archived || withExpenses.has(p.id));
  }

  // [] means every player.
  function selectedPlayerIds(v, shown) {
    const ids = new Set(shown.map((p) => p.id));
    const valid = (v.players || []).filter((id) => ids.has(id));
    return valid.length === shown.length ? [] : valid;
  }

  // Defaults to the last three years up to the current one.
  function selectedYears(v, avail, cur) {
    if (Array.isArray(v.years)) {
      const valid = v.years.filter((y) => avail.includes(y));
      if (valid.length) return valid.sort((a, b) => a - b);
    }
    return avail.filter((y) => y <= cur).slice(-3);
  }

  function buildModel(state) {
    const v = getView();
    const cur = calc.currentYear(state);
    const avail = calc.dataYears(state);
    const shownPlayers = filterPlayers(state);
    const playerIds = selectedPlayerIds(v, shownPlayers);
    const cache = new Map();
    const m = {
      v,
      state,
      cur,
      today: U.todayISO(),
      sm: calc.seasonStart(state),
      avail,
      years: selectedYears(v, avail, cur),
      shownPlayers,
      playerIds,
      summary(y) {
        if (!cache.has(y)) cache.set(y, calc.yearSummary(state, y, { playerIds }));
        return cache.get(y);
      },
      label: (y) => calc.yearLabel(state, y),
    };
    m.pair = comparisonPair(m);
    return m;
  }

  function categoryCents(m, expenses, cutoff) {
    const valid = new Set(m.state.categories.map((c) => c.id));
    const map = new Map();
    for (const e of expenses) {
      if ((cutoff && e.date > cutoff) || !valid.has(e.categoryId)) continue;
      map.set(e.categoryId, (map.get(e.categoryId) || 0) + e.amount);
    }
    return map;
  }

  // The two years used for category changes: the last two completed years, or the last two with data
  // (cut to the same point in the year when the later one is still in progress).
  function comparisonPair(m) {
    const candidates = m.years.filter((y) => y <= m.cur && m.summary(y).totals.count > 0);
    if (candidates.length < 2) return null;
    const completed = candidates.filter((y) => y < m.cur);
    const [a, b] = completed.length >= 2 ? completed.slice(-2) : candidates.slice(-2);
    const partial = b === m.cur;
    let cutA = null;
    if (partial) cutA = U.addDays(U.periodStart(a, m.sm), U.daysBetween(U.periodStart(m.cur, m.sm), m.today));
    const before = categoryCents(m, m.summary(a).expenses, cutA);
    const now = categoryCents(m, m.summary(b).expenses, partial ? m.today : null);
    const total = (map) => [...map.values()].reduce((s, c) => s + c, 0);
    return { a, b, partial, before, now, totalBefore: total(before), totalNow: total(now) };
  }

  function changeHtml(now, before, { newBadge = false } = {}) {
    if (now == null || before == null || before < 0 || (now === 0 && before === 0)) return '';
    if (before === 0) return newBadge ? '<span class="badge info">New</span>' : '';
    const diff = now - before;
    const ratio = diff / before;
    const title = esc(`${diff >= 0 ? '+' : '-'}${fmt.money(Math.abs(diff))}`);
    if (Math.abs(ratio) < 0.005) return `<span class="change muted" title="${title}">±0%</span>`;
    const up = ratio > 0;
    return `<span class="change ${up ? 'change-up' : 'change-down'}" title="${title}">${ui.icon(up ? 'up' : 'down')}<span class="sr-only">${
      up ? 'Up ' : 'Down '
    }</span>${esc(fmt.percent(Math.abs(ratio)))}</span>`;
  }

  /* ---------- Sections ---------- */
  function intro(m) {
    const season = m.sm !== 1 ? ` Seasons run ${U.MONTHS_LONG[m.sm - 1]} to ${U.MONTHS_LONG[(m.sm + 10) % 12]}.` : '';
    return `<div class="page-intro"><p>Compare spending, budgets and categories across years. Pick the years and players to include, then build your own charts.${esc(
      season
    )}</p></div>`;
  }

  function filters(m) {
    let yearBtn = '';
    if (m.years.length < m.avail.length) {
      yearBtn = '<button type="button" class="btn subtle small" id="yoy-years-btn" data-action="yoy-all-years">Select all</button>';
    } else if (m.avail.length > 3) {
      yearBtn = '<button type="button" class="btn subtle small" id="yoy-years-btn" data-action="yoy-recent-years">Last 3 years only</button>';
    }
    const yearChips = m.avail
      .map(
        (y) =>
          `<label class="chip"><input type="checkbox" id="yoy-year-${y}" data-change="yoy-year" value="${y}"${m.years.includes(y) ? ' checked' : ''}>${esc(
            m.label(y)
          )}</label>`
      )
      .join('');
    let players = '';
    if (m.shownPlayers.length > 1) {
      const all = !m.playerIds.length;
      const chips = m.shownPlayers
        .map(
          (p) =>
            `<label class="chip"><input type="checkbox" id="yoy-player-${domKey(p.id)}" data-change="yoy-player" value="${esc(p.id)}"${
              all || m.playerIds.includes(p.id) ? ' checked' : ''
            }><span class="dot" style="--dot:${esc(p.color)}"></span>${esc(p.name)}${p.archived ? ' <span class="muted">(archived)</span>' : ''}</label>`
        )
        .join('');
      const btn = all ? '' : '<button type="button" class="btn subtle small" id="yoy-players-btn" data-action="yoy-all-players">Select all</button>';
      players = `<div class="group" role="group" aria-labelledby="yoy-players-label"><span class="label" id="yoy-players-label">Players</span><div class="chips">${chips}${btn}</div></div>`;
    }
    return `<section class="card filter-bar" aria-label="Years and players to compare"><div class="group" role="group" aria-labelledby="yoy-years-label"><span class="label" id="yoy-years-label">Years</span><div class="chips">${yearChips}${yearBtn}</div></div>${players}</section>`;
  }

  function yearCard(m, y) {
    const s = m.summary(y);
    const t = s.totals;
    const isCur = y === m.cur;
    const future = y > m.cur;
    const badge = isCur ? '<span class="badge accent">In progress</span>' : future ? '<span class="badge info">Upcoming</span>' : '';
    let budget;
    if (t.budget > 0) {
      const status =
        y < m.cur ? (t.status === 'over' ? '<span class="badge over">Over budget</span>' : '<span class="badge ok">Within budget</span>') : ui.statusBadge(t.status);
      budget = `<div class="year-budget"><div class="year-line"><span>${esc(fmt.percent(t.ratio))} of ${esc(fmt.money(t.budget))} budget</span>${status}</div>${ui.progress(
        t.ratio,
        t.status,
        `${fmt.percent(t.ratio)} of the ${s.label} budget used`
      )}</div>`;
    } else {
      budget = '<div class="year-line muted">No budget set</div>';
    }
    const scheduled =
      (isCur || future) && t.scheduled > 0 ? `<div class="year-line muted">${ui.icon('clock')}<span>${esc(fmt.money(t.scheduled))} more scheduled</span></div>` : '';
    let change = '';
    if (isCur) {
      const html = changeHtml(calc.spentToDate(m.state, y, m.today, m.playerIds), calc.spentToDate(m.state, y - 1, m.today, m.playerIds));
      if (html) change = `<div class="year-line">${html}<span class="muted">vs. the same point in ${esc(m.label(y - 1))}</span></div>`;
    } else if (!future) {
      const html = changeHtml(t.spent, m.summary(y - 1).totals.spent);
      if (html) change = `<div class="year-line">${html}<span class="muted">vs. ${esc(m.label(y - 1))}</span></div>`;
    }
    const top = s.byCategory[0];
    const foot = t.count ? `${esc(countText(t.count, 'expense'))}${top && top.cents > 0 ? ` · most on ${esc(top.category.name)}` : ''}` : 'No expenses';
    const player = m.playerIds.length === 1 ? ` data-player="${esc(m.playerIds[0])}"` : '';
    const view = t.count
      ? `<button type="button" class="btn subtle small" data-action="view-expenses" data-year="${y}"${player} aria-label="View ${esc(s.label)} expenses">View</button>`
      : '';
    return `<article class="card year-card" aria-labelledby="yoy-card-title-${y}">
      <div class="year-title"><h3 id="yoy-card-title-${y}">${esc(s.label)}</h3>${badge}</div>
      <div><div class="big">${esc(fmt.money(t.spent))}</div><div class="year-sub">${isCur ? 'spent so far' : 'spent'}</div></div>
      ${budget}${scheduled}${change}
      <div class="year-foot"><span>${foot}</span>${view}</div>
    </article>`;
  }

  function highlights(m) {
    const items = [];
    const add = (iconName, html) => items.push(`<li>${ui.icon(iconName)}<span>${html}</span></li>`);
    const L = (y) => esc(m.label(y));
    const M = (c) => `<strong>${esc(fmt.money(c))}</strong>`;
    const completed = m.years.filter((y) => y < m.cur && m.summary(y).totals.count > 0);

    // Current year so far vs. the same point last year, and where it's heading.
    if (m.years.includes(m.cur)) {
      const now = calc.spentToDate(m.state, m.cur, m.today, m.playerIds);
      const before = calc.spentToDate(m.state, m.cur - 1, m.today, m.playerIds);
      if (before > 0) {
        const r = (now - before) / before;
        if (Math.abs(r) < 0.005) add('trend', `So far in ${L(m.cur)} you've spent ${M(now)}, about the same as by this point in ${L(m.cur - 1)}.`);
        else
          add(
            'trend',
            `So far in ${L(m.cur)} you've spent ${M(now)}, ${esc(fmt.percent(Math.abs(r)))} ${r > 0 ? 'more' : 'less'} than by this point in ${L(m.cur - 1)} (${esc(
              fmt.money(before)
            )}).`
          );
      } else if (now > 0 && m.summary(m.cur - 1).totals.count > 0) {
        add('trend', `So far in ${L(m.cur)} you've spent ${M(now)}. By this point in ${L(m.cur - 1)} nothing had been spent yet.`);
      }
      const t = m.summary(m.cur).totals;
      if (t.scheduled > 0) {
        let tail = '';
        if (t.budget > 0)
          tail = t.projected > t.budget ? `, ${M(t.projected - t.budget)} over the ${esc(fmt.money(t.budget))} budget` : `, leaving ${M(t.budget - t.projected)} of the budget`;
        add('calendar', `With scheduled plan payments, ${L(m.cur)} is on track to reach ${M(t.projected)}${tail}.`);
      } else if (t.budget > 0) {
        if (t.remaining >= 0) add('wallet', `${M(t.remaining)} is left in the ${L(m.cur)} budget.`);
        else add('alert', `${L(m.cur)} is ${M(-t.remaining)} over budget.`);
      }
    }

    // The last two completed years.
    if (completed.length >= 2) {
      const [a, b] = completed.slice(-2);
      const ta = m.summary(a).totals.spent;
      const tb = m.summary(b).totals.spent;
      if (ta > 0) {
        const r = (tb - ta) / ta;
        const text = Math.abs(r) < 0.005 ? 'about the same as' : `${esc(fmt.percent(Math.abs(r)))} ${r > 0 ? 'more than' : 'less than'}`;
        add('years', `You spent ${M(tb)} in ${L(b)}, ${text} in ${L(a)} (${esc(fmt.money(ta))}).`);
      }
    }

    // Biggest category changes between the comparison years (changes under $1 are ignored).
    const p = m.pair;
    if (p) {
      const ids = new Set([...p.before.keys(), ...p.now.keys()]);
      const changes = [...ids].map((id) => ({ id, diff: (p.now.get(id) || 0) - (p.before.get(id) || 0) }));
      const up = changes.filter((c) => c.diff >= 100).sort((x, y) => y.diff - x.diff)[0];
      const down = p.partial ? null : changes.filter((c) => c.diff <= -100).sort((x, y) => x.diff - y.diff)[0];
      const since = p.partial ? `the same point in ${L(p.a)}` : L(p.a);
      if (up) add('up', `The biggest increase was ${esc(store.category(up.id).name)}: up ${M(up.diff)} in ${L(p.b)}${p.partial ? ' so far' : ''} compared with ${since}.`);
      if (down) add('down', `The biggest drop was ${esc(store.category(down.id).name)}: down ${M(-down.diff)} in ${L(p.b)} compared with ${since}.`);
    }

    // Most expensive completed year and the average.
    if (completed.length >= 3) {
      const totals = completed.map((y) => ({ y, c: m.summary(y).totals.spent }));
      const top = totals.reduce((x, y) => (y.c > x.c ? y : x));
      const avg = Math.round(sumOf(totals, (t) => t.c) / totals.length);
      add('chart', `${L(top.y)} was the most expensive year at ${M(top.c)}. The average across ${fmt.number(totals.length)} completed years is ${M(avg)}.`);
    }

    // Budget record for completed years that had a budget.
    const budgeted = completed.filter((y) => m.summary(y).totals.budget > 0);
    if (budgeted.length >= 2) {
      const over = budgeted.filter((y) => m.summary(y).totals.spent > m.summary(y).totals.budget);
      if (!over.length) add('shield', `You stayed within budget in all ${fmt.number(budgeted.length)} completed years that had a budget.`);
      else if (over.length === budgeted.length) add('alert', `Spending went over budget in each of the ${fmt.number(budgeted.length)} completed years that had a budget.`);
      else
        add(
          'shield',
          `You stayed within budget in ${fmt.number(budgeted.length - over.length)} of ${fmt.number(budgeted.length)} completed years that had a budget. ${listText(
            over.map(L)
          )} went over.`
        );
    }

    // Who accounts for the most spending in the latest year.
    if (m.playerIds.length !== 1) {
      const latest = [...m.years].reverse().find((y) => y <= m.cur && m.summary(y).totals.spent > 0);
      if (latest) {
        const s = m.summary(latest);
        const rows = s.rows.filter((r) => r.spent > 0);
        if (rows.length >= 2) {
          const top = rows.reduce((x, y) => (y.spent > x.spent ? y : x));
          add('players', `${esc(top.player.name)} accounts for ${esc(fmt.percent(top.spent / s.totals.spent))} of spending in ${L(latest)} (${M(top.spent)}).`);
        }
      }
    }

    // The month that usually costs the most.
    if (completed.length >= 2) {
      const wins = new Map();
      for (const y of completed) {
        const months = m.summary(y).byMonth;
        let best = -1;
        months.forEach((c, i) => {
          if (c > 0 && (best < 0 || c > months[best])) best = i;
        });
        if (best >= 0) wins.set(best, (wins.get(best) || 0) + 1);
      }
      const [idx, n] = [...wins.entries()].sort((a, b) => b[1] - a[1])[0] || [];
      if (idx != null && n >= 2) {
        const month = U.periodMonths(m.sm)[idx];
        add('calendar', `${U.MONTHS_LONG[month - 1]} was the most expensive month in ${fmt.number(n)} of ${fmt.number(completed.length)} completed years.`);
      }
    }

    const shown = items.slice(0, 7);
    if (shown.length < 7) {
      const hasEarlier = m.state.expenses.some((e) => e.date < U.periodStart(m.cur, m.sm));
      const withData = m.years.filter((y) => m.summary(y).totals.count > 0);
      if (!hasEarlier) shown.push(`<li>${ui.icon('info')}<span class="muted">Add expenses from earlier years to compare them with this one.</span></li>`);
      else if (withData.length < 2) shown.push(`<li>${ui.icon('info')}<span class="muted">Pick two or more years with expenses to compare them.</span></li>`);
    }
    return shown;
  }

  function highlightsCard(m) {
    const items = highlights(m);
    return `<section class="card" aria-labelledby="yoy-highlights-title"><div class="card-header"><h2 id="yoy-highlights-title">Highlights</h2></div>${
      items.length ? `<ul class="insights">${items.join('')}</ul>` : '<p class="muted">Nothing to highlight yet.</p>'
    }</section>`;
  }

  function yearRows(m) {
    return m.years.map((y) => {
      const s = m.summary(y);
      const ytd = y <= m.cur ? calc.spentToDate(m.state, y, m.today, m.playerIds) : null;
      let vsNow = null;
      let vsBefore = null;
      if (y === m.cur) {
        vsNow = ytd;
        vsBefore = calc.spentToDate(m.state, y - 1, m.today, m.playerIds);
      } else if (y < m.cur) {
        vsNow = s.totals.spent;
        vsBefore = m.summary(y - 1).totals.spent;
      }
      return { y, label: s.label, t: s.totals, ytd, vsNow, vsBefore };
    });
  }

  const showYtdColumn = (m) => m.years.includes(m.cur) && m.years.some((y) => y < m.cur);

  function leftHtml(budget, remaining) {
    if (!(budget > 0)) return DASH;
    return remaining >= 0 ? esc(fmt.money(remaining)) : `<span class="text-danger">${esc(fmt.money(-remaining))} over</span>`;
  }

  function yearTableCard(m) {
    const rows = yearRows(m);
    const showYtd = showYtdColumn(m);
    const head = `<tr><th scope="col">Year</th><th scope="col" class="num">Budget</th><th scope="col" class="num">Spent</th><th scope="col" class="num">Left / over</th><th scope="col" class="num">Used</th><th scope="col" class="num">Expenses</th>${
      showYtd ? '<th scope="col" class="num">Year to date</th>' : ''
    }<th scope="col" class="num">vs. prior year</th></tr>`;
    const body = rows
      .map((r) => {
        const t = r.t;
        const badge = r.y === m.cur ? ' <span class="badge accent">So far</span>' : r.y > m.cur ? ' <span class="badge info">Upcoming</span>' : '';
        const ytd = showYtd ? `<td class="num">${r.ytd == null ? DASH : esc(fmt.money(r.ytd))}</td>` : '';
        return `<tr><th scope="row"><span class="nowrap">${esc(r.label)}</span>${badge}</th><td class="num">${t.budget > 0 ? esc(fmt.money(t.budget)) : DASH}</td><td class="num">${esc(
          fmt.money(t.spent)
        )}</td><td class="num">${leftHtml(t.budget, t.remaining)}</td><td class="num">${t.budget > 0 ? esc(fmt.percent(t.ratio)) : DASH}</td><td class="num">${esc(
          fmt.number(t.count)
        )}</td>${ytd}<td class="num">${changeHtml(r.vsNow, r.vsBefore) || DASH}</td></tr>`;
      })
      .join('');
    let foot = '';
    if (rows.length > 1) {
      const allBudget = rows.every((r) => r.t.budget > 0);
      const tb = sumOf(rows, (r) => r.t.budget);
      const ts = sumOf(rows, (r) => r.t.spent);
      foot = `<tfoot><tr><th scope="row">Total</th><td class="num">${allBudget ? esc(fmt.money(tb)) : ''}</td><td class="num">${esc(fmt.money(ts))}</td><td class="num">${
        allBudget ? leftHtml(tb, tb - ts) : ''
      }</td><td class="num">${allBudget ? esc(fmt.percent(ts / tb)) : ''}</td><td class="num">${esc(fmt.number(sumOf(rows, (r) => r.t.count)))}</td>${
        showYtd ? '<td></td>' : ''
      }<td></td></tr></tfoot>`;
    }
    const notes = [];
    if (m.years.includes(m.cur)) notes.push(`${m.label(m.cur)} is still in progress, so it's compared with the same point in ${m.label(m.cur - 1)}.`);
    if (showYtd) notes.push('"Year to date" is what was spent by the same point in each year.');
    notes.push('Budgets carry forward from the last year one was set.');
    return `<section class="card" aria-labelledby="yoy-table-title"><div class="card-header"><h2 id="yoy-table-title">Year by year</h2><div class="actions"><button type="button" class="btn subtle small" id="yoy-export-years" data-action="yoy-export" data-table="years" aria-label="Download CSV of the year-by-year table">${ui.icon(
      'download'
    )}<span>Download CSV</span></button></div></div><div class="table-wrap"><table class="table compact"><caption class="sr-only">Budget and spending for each selected year</caption><thead>${head}</thead><tbody>${body}</tbody>${foot}</table></div><p class="table-note">${esc(
      notes.join(' ')
    )}</p></section>`;
  }

  /* ---------- Charts ---------- */
  function describeChart(m, chart, result) {
    const parts = [listText((result.years || m.years).map((y) => m.label(y)))];
    if (chart.playerIds.length) {
      parts.push(namesText(chart.playerIds.map((id) => (store.player(id) || {}).name || 'Unknown'), 'players'));
    } else if (m.playerIds.length) {
      parts.push(namesText(m.playerIds.map((id) => (store.player(id) || {}).name || 'Unknown'), 'players'));
    } else {
      parts.push('All players');
    }
    if (chart.categoryIds.length) parts.push(namesText(chart.categoryIds.map((id) => store.category(id).name), 'categories'));
    if (result.measure === 'count') parts.push('Number of expenses');
    if (chart.cumulative && (chart.groupBy === 'month' || chart.groupBy === 'year')) parts.push('Running total');
    return parts.join(' · ');
  }

  function chartCard(m, chart, index, count) {
    const key = domKey(chart.id);
    const result = calc.aggregate(m.state, chart, { years: m.years, playerIds: m.playerIds });
    const showTable = !!m.v.tables[chart.id] && !result.empty;
    const subId = `yoy-sub-${key}`;
    const data = { 'data-id': chart.id };
    const menu = ui.menu(`More options for ${chart.title}`, [
      { label: 'Edit chart', action: 'yoy-edit-chart', icon: 'edit', data },
      { label: 'Duplicate', action: 'yoy-duplicate-chart', icon: 'copy', data },
      { label: showTable ? 'Hide data table' : 'Show data table', action: 'yoy-toggle-table', icon: 'table', data, disabled: result.empty },
      { label: 'Download image', action: 'yoy-download-chart', icon: 'download', data, disabled: result.empty },
      { label: 'Move earlier', action: 'yoy-move-chart', icon: 'up', data: { ...data, 'data-delta': -1 }, disabled: index === 0 },
      { label: 'Move later', action: 'yoy-move-chart', icon: 'down', data: { ...data, 'data-delta': 1 }, disabled: index === count - 1 },
      { label: 'Delete chart', action: 'yoy-delete-chart', icon: 'trash', danger: true, data },
    ]);
    let box;
    if (result.empty) {
      const labels = listText((result.years || m.years).map((y) => m.label(y)));
      const filtered = chart.playerIds.length || chart.categoryIds.length || m.playerIds.length;
      box = `<div class="chart-box small"><div class="chart-empty">${esc(`No ${filtered ? 'matching ' : ''}expenses in ${labels}`)}</div></div>`;
    } else {
      box = `<div class="chart-box${chart.type === 'hbar' ? ' tall' : ''}"><canvas id="${canvasId(chart.id)}" role="img" aria-label="${esc(
        chart.title
      )} chart" aria-describedby="${subId}"></canvas></div>`;
      chartQueue.push({ id: canvasId(chart.id), spec: chart, result });
    }
    const table = showTable
      ? `<div class="chart-table">${HB.charts.tableHtml(result, { caption: optionLabel(calc.GROUP_OPTIONS, result.groupBy), cumulative: !!chart.cumulative })}</div>`
      : '';
    return `<section class="card chart-card" id="${cardId(chart.id)}" aria-labelledby="yoy-title-${key}"><div class="card-header"><h2 id="yoy-title-${key}">${esc(
      chart.title
    )}</h2><div class="actions"><button type="button" class="icon-btn" data-action="yoy-edit-chart" data-id="${esc(chart.id)}" aria-label="Edit ${esc(
      chart.title
    )}" title="Edit chart">${ui.icon('edit')}</button>${menu}</div></div><p class="card-sub" id="${subId}">${esc(describeChart(m, chart, result))}</p>${box}${table}</section>`;
  }

  function chartsSection(m) {
    const charts = m.state.charts;
    const head = `<div class="section-head"><div><h2 class="section-title" id="yoy-charts-title">Charts</h2><p class="card-sub">Charts follow the years and players picked above unless you choose them in the chart.</p></div><div class="actions"><button type="button" class="btn primary small" id="yoy-new-chart" data-action="yoy-new-chart">${ui.icon(
      'plus'
    )}<span>New chart</span></button>${ui.menu('More chart options', [{ label: 'Restore default charts', action: 'yoy-reset-charts', icon: 'reset' }])}</div></div>`;
    const body = charts.length
      ? `<div class="grid grid-2">${charts.map((c, i) => chartCard(m, c, i, charts.length)).join('')}</div>`
      : `<div class="card">${ui.emptyState({
          iconName: 'chart',
          title: 'No charts yet',
          text: 'Build a chart to compare years, months, categories or players.',
          actions: `<button type="button" class="btn primary small" data-action="yoy-new-chart">${ui.icon(
            'plus'
          )}<span>New chart</span></button><button type="button" class="btn ghost small" data-action="yoy-reset-charts">Restore default charts</button>`,
        })}</div>`;
    return `<section class="stack" aria-labelledby="yoy-charts-title">${head}${body}</section>`;
  }

  /* ---------- Breakdown tables ---------- */
  function exportButton(id, table, label) {
    return `<button type="button" class="btn subtle small" id="${id}" data-action="yoy-export" data-table="${table}" aria-label="${esc(label)}">${ui.icon(
      'download'
    )}<span>Download CSV</span></button>`;
  }

  function categoryData(m) {
    const perYear = new Map(m.years.map((y) => [y, new Map(m.summary(y).byCategory.map((c) => [c.category.id, c.cents]))]));
    const total = (c) => m.years.reduce((s, y) => s + (perYear.get(y).get(c.id) || 0), 0);
    const cats = m.state.categories.filter((c) => m.years.some((y) => perYear.get(y).has(c.id))).sort((a, b) => total(b) - total(a));
    return { perYear, cats, total };
  }

  function pairHeader(m, p) {
    return `${esc(m.label(p.a))} <span aria-hidden="true">→</span><span class="sr-only">to</span> ${esc(m.label(p.b))}${p.partial ? ' <span class="muted">(so far)</span>' : ''}`;
  }

  function categoryTableCard(m) {
    const { perYear, cats, total } = categoryData(m);
    const title = '<div class="card-header"><h2 id="yoy-cat-title">Spending by category</h2>';
    if (!cats.length) {
      return `<section class="card" aria-labelledby="yoy-cat-title">${title}</div><p class="muted">No expenses in the selected years.</p></section>`;
    }
    const multi = m.years.length > 1;
    const p = m.pair;
    const head = `<tr><th scope="col">Category</th>${m.years.map((y) => `<th scope="col" class="num">${esc(m.label(y))}</th>`).join('')}${
      multi ? '<th scope="col" class="num">Total</th>' : ''
    }${p ? `<th scope="col" class="num">${pairHeader(m, p)}</th>` : ''}</tr>`;
    const body = cats
      .map((c) => {
        const cells = m.years
          .map((y) => {
            const v = perYear.get(y).get(c.id);
            return `<td class="num">${v == null ? DASH : esc(fmt.money(v))}</td>`;
          })
          .join('');
        const change = p ? `<td class="num">${changeHtml(p.now.get(c.id) || 0, p.before.get(c.id) || 0, { newBadge: true }) || DASH}</td>` : '';
        return `<tr><th scope="row">${ui.categoryTag(c)}</th>${cells}${multi ? `<td class="num strong">${esc(fmt.money(total(c)))}</td>` : ''}${change}</tr>`;
      })
      .join('');
    const yearTotal = (y) => [...perYear.get(y).values()].reduce((s, v) => s + v, 0);
    const foot = `<tfoot><tr><th scope="row">Total</th>${m.years.map((y) => `<td class="num">${esc(fmt.money(yearTotal(y)))}</td>`).join('')}${
      multi ? `<td class="num">${esc(fmt.money(sumOf(m.years, yearTotal)))}</td>` : ''
    }${p ? `<td class="num">${changeHtml(p.totalNow, p.totalBefore) || DASH}</td>` : ''}</tr></tfoot>`;
    let note = '';
    if (p) {
      note = p.partial
        ? `The last column compares ${m.label(p.a)} and ${m.label(p.b)} up to the same point in the year.`
        : `The last column compares ${m.label(p.a)} with ${m.label(p.b)}.`;
    }
    return `<section class="card" aria-labelledby="yoy-cat-title">${title}<div class="actions">${exportButton(
      'yoy-export-categories',
      'categories',
      'Download CSV of spending by category'
    )}</div></div><div class="table-wrap"><table class="table compact"><caption class="sr-only">Spending by category in each selected year</caption><thead>${head}</thead><tbody>${body}</tbody>${foot}</table></div>${
      note ? `<p class="table-note">${esc(note)}</p>` : ''
    }</section>`;
  }

  function playerData(m) {
    const rowsByYear = new Map(m.years.map((y) => [y, new Map(m.summary(y).rows.map((r) => [r.player.id, r]))]));
    const players = m.state.players.filter((p) => m.years.some((y) => rowsByYear.get(y).has(p.id)));
    return { rowsByYear, players };
  }

  function playerTableCard(m) {
    const { rowsByYear, players } = playerData(m);
    if (players.length < 2) return '';
    const multi = m.years.length > 1;
    const head = `<tr><th scope="col">Player</th>${m.years.map((y) => `<th scope="col" class="num">${esc(m.label(y))}</th>`).join('')}${
      multi ? '<th scope="col" class="num">Total</th>' : ''
    }</tr>`;
    const cell = (spent, budget) => {
      if (!(budget > 0)) return esc(fmt.money(spent));
      const over = spent > budget;
      return `${esc(fmt.money(spent))}<div class="cell-sub${over ? ' text-danger' : ''}">${over ? 'over' : 'of'} ${esc(fmt.money(budget))}</div>`;
    };
    const body = players
      .map((p) => {
        const cells = m.years
          .map((y) => {
            const r = rowsByYear.get(y).get(p.id);
            return `<td class="num">${r ? cell(r.spent, r.budget.cents) : DASH}</td>`;
          })
          .join('');
        const total = m.years.reduce((s, y) => s + ((rowsByYear.get(y).get(p.id) || {}).spent || 0), 0);
        return `<tr><th scope="row">${ui.playerTag(p)}</th>${cells}${multi ? `<td class="num strong">${esc(fmt.money(total))}</td>` : ''}</tr>`;
      })
      .join('');
    const foot = `<tfoot><tr><th scope="row">Total</th>${m.years
      .map((y) => {
        const t = m.summary(y).totals;
        return `<td class="num">${cell(t.spent, t.budget)}</td>`;
      })
      .join('')}${multi ? `<td class="num">${esc(fmt.money(sumOf(m.years, (y) => m.summary(y).totals.spent)))}</td>` : ''}</tr></tfoot>`;
    return `<section class="card" aria-labelledby="yoy-player-title"><div class="card-header"><h2 id="yoy-player-title">Spending by player</h2><div class="actions">${exportButton(
      'yoy-export-players',
      'players',
      'Download CSV of spending by player'
    )}</div></div><div class="table-wrap"><table class="table compact"><caption class="sr-only">Spending by player in each selected year</caption><thead>${head}</thead><tbody>${body}</tbody>${foot}</table></div><p class="table-note">Each player's budget for the year is shown under the amount spent.</p></section>`;
  }

  function breakdowns(m) {
    const cat = categoryTableCard(m);
    const ply = playerTableCard(m);
    if (!ply) return cat;
    return m.years.length <= 2 ? `<div class="grid grid-2">${cat}${ply}</div>` : `${cat}${ply}`;
  }

  /* ---------- CSV export ---------- */
  function csvYears(m) {
    const cur = m.state.settings.currency;
    const rows = yearRows(m);
    const showYtd = showYtdColumn(m);
    const head = ['Year', `Budget (${cur})`, `Spent (${cur})`, `Left (${cur})`, 'Budget used (%)', 'Expenses'];
    if (showYtd) head.push(`Year to date (${cur})`);
    head.push('Change vs. prior year (%)', 'Status');
    const out = [head];
    for (const r of rows) {
      const t = r.t;
      const hasBudget = t.budget > 0;
      const row = [r.label, hasBudget ? t.budget / 100 : '', t.spent / 100, hasBudget ? t.remaining / 100 : '', hasBudget ? round1(t.ratio * 100) : '', t.count];
      if (showYtd) row.push(r.ytd == null ? '' : r.ytd / 100);
      row.push(pctChange(r.vsNow, r.vsBefore), r.y === m.cur ? 'In progress (change is year to date)' : r.y > m.cur ? 'Upcoming' : 'Complete');
      out.push(row);
    }
    return out;
  }

  function csvCategories(m) {
    const cur = m.state.settings.currency;
    const { perYear, cats, total } = categoryData(m);
    const multi = m.years.length > 1;
    const p = m.pair;
    const head = ['Category', ...m.years.map((y) => `${m.label(y)} (${cur})`)];
    if (multi) head.push(`Total (${cur})`);
    if (p) head.push(`Change ${m.label(p.a)} to ${m.label(p.b)}${p.partial ? ' so far' : ''} (%)`);
    const out = [head];
    for (const c of cats) {
      const row = [c.name, ...m.years.map((y) => (perYear.get(y).get(c.id) || 0) / 100)];
      if (multi) row.push(total(c) / 100);
      if (p) row.push(pctChange(p.now.get(c.id) || 0, p.before.get(c.id) || 0));
      out.push(row);
    }
    return out;
  }

  function csvPlayers(m) {
    const cur = m.state.settings.currency;
    const { rowsByYear, players } = playerData(m);
    const head = ['Player'];
    for (const y of m.years) head.push(`${m.label(y)} spent (${cur})`, `${m.label(y)} budget (${cur})`);
    if (m.years.length > 1) head.push(`Total spent (${cur})`);
    const out = [head];
    for (const p of players) {
      const row = [p.name];
      let total = 0;
      for (const y of m.years) {
        const r = rowsByYear.get(y).get(p.id);
        total += r ? r.spent : 0;
        row.push(r ? r.spent / 100 : '', r && r.budget.cents > 0 ? r.budget.cents / 100 : '');
      }
      if (m.years.length > 1) row.push(total / 100);
      out.push(row);
    }
    return out;
  }

  /* ---------- Chart builder ---------- */
  function autoTitle(spec) {
    const group = optionLabel(calc.GROUP_OPTIONS, spec.groupBy).toLowerCase();
    const series = calc.effectiveSeries(spec);
    if (series === 'budgetVsSpent') return `Budget vs. spent by ${group}`;
    const running = spec.cumulative && (spec.groupBy === 'month' || spec.groupBy === 'year');
    const what = spec.measure === 'count' ? 'Number of expenses' : running ? 'Running total' : 'Spending';
    return series === 'none' ? `${what} by ${group}` : `${what} by ${group} and ${optionLabel(calc.SERIES_OPTIONS, series).toLowerCase()}`;
  }

  function chipHtml(name, value, label, checked, color) {
    return `<label class="chip"><input type="checkbox" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}>${
      color ? `<span class="dot" style="--dot:${esc(color)}"></span>` : ''
    }${esc(label)}</label>`;
  }

  function chartBuilder(existing) {
    const m = buildModel(store.state);
    const base = existing
      ? U.deepClone(existing)
      : { title: '', type: 'bar', groupBy: 'year', seriesBy: 'none', measure: 'spent', cumulative: false, years: null, playerIds: [], categoryIds: [] };
    const fixedAtStart = !!(base.years && base.years.length);
    let remembered = fixedAtStart ? base.years.slice() : m.years.slice();
    const yearPool = [...new Set([...m.avail, ...(base.years || [])])].sort((a, b) => a - b);
    const playerPool = m.state.players.filter((p) => m.shownPlayers.includes(p) || base.playerIds.includes(p.id));
    const categories = m.state.categories;
    let preview = null;
    let form = null;

    const typeRadios = calc.CHART_TYPES.map(
      (t) => `<label><input type="radio" name="chartType" value="${t.id}"${t.id === base.type ? ' checked' : ''}>${esc(t.label)}</label>`
    ).join('');
    const playersBlock =
      playerPool.length > 1
        ? `<fieldset><legend>Players</legend><div class="chips">${playerPool
            .map((p) => chipHtml('players', p.id, p.name, base.playerIds.includes(p.id), p.color))
            .join('')}</div><p class="hint">Leave all unselected to use the players picked on the page.</p></fieldset>`
        : '';
    const categoriesBlock = `<fieldset><legend>Categories</legend><div class="chips">${categories
      .map((c) => chipHtml('categories', c.id, c.name, base.categoryIds.includes(c.id), c.color))
      .join('')}</div><p class="hint">Leave all unselected to include every category.</p></fieldset>`;

    const body = `<div class="builder">
      <div class="builder-form">
        ${ui.field({ label: 'Title', name: 'chartTitle', id: 'cb-title', value: existing ? existing.title : '', extra: { maxlength: 80, autocomplete: 'off' }, hint: 'Leave blank to use the suggested title.' })}
        <fieldset><legend>Chart type</legend><div class="segmented">${typeRadios}</div></fieldset>
        <div class="form-grid">
          ${ui.field({ label: 'Show by', name: 'groupBy', id: 'cb-group', type: 'select', value: base.groupBy, options: ui.options(calc.GROUP_OPTIONS) })}
          ${ui.field({ label: 'Split by', name: 'seriesBy', id: 'cb-series', type: 'select', value: base.seriesBy, options: ui.options(calc.SERIES_OPTIONS) })}
          ${ui.field({
            label: 'Measure',
            name: 'measure',
            id: 'cb-measure',
            type: 'select',
            value: base.measure,
            options: [
              { value: 'spent', label: 'Amount spent' },
              { value: 'count', label: 'Number of expenses' },
            ],
          })}
          <div class="cb-check">${ui.checkbox({ label: 'Running total', name: 'cumulative', checked: !!base.cumulative, hint: 'Each point adds up everything before it.' })}</div>
        </div>
        <fieldset><legend>Years</legend>
          <div class="segmented"><label><input type="radio" name="yearMode" value="page"${fixedAtStart ? '' : ' checked'}>Years picked on the page</label><label><input type="radio" name="yearMode" value="fixed"${
            fixedAtStart ? ' checked' : ''
          }>Always these years</label></div>
          <div class="field cb-years" data-field="years"><div class="chips">${yearPool
            .map((y) => chipHtml('years', y, m.label(y), (fixedAtStart ? base.years : m.years).includes(y)))
            .join('')}</div><p class="error" role="alert" hidden></p></div>
        </fieldset>
        ${playersBlock}${categoriesBlock}
      </div>
      <div class="builder-preview">
        <p class="preview-label">Preview</p>
        <h3 id="cb-preview-title"></h3>
        <div class="chart-box"><canvas id="cb-preview" role="img" aria-label="Chart preview"></canvas><div class="chart-empty" id="cb-preview-empty" hidden></div></div>
        <p class="hint" id="cb-notes"></p>
      </div>
    </div>`;

    const checkedValues = (name) => [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);

    function readSpec() {
      const el = form.elements;
      const spec = {
        type: el.chartType.value || 'bar',
        groupBy: el.groupBy.value,
        seriesBy: el.seriesBy.value,
        measure: el.measure.value === 'count' ? 'count' : 'spent',
        cumulative: el.cumulative.checked,
        years: el.yearMode.value === 'fixed' ? checkedValues('years').map(Number).sort((a, b) => a - b) : null,
        playerIds: checkedValues('players'),
        categoryIds: checkedValues('categories'),
      };
      spec.seriesBy = calc.effectiveSeries(spec);
      if (spec.seriesBy === 'budgetVsSpent') spec.measure = 'spent';
      spec.cumulative = spec.cumulative && (spec.groupBy === 'month' || spec.groupBy === 'year');
      return spec;
    }

    function sync() {
      const el = form.elements;
      const groupBy = el.groupBy.value;
      const pie = el.chartType.value === 'pie' || el.chartType.value === 'doughnut';
      const series = el.seriesBy;
      for (const opt of series.options) {
        opt.disabled = opt.value !== 'none' && (opt.value === groupBy || (opt.value === 'budgetVsSpent' && groupBy !== 'year' && groupBy !== 'player'));
      }
      if (series.selectedOptions[0] && series.selectedOptions[0].disabled) series.value = 'none';
      series.disabled = pie;
      el.measure.disabled = !pie && series.value === 'budgetVsSpent';
      el.cumulative.disabled = groupBy !== 'month' && groupBy !== 'year';
      const fixed = el.yearMode.value === 'fixed';
      form.querySelectorAll('input[name="years"]').forEach((box) => {
        box.disabled = !fixed;
      });
    }

    // Switching modes shows the page's years, and remembers the fixed pick for switching back.
    function switchYearMode() {
      const fixed = form.elements.yearMode.value === 'fixed';
      const boxes = [...form.querySelectorAll('input[name="years"]')];
      if (fixed) {
        boxes.forEach((box) => {
          box.checked = remembered.includes(Number(box.value));
        });
      } else {
        remembered = boxes.filter((box) => box.checked).map((box) => Number(box.value));
        boxes.forEach((box) => {
          box.checked = m.years.includes(Number(box.value));
        });
      }
    }

    function notesText(spec) {
      const notes = [];
      if (spec.years) {
        if (spec.years.length) notes.push(`Always shows ${listText(spec.years.map((y) => m.label(y)))}.`);
      } else {
        notes.push(`Shows the years picked on the page (now ${listText(m.years.map((y) => m.label(y)))}).`);
      }
      if (!spec.playerIds.length && m.playerIds.length) notes.push('Uses the players picked on the page.');
      const type = form.elements.chartType.value;
      if (type === 'pie' || type === 'doughnut') notes.push('Pie and doughnut charts show a single series.');
      if (spec.seriesBy === 'budgetVsSpent') notes.push('Budget vs. spent compares amounts, so it ignores the measure.');
      return notes.join(' ');
    }

    function drawPreview() {
      const spec = readSpec();
      const canvas = form.querySelector('#cb-preview');
      const empty = form.querySelector('#cb-preview-empty');
      if (preview) {
        preview.destroy();
        preview = null;
      }
      const suggested = autoTitle(spec);
      form.elements.chartTitle.placeholder = suggested;
      form.querySelector('#cb-preview-title').textContent = form.elements.chartTitle.value.trim() || suggested;
      let message = '';
      let result = null;
      if (spec.years && !spec.years.length) message = 'Pick at least one year';
      else {
        result = calc.aggregate(store.state, spec, { years: m.years, playerIds: m.playerIds });
        if (result.empty) message = 'No matching expenses';
      }
      empty.textContent = message;
      empty.hidden = !message;
      if (!message) preview = HB.charts.render(canvas, spec, result, { animate: false, track: false });
      form.querySelector('#cb-notes').textContent = notesText(spec);
    }

    ui.modal({
      title: existing ? 'Edit chart' : 'New chart',
      size: 'xl',
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost', value: 'cancel' },
        { label: existing ? 'Save changes' : 'Add chart', kind: 'primary', submit: true },
      ],
      onOpen(dialog, f) {
        form = f;
        sync();
        drawPreview();
        f.addEventListener('change', (event) => {
          const name = event.target.name;
          if (name === 'chartTitle') return;
          if (name === 'yearMode') switchYearMode();
          sync();
          if (name === 'years' || name === 'yearMode') ui.setError(f, 'years', '');
          drawPreview();
        });
        f.elements.chartTitle.addEventListener('input', () => {
          f.querySelector('#cb-preview-title').textContent = f.elements.chartTitle.value.trim() || f.elements.chartTitle.placeholder;
        });
      },
      onClose() {
        if (preview) {
          preview.destroy();
          preview = null;
        }
      },
      onSubmit(f) {
        const spec = readSpec();
        if (spec.years && !spec.years.length) {
          ui.setError(f, 'years', 'Pick at least one year, or use the years picked on the page.');
          return false;
        }
        const title = f.elements.chartTitle.value.trim() || autoTitle(spec);
        if (existing && findChart(existing.id)) {
          store.updateChart(existing.id, { ...spec, title });
          setFocus({ find: chartFocusTarget(existing.id, 'edit') });
          ui.toast('Chart updated');
        } else {
          const chart = store.addChart({ ...spec, title });
          setFocus({ scrollId: cardId(chart.id), block: 'center', find: chartFocusTarget(chart.id, 'edit') });
          ui.toast('Chart added');
        }
        return true;
      },
    });
  }

  /* ---------- Page ---------- */
  function render(state) {
    chartQueue = [];
    if (!state.players.length) {
      return `<section class="card">${ui.emptyState({
        iconName: 'years',
        title: 'Compare your hockey spending year to year',
        text: 'Add a player and their expenses to see totals, highlights and charts for each year.',
        actions: `<button type="button" class="btn primary" data-action="add-player">${ui.icon(
          'plus'
        )}<span>Add player</span></button><button type="button" class="btn ghost" data-action="load-sample">Try sample data</button>`,
      })}</section>`;
    }
    const m = buildModel(state);
    const parts = [intro(m)];
    if (!state.expenses.length) {
      parts.push(
        `<section class="card">${ui.emptyState({
          iconName: 'years',
          title: 'No expenses yet',
          text: 'Once you add expenses, this page compares each year with the ones before it.',
          actions: `<button type="button" class="btn primary" data-action="add-expense">${ui.icon(
            'plus'
          )}<span>Add expense</span></button><button type="button" class="btn ghost" data-action="add-plan">${ui.icon('plans')}<span>Add payment plan</span></button>`,
        })}</section>`
      );
      return parts.join('');
    }
    parts.push(filters(m));
    parts.push(`<div class="year-cards">${m.years.map((y) => yearCard(m, y)).join('')}</div>`);
    parts.push(`<div class="grid yoy-overview">${highlightsCard(m)}${yearTableCard(m)}</div>`);
    parts.push(chartsSection(m));
    parts.push(breakdowns(m));
    return parts.join('');
  }

  function afterRender(root, state, ctx, { animate }) {
    for (const item of chartQueue) {
      const canvas = document.getElementById(item.id);
      if (canvas) HB.charts.render(canvas, item.spec, item.result, { animate });
    }
    chartQueue = [];
    if (pendingFocus) {
      const target = pendingFocus;
      pendingFocus = null;
      if (Date.now() - target.at <= FOCUS_TTL) requestAnimationFrame(() => applyFocus(target));
    }
  }

  function yearsButtonFocus() {
    setFocus({ find: () => document.getElementById('yoy-years-btn') || document.querySelector('[data-change="yoy-year"]') });
  }

  const actions = {
    'yoy-all-years': () => {
      getView().years = calc.dataYears(store.state);
      yearsButtonFocus();
      HB.app.render();
    },
    'yoy-recent-years': () => {
      getView().years = null;
      yearsButtonFocus();
      HB.app.render();
    },
    'yoy-all-players': () => {
      getView().players = [];
      setFocus({ find: () => document.querySelector('[data-change="yoy-player"]') });
      HB.app.render();
    },
    'yoy-new-chart': () => chartBuilder(null),
    'yoy-edit-chart': (t) => {
      const chart = findChart(t.dataset.id);
      if (chart) chartBuilder(chart);
    },
    'yoy-duplicate-chart': (t) => {
      const i = store.state.charts.findIndex((c) => c.id === t.dataset.id);
      if (i < 0) return;
      store.duplicateChart(t.dataset.id);
      const copy = store.state.charts[i + 1];
      if (copy) setFocus({ scrollId: cardId(copy.id), block: 'center', find: chartFocusTarget(copy.id, 'edit') });
      ui.toast('Chart duplicated');
    },
    'yoy-move-chart': (t) => {
      const id = t.dataset.id;
      const delta = Number(t.dataset.delta);
      const charts = store.state.charts;
      const i = charts.findIndex((c) => c.id === id);
      const j = i + delta;
      if (i < 0 || !delta || j < 0 || j >= charts.length) return;
      setFocus({ scrollId: cardId(id), block: 'nearest', find: chartFocusTarget(id, 'menu') });
      store.moveChart(id, delta);
    },
    'yoy-toggle-table': (t) => {
      const id = t.dataset.id;
      const v = getView();
      v.tables[id] = !v.tables[id];
      setFocus({ find: chartFocusTarget(id, 'menu') });
      HB.app.render();
    },
    'yoy-download-chart': (t) => {
      const chart = findChart(t.dataset.id);
      const canvas = document.getElementById(canvasId(t.dataset.id));
      if (chart && canvas) HB.charts.downloadPng(canvas, chart.title);
    },
    'yoy-delete-chart': (t) => {
      const charts = store.state.charts;
      const i = charts.findIndex((c) => c.id === t.dataset.id);
      if (i < 0) return;
      const old = charts[i];
      const next = charts[i + 1] || charts[i - 1];
      setFocus({ find: next ? chartFocusTarget(next.id, 'menu') : () => document.getElementById('yoy-new-chart') });
      store.deleteChart(old.id);
      ui.toast(`Deleted "${old.title}"`, {
        action: {
          label: 'Undo',
          run: () => {
            const restored = store.addChart(old);
            const delta = i - (store.state.charts.length - 1);
            if (delta) store.moveChart(restored.id, delta);
            setFocus({ scrollId: cardId(restored.id), block: 'center', find: chartFocusTarget(restored.id, 'menu') });
          },
        },
      });
    },
    'yoy-reset-charts': async () => {
      if (store.state.charts.length) {
        const ok = await ui.confirm({
          title: 'Restore default charts?',
          message: '<p>This replaces the charts on this page with the default set. Your expenses and budgets are not affected.</p>',
          confirmLabel: 'Restore defaults',
        });
        if (!ok) return;
      }
      const undo = store.checkpoint();
      store.resetCharts();
      getView().tables = {};
      setFocus({ find: () => document.getElementById('yoy-new-chart') });
      ui.toast('Default charts restored', { action: { label: 'Undo', run: undo } });
    },
    'yoy-export': (t) => {
      const builders = { years: csvYears, categories: csvCategories, players: csvPlayers };
      const build = builders[t.dataset.table];
      if (!build) return;
      const m = buildModel(store.state);
      const rows = build(m);
      const first = m.years[0];
      const last = m.years[m.years.length - 1];
      U.downloadFile(`hockey-budget-${t.dataset.table}-${first === last ? first : `${first}-${last}`}.csv`, U.toCSV(rows), 'text/csv;charset=utf-8');
      ui.toast('Table exported to a CSV file');
    },
  };

  const changes = {
    'yoy-year': (t) => {
      const m = buildModel(store.state);
      const y = Number(t.value);
      let years = m.years.filter((x) => x !== y);
      if (t.checked) years.push(y);
      if (!years.length) {
        t.checked = true;
        ui.toast('Keep at least one year selected.', { type: 'info' });
        return;
      }
      m.v.years = years.sort((a, b) => a - b);
      HB.app.render();
    },
    'yoy-player': (t) => {
      const m = buildModel(store.state);
      const all = m.shownPlayers.map((p) => p.id);
      let picked = (m.playerIds.length ? m.playerIds : all).filter((id) => id !== t.value);
      if (t.checked) picked.push(t.value);
      if (!picked.length) {
        t.checked = true;
        ui.toast('Keep at least one player selected.', { type: 'info' });
        return;
      }
      picked = all.filter((id) => picked.includes(id));
      m.v.players = picked.length === all.length ? [] : picked;
      HB.app.render();
    },
  };

  HB.pages = HB.pages || {};
  HB.pages.years = { title: 'Year over year', render, afterRender, actions, changes };
})();
