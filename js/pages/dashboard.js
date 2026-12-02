/* Dashboard: totals for the selected year, a card per player, charts, recent expenses and upcoming payments. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  let chartQueue = [];

  const WELCOME_ART = `<svg viewBox="0 0 240 190" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <circle cx="120" cy="92" r="84" stroke-width="3" stroke-opacity="0.2"/>
    <path d="M62 22l62 104q5 9 15 9h40"/>
    <path d="M178 22l-62 104q-5 9-15 9H61" stroke-opacity="0.55"/>
    <ellipse cx="120" cy="160" rx="24" ry="8" fill="currentColor" stroke="none"/>
    <path d="M96 160v8c0 4.4 10.7 8 24 8s24-3.6 24-8v-8" stroke-width="4"/>
  </svg>`;

  function welcome() {
    return `<section class="card welcome" aria-labelledby="welcome-title">
      <div>
        <h2 id="welcome-title">Welcome! Let's set up your hockey budget</h2>
        <p>Track what hockey costs for each player, compare it with their own budget, and see how spending changes from year to year.</p>
        <ul>
          <li>Give every player a yearly budget you can change any time</li>
          <li>Record expenses like registration, ice time, gear and travel</li>
          <li>Set up monthly payment plans that are recorded automatically</li>
          <li>Compare years with charts and breakdowns</li>
        </ul>
        <div class="actions">
          <button type="button" class="btn primary" data-action="add-player">${ui.icon('plus')}<span>Add your first player</span></button>
          <button type="button" class="btn" data-action="load-sample">${ui.icon('eye')}<span>Explore with sample data</span></button>
          <a class="btn ghost" href="#/settings">${ui.icon('upload')}<span>Restore a backup</span></a>
        </div>
      </div>
      <div class="welcome-art">${WELCOME_ART}</div>
    </section>`;
  }

  function kpi({ iconName, label, value, foot = '', extra = '', hero = false }) {
    return `<div class="card kpi${hero ? ' hero' : ''}"><div class="kpi-label">${ui.icon(iconName)}<span>${esc(label)}</span></div><div class="kpi-value">${value}</div>${extra}${
      foot ? `<div class="kpi-foot">${foot}</div>` : ''
    }</div>`;
  }

  function overBy(cents) {
    return `<span class="text-danger">${esc(fmt.money(cents))} over</span>`;
  }

  function kpis(summary, state, year) {
    const t = summary.totals;
    const cur = calc.currentYear(state);
    const label = summary.label;
    const hasBudget = t.budget > 0;

    const heroFoot = hasBudget
      ? `${esc(fmt.percent(t.ratio))} of the ${esc(fmt.money(t.budget))} total budget`
      : 'No budgets set for this year yet';
    const tiles = [
      kpi({
        hero: true,
        iconName: 'wallet',
        label: `Total spent in ${label}`,
        value: ui.money(t.spent),
        extra: ui.progress(t.ratio, t.status, hasBudget ? `${Math.round(t.ratio * 100)}% of total budget used` : 'No budget set'),
        foot: heroFoot,
      }),
    ];

    if (hasBudget) {
      tiles.push(
        kpi({
          iconName: 'shield',
          label: t.remaining >= 0 ? 'Budget remaining' : 'Over budget',
          value: t.remaining >= 0 ? ui.money(t.remaining) : `<span class="text-danger">${esc(fmt.money(-t.remaining))}</span>`,
          foot: `Total budget ${esc(fmt.money(t.budget))} for ${U.plural(summary.rows.length, 'player')}`,
        })
      );
    } else {
      tiles.push(
        kpi({
          iconName: 'shield',
          label: 'Budget remaining',
          value: '<span class="muted">-</span>',
          foot: '<a href="#/players">Set a budget for each player</a>',
        })
      );
    }

    tiles.push(
      kpi({
        iconName: 'plans',
        label: year < cur ? 'Scheduled payments' : 'Still scheduled',
        value: ui.money(t.scheduled),
        foot: t.scheduled
          ? `Projected total ${esc(fmt.money(t.projected))}${hasBudget && t.projected > t.budget ? ` (<span class="text-danger">over budget</span>)` : ''}`
          : year < cur
          ? 'No payment plans this year'
          : 'No upcoming payment plan payments',
      })
    );

    if (year === cur) {
      const today = U.parseISO(U.todayISO());
      const prefix = U.todayISO().slice(0, 7);
      const thisMonth = U.sumBy(
        summary.expenses.filter((e) => e.date.startsWith(prefix)),
        (e) => e.amount
      );
      tiles.push(
        kpi({
          iconName: 'calendar',
          label: `Spent in ${U.MONTHS_LONG[today.m - 1]}`,
          value: ui.money(thisMonth),
          foot: `${esc(U.plural(t.count, 'expense'))} so far this year`,
        })
      );
    } else {
      tiles.push(
        kpi({
          iconName: 'trend',
          label: 'Average per month',
          value: ui.money(Math.round(t.spent / 12)),
          foot: `${esc(U.plural(t.count, 'expense'))} in ${esc(label)}`,
        })
      );
    }
    return `<div class="kpis">${tiles.join('')}</div>`;
  }

  function nextPaymentFor(state, playerId) {
    let best = null;
    for (const plan of state.plans) {
      if (plan.playerId !== playerId) continue;
      const next = calc.planNextPayment(plan);
      if (next && (!best || next.date < best.date)) best = next;
    }
    return best;
  }

  function playerCard(row, state, year) {
    const p = row.player;
    const name = esc(p.name);
    const budget = row.budget;
    const meta = [p.team, p.archived ? 'Archived' : ''].filter(Boolean).join(' · ');
    const menu = ui.menu(`Actions for ${p.name}`, [
      { label: 'Add expense', action: 'add-expense', icon: 'plus', data: { 'data-player': p.id } },
      { label: 'Edit budget', action: 'edit-budget', icon: 'wallet', data: { 'data-id': p.id, 'data-year': year } },
      { label: 'Add payment plan', action: 'add-plan', icon: 'plans', data: { 'data-player': p.id } },
      { label: 'View expenses', action: 'view-expenses', icon: 'expenses', data: { 'data-player': p.id, 'data-year': year } },
      { label: 'Edit player', action: 'edit-player', icon: 'edit', data: { 'data-id': p.id } },
    ]);

    let budgetText;
    if (budget.cents > 0) {
      const carried = !budget.explicit && budget.fromYear != null ? ` <span class="subtle">(from ${esc(calc.yearLabel(state, budget.fromYear))})</span>` : '';
      budgetText = `<button type="button" class="btn subtle small" data-action="edit-budget" data-id="${esc(p.id)}" data-year="${year}" title="Edit budget">of ${esc(
        fmt.money(budget.cents)
      )}${carried}</button>`;
    } else {
      budgetText = `<button type="button" class="btn subtle small" data-action="edit-budget" data-id="${esc(p.id)}" data-year="${year}">${ui.icon('plus')}<span>Set budget</span></button>`;
    }

    const remaining =
      budget.cents > 0 ? (row.remaining >= 0 ? ui.money(row.remaining) : overBy(-row.remaining)) : '<span class="muted">-</span>';

    const positive = row.byCategory.filter((c) => c.cents > 0);
    const base = Math.max(1, U.sumBy(positive, (c) => c.cents));
    let breakdown;
    if (positive.length) {
      breakdown = `<div class="mini-breakdown">${positive
        .slice(0, 3)
        .map(
          (c) =>
            `<div class="row">${ui.categoryTag(c.category)}${ui.money(c.cents)}<div class="bar"><span style="--dot:${esc(c.category.color)};width:${((c.cents / base) * 100).toFixed(
              1
            )}%"></span></div></div>`
        )
        .join('')}</div><div><button type="button" class="btn subtle small" data-action="view-expenses" data-player="${esc(p.id)}" data-year="${year}">${
        row.count === 1 ? 'View the expense' : `View all ${row.count} expenses`
      }</button></div>`;
    } else {
      breakdown = `<p class="muted">${row.count ? 'Only refunds recorded so far.' : `No expenses recorded in ${esc(calc.yearLabel(state, year))} yet.`}</p>`;
    }

    const next = nextPaymentFor(state, p.id);
    const nextHtml = next
      ? `<div class="next-payment">${ui.icon('calendar')}<span>Next payment: <strong>${esc(fmt.money(next.amount))}</strong> ${esc(fmt.relativeDays(next.date))} (${esc(
          fmt.dateShort(next.date)
        )}) for ${esc(next.plan.description)}</span></div>`
      : '';

    return `<article class="card player-card" style="--player-color:${esc(p.color)}" aria-labelledby="dash-player-${esc(p.id)}">
      <div class="player-head">${ui.avatar(p)}<div class="info"><h3 id="dash-player-${esc(p.id)}">${name}</h3>${meta ? `<div class="meta">${esc(meta)}</div>` : ''}</div>${ui.statusBadge(
        row.status
      )}${menu}</div>
      <div class="budget-line"><span class="spent">${ui.money(row.spent)}</span><span class="of">${budgetText}</span></div>
      ${ui.progress(row.ratio, row.status)}
      <div class="stat-row">
        <div class="stat"><span class="label">Remaining</span><span class="value">${remaining}</span></div>
        <div class="stat"><span class="label">Scheduled</span><span class="value">${row.scheduled ? ui.money(row.scheduled) : '<span class="muted">-</span>'}</span></div>
        <div class="stat"><span class="label">Expenses</span><span class="value">${fmt.number(row.count)}</span></div>
      </div>
      ${breakdown}
      ${nextHtml}
    </article>`;
  }

  function playersSection(summary, state, year) {
    let body;
    if (summary.rows.length) {
      body = `<div class="grid grid-auto">${summary.rows.map((row) => playerCard(row, state, year)).join('')}</div>`;
    } else {
      body = `<div class="card">${ui.emptyState({
        iconName: 'players',
        title: `Nothing recorded for ${calc.yearLabel(state, year)}`,
        text: 'None of your players have expenses or a budget in this year.',
        actions: `<button type="button" class="btn primary" data-action="add-expense">${ui.icon('plus')}<span>Add expense</span></button>`,
      })}</div>`;
    }
    return `<section aria-labelledby="dash-players-title"><div class="card-header"><h2 id="dash-players-title">Players</h2><div class="actions"><a class="btn subtle small" href="#/players">Manage players &amp; budgets</a><button type="button" class="btn small ghost" data-action="add-player">${ui.icon(
      'plus'
    )}<span>Add player</span></button></div></div>${body}</section>`;
  }

  function chartCard(id, title, sub, spec, state, year, emptyText) {
    const result = calc.aggregate(state, { ...spec, years: [year] });
    let box;
    if (result.empty) {
      box = `<div class="chart-box small"><div class="chart-empty">${esc(emptyText)}</div></div>`;
    } else {
      box = `<div class="chart-box"><canvas id="${id}" role="img" aria-label="${esc(title)} chart"></canvas></div>`;
      chartQueue.push({ id, spec, result });
    }
    return `<section class="card chart-card" aria-labelledby="${id}-title"><div class="card-header"><h2 id="${id}-title">${esc(title)}</h2></div><p class="card-sub">${esc(
      sub
    )}</p>${box}</section>`;
  }

  function dateChip(iso) {
    const d = U.parseISO(iso);
    return `<span class="date-chip" aria-hidden="true"><span class="m">${U.MONTHS_SHORT[d.m - 1]}</span><span class="d">${d.d}</span></span>`;
  }

  function recentExpenses(summary, state, year) {
    const list = summary.expenses
      .slice()
      .sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1))
      .slice(0, 6);
    let body;
    if (!list.length) {
      body = ui.emptyState({
        iconName: 'expenses',
        title: `No expenses in ${calc.yearLabel(state, year)} yet`,
        text: 'Expenses you add show up here.',
        actions: `<button type="button" class="btn primary small" data-action="add-expense">${ui.icon('plus')}<span>Add expense</span></button>`,
      });
    } else {
      body = `<ul class="list">${list
        .map((e) => {
          const cat = store.category(e.categoryId);
          const title = e.description || cat.name;
          return `<li class="list-item">${dateChip(e.date)}<div class="grow"><div class="title">${esc(title)}</div><div class="sub">${ui.playerTag(store.player(e.playerId))}${
            e.description ? ui.categoryTag(cat) : ''
          }${e.planId ? '<span class="badge info">Plan</span>' : ''}<span class="sr-only">${esc(fmt.date(e.date))}</span></div></div>${ui.money(e.amount, {
            cls: 'strong',
          })}<button type="button" class="icon-btn" data-action="edit-expense" data-id="${esc(e.id)}" aria-label="Edit ${esc(title)}" title="Edit">${ui.icon('edit')}</button></li>`;
        })
        .join('')}</ul>`;
    }
    return `<section class="card" aria-labelledby="dash-recent-title"><div class="card-header"><h2 id="dash-recent-title">Recent expenses</h2>${
      list.length
        ? `<div class="actions"><button type="button" class="btn subtle small" data-action="view-expenses" data-year="${year}">View all</button></div>`
        : ''
    }</div>${body}</section>`;
  }

  function upcomingPayments(state) {
    const today = U.todayISO();
    const items = [];
    for (const plan of state.plans) items.push(...calc.planUpcoming(plan, null, 6));
    items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const list = items.slice(0, 6);
    let body;
    if (!list.length) {
      body = ui.emptyState({
        iconName: 'plans',
        title: 'No upcoming payments',
        text: 'Set up a payment plan for monthly fees or installments, and each payment is recorded automatically when it comes due.',
        actions: `<button type="button" class="btn primary small" data-action="add-plan">${ui.icon('plus')}<span>Add payment plan</span></button>`,
      });
    } else {
      body = `<ul class="list">${list
        .map((o) => {
          const total = o.plan.payments;
          const count = total ? ` · payment ${o.index + 1} of ${total}` : '';
          return `<li class="list-item">${dateChip(o.date)}<div class="grow"><div class="title">${esc(o.plan.description)}</div><div class="sub">${ui.playerTag(
            store.player(o.plan.playerId)
          )}<span>${esc(fmt.relativeDays(o.date, today))}${esc(count)}</span><span class="sr-only">${esc(fmt.date(o.date))}</span></div></div>${ui.money(o.amount, {
            cls: 'strong',
          })}</li>`;
        })
        .join('')}</ul>`;
    }
    return `<section class="card" aria-labelledby="dash-upcoming-title"><div class="card-header"><h2 id="dash-upcoming-title">Upcoming payments</h2>${
      state.plans.length ? '<div class="actions"><a class="btn subtle small" href="#/plans">Manage plans</a></div>' : ''
    }</div>${body}</section>`;
  }

  function render(state, ctx) {
    chartQueue = [];
    if (!state.players.length) return welcome();
    const year = ctx.year;
    const summary = calc.yearSummary(state, year);
    const label = summary.label;
    const multiplePlayers = summary.rows.length > 1;
    return [
      kpis(summary, state, year),
      playersSection(summary, state, year),
      `<div class="grid grid-2">${chartCard(
        'dash-chart-month',
        'Spending by month',
        multiplePlayers ? `Each player's expenses per month in ${label}` : `Expenses per month in ${label}`,
        { type: multiplePlayers ? 'stacked' : 'bar', groupBy: 'month', seriesBy: multiplePlayers ? 'player' : 'none', measure: 'spent' },
        state,
        year,
        `No expenses in ${label} yet`
      )}${chartCard(
        'dash-chart-category',
        'Spending by category',
        `Where the money went in ${label}`,
        { type: 'doughnut', groupBy: 'category', seriesBy: 'none', measure: 'spent' },
        state,
        year,
        `No expenses in ${label} yet`
      )}</div>`,
      `<div class="grid grid-2">${recentExpenses(summary, state, year)}${upcomingPayments(state)}</div>`,
    ].join('');
  }

  function afterRender(root, state, ctx, { animate }) {
    for (const item of chartQueue) {
      const canvas = root.querySelector(`#${item.id}`);
      if (canvas) HB.charts.render(canvas, item.spec, item.result, { animate });
    }
    chartQueue = [];
  }

  HB.pages = HB.pages || {};
  HB.pages.dashboard = { title: 'Dashboard', yearPicker: true, render, afterRender };
})();
