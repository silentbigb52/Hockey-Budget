/* Players & budgets: each player's own budget for the selected year (edited inline), spending and budget history. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const MAX_CENTS = 1e10;

  function rowFor(state, player, year, yearExpenses, yearScheduled) {
    const list = yearExpenses.filter((e) => e.playerId === player.id);
    const spent = U.sumBy(list, (e) => e.amount);
    const scheduled = U.sumBy(
      yearScheduled.filter((o) => o.plan.playerId === player.id),
      (o) => o.amount
    );
    const budget = calc.budgetFor(player, year);
    return {
      player,
      budget,
      spent,
      count: list.length,
      scheduled,
      projected: spent + scheduled,
      remaining: budget.cents - spent,
      ratio: budget.cents > 0 ? spent / budget.cents : null,
      status: calc.budgetStatus(spent, budget.cents),
      byCategory: calc.categoryTotals(state, list),
    };
  }

  // The budget that would apply to `year` if it had no budget of its own.
  function earlierBudget(player, year) {
    const budgets = { ...player.budgets };
    delete budgets[year];
    return calc.budgetFor({ budgets }, year);
  }

  function budgetField(state, row, year) {
    const p = row.player;
    const b = row.budget;
    const label = calc.yearLabel(state, year);
    let hint;
    if (b.explicit) hint = `Set for ${esc(label)}. Later years use it too until you change it.`;
    else if (b.fromYear != null) hint = `Carried over from ${esc(calc.yearLabel(state, b.fromYear))}. Type a new amount to change it from ${esc(label)} on.`;
    else hint = 'No budget yet. Type an amount and press Enter.';
    const symbol = fmt.currencySymbol();
    return ui.field({
      label: `Budget for ${label}`,
      name: 'budget',
      id: `budget-${p.id}`,
      value: b.explicit || b.cents ? U.centsToInput(b.cents) : '',
      prefix: symbol,
      hint,
      extra: {
        inputmode: 'decimal',
        autocomplete: 'off',
        placeholder: 'No budget',
        'data-change': 'set-budget',
        'data-id': p.id,
        'data-year': year,
        style: `--prefix-w:${(0.6 * symbol.length + 0.5).toFixed(2)}em`,
      },
    });
  }

  function historyTable(state, player, year) {
    const spentByYear = new Map();
    for (const e of state.expenses) {
      if (e.playerId !== player.id) continue;
      const y = calc.yearOf(state, e.date);
      spentByYear.set(y, (spentByYear.get(y) || 0) + e.amount);
    }
    const years = [...new Set([year, ...spentByYear.keys(), ...Object.keys(player.budgets || {}).map(Number)])].sort((a, b) => b - a).slice(0, 6);
    const rows = years
      .map((y) => {
        const b = calc.budgetFor(player, y);
        const spent = spentByYear.get(y) || 0;
        const status = calc.budgetStatus(spent, b.cents);
        const used = b.cents > 0 ? fmt.percent(spent / b.cents) : '-';
        return `<tr${y === year ? ' class="selected"' : ''}><th scope="row">${esc(calc.yearLabel(state, y))}</th><td class="num">${
          b.cents || b.explicit ? ui.money(b.cents) : '<span class="muted">-</span>'
        }${!b.explicit && b.fromYear != null ? ' <span class="subtle" title="Carried over from an earlier year">*</span>' : ''}</td><td class="num">${ui.money(spent)}</td><td class="num ${
          status === 'over' ? 'text-danger' : status === 'warn' ? 'text-warn' : ''
        }">${esc(used)}</td></tr>`;
      })
      .join('');
    return `<details class="disclosure small" data-keep="history-${esc(player.id)}"><summary>${ui.icon('right', 'chev')}<span>Budget history</span></summary><div class="table-wrap"><table class="table compact"><thead><tr><th scope="col">Year</th><th scope="col" class="num">Budget</th><th scope="col" class="num">Spent</th><th scope="col" class="num">Used</th></tr></thead><tbody>${rows}</tbody></table></div><p class="hint">* Carried over from an earlier year.</p></details>`;
  }

  function planLine(state, player) {
    const active = state.plans.filter((p) => p.playerId === player.id && !calc.planIsFinished(p));
    if (!active.length) return '';
    const monthly = U.sumBy(active, (p) => calc.planMonthlyEquivalent(p));
    return `<div class="next-payment">${ui.icon('plans')}<span>${esc(U.plural(active.length, 'active payment plan'))}, about <strong>${esc(
      fmt.money(monthly)
    )}</strong> a month. <a href="#/plans">View plans</a></span></div>`;
  }

  function playerCard(state, row, year, index, activeCount) {
    const p = row.player;
    const meta = [p.number ? `#${p.number}` : '', p.team].filter(Boolean).join(' · ');
    const menu = ui.menu(`Actions for ${p.name}`, [
      { label: 'Edit player', action: 'edit-player', icon: 'edit', data: { 'data-id': p.id } },
      { label: 'Add expense', action: 'add-expense', icon: 'plus', data: { 'data-player': p.id } },
      { label: 'Add payment plan', action: 'add-plan', icon: 'plans', data: { 'data-player': p.id } },
      { label: 'View expenses', action: 'view-expenses', icon: 'expenses', data: { 'data-player': p.id, 'data-year': year } },
      { label: 'Move up', action: 'move-player', icon: 'up', data: { 'data-id': p.id, 'data-dir': -1 }, disabled: index === 0 },
      { label: 'Move down', action: 'move-player', icon: 'down', data: { 'data-id': p.id, 'data-dir': 1 }, disabled: index === activeCount - 1 },
      { label: 'Archive player', action: 'archive-player', icon: 'archive', data: { 'data-id': p.id } },
      { label: 'Delete player', action: 'delete-player', icon: 'trash', danger: true, data: { 'data-id': p.id } },
    ]);

    const hasBudget = row.budget.cents > 0;
    const remaining = hasBudget
      ? row.remaining >= 0
        ? ui.money(row.remaining)
        : `<span class="text-danger">${esc(fmt.money(-row.remaining))} over</span>`
      : '<span class="muted">-</span>';
    const projected = row.scheduled
      ? `<span class="${hasBudget && row.projected > row.budget.cents ? 'text-danger' : ''}">${esc(fmt.money(row.projected))}</span>`
      : '<span class="muted">-</span>';

    const positive = row.byCategory.filter((c) => c.cents > 0);
    const base = Math.max(1, U.sumBy(positive, (c) => c.cents));
    const breakdown = positive.length
      ? `<div class="mini-breakdown">${positive
          .slice(0, 5)
          .map(
            (c) =>
              `<div class="row">${ui.categoryTag(c.category)}${ui.money(c.cents)}<div class="bar"><span style="--dot:${esc(c.category.color)};width:${((c.cents / base) * 100).toFixed(
                1
              )}%"></span></div></div>`
          )
          .join('')}</div><div><button type="button" class="btn subtle small" data-action="view-expenses" data-player="${esc(p.id)}" data-year="${year}">${
          row.count === 1 ? 'View the expense' : `View all ${row.count} expenses`
        }</button></div>`
      : `<p class="muted">No expenses in ${esc(calc.yearLabel(state, year))} yet. <button type="button" class="btn subtle small" data-action="add-expense" data-player="${esc(
          p.id
        )}">${ui.icon('plus')}<span>Add one</span></button></p>`;

    return `<article class="card player-card" style="--player-color:${esc(p.color)}" aria-labelledby="pl-${esc(p.id)}">
      <div class="player-head">${ui.avatar(p, 'lg')}<div class="info"><h3 id="pl-${esc(p.id)}">${esc(p.name)}</h3><div class="meta">${esc(meta || 'No team or number set')}</div></div>${ui.statusBadge(
        row.status
      )}${menu}</div>
      ${budgetField(state, row, year)}
      <div class="budget-line"><span class="spent">${ui.money(row.spent)}</span><span class="of">spent in ${esc(calc.yearLabel(state, year))}${
        hasBudget ? ` (${esc(fmt.percent(row.ratio))} of budget)` : ''
      }</span></div>
      ${ui.progress(row.ratio, row.status)}
      <div class="stat-row">
        <div class="stat"><span class="label">Remaining</span><span class="value">${remaining}</span></div>
        <div class="stat"><span class="label">Scheduled</span><span class="value">${row.scheduled ? ui.money(row.scheduled) : '<span class="muted">-</span>'}</span></div>
        <div class="stat"><span class="label">Projected</span><span class="value">${projected}</span></div>
      </div>
      ${breakdown}
      ${planLine(state, p)}
      ${p.notes ? `<p class="card-sub">${esc(p.notes)}</p>` : ''}
      ${historyTable(state, p, year)}
    </article>`;
  }

  function archivedSection(state, archived) {
    if (!archived.length) return '';
    const items = archived
      .map((p) => {
        const list = state.expenses.filter((e) => e.playerId === p.id);
        const total = U.sumBy(list, (e) => e.amount);
        return `<li class="list-item">${ui.avatar(p, 'sm')}<div class="grow"><div class="title">${esc(p.name)}</div><div class="sub">${esc(U.plural(list.length, 'expense'))}${
          list.length ? ` · ${esc(fmt.money(total))} in total` : ''
        }</div></div><button type="button" class="btn small" data-action="restore-player" data-id="${esc(p.id)}">${ui.icon('undo')}<span>Restore</span></button>${ui.menu(`More actions for ${p.name}`, [
          { label: 'View expenses', action: 'view-expenses', icon: 'expenses', data: { 'data-player': p.id } },
          { label: 'Edit player', action: 'edit-player', icon: 'edit', data: { 'data-id': p.id } },
          { label: 'Delete player', action: 'delete-player', icon: 'trash', danger: true, data: { 'data-id': p.id } },
        ])}</li>`;
      })
      .join('');
    return `<details class="card disclosure" data-keep="archived-players"><summary>${ui.icon('right', 'chev')}<span>Archived players</span><span class="badge">${archived.length}</span></summary><p class="card-sub">Archived players are hidden from forms and the dashboard, but all of their history is kept.</p><ul class="list">${items}</ul></details>`;
  }

  function render(state, ctx) {
    if (!state.players.length) {
      return `<div class="card">${ui.emptyState({
        iconName: 'players',
        title: 'No players yet',
        text: 'Add each player you pay hockey costs for. Every player gets their own budget.',
        actions: `<button type="button" class="btn primary" data-action="add-player">${ui.icon('plus')}<span>Add player</span></button><button type="button" class="btn" data-action="load-sample">${ui.icon(
          'eye'
        )}<span>Explore with sample data</span></button>`,
      })}</div>`;
    }
    const year = ctx.year;
    const label = calc.yearLabel(state, year);
    const active = state.players.filter((p) => !p.archived);
    const archived = state.players.filter((p) => p.archived);
    const yearExpenses = calc.expensesForYear(state, year);
    const yearScheduled = calc.scheduledForYear(state, year);
    const rows = active.map((p) => rowFor(state, p, year, yearExpenses, yearScheduled));

    const totalBudget = U.sumBy(rows, (r) => r.budget.cents);
    const totalSpent = U.sumBy(rows, (r) => r.spent);
    const strip = `<div class="summary-strip" aria-label="Totals for ${esc(label)}"><span>${esc(U.plural(active.length, 'player'))}</span><span>Total budget for ${esc(
      label
    )}: <strong>${esc(totalBudget ? fmt.money(totalBudget) : 'not set')}</strong></span><span>Spent: <strong>${esc(fmt.money(totalSpent))}</strong></span>${
      totalBudget
        ? `<span>${totalBudget - totalSpent >= 0 ? 'Remaining' : 'Over budget by'}: <strong class="${totalBudget - totalSpent < 0 ? 'text-danger' : ''}">${esc(
            fmt.money(Math.abs(totalBudget - totalSpent))
          )}</strong></span>`
        : ''
    }</div>`;

    const cards = rows.length
      ? `<div class="grid grid-auto">${rows.map((row, i) => playerCard(state, row, year, i, rows.length)).join('')}</div>`
      : `<div class="card">${ui.emptyState({
          iconName: 'archive',
          title: 'All players are archived',
          text: 'Restore a player below, or add a new one.',
          actions: `<button type="button" class="btn primary" data-action="add-player">${ui.icon('plus')}<span>Add player</span></button>`,
        })}</div>`;

    return `<div class="page-intro"><p>Each player has their own budget for every year, so you can change one without affecting the others. A budget carries forward to later years until you set a new one.</p><div class="actions"><button type="button" class="btn" data-action="add-player">${ui.icon(
      'plus'
    )}<span>Add player</span></button></div></div>${strip}${cards}${archivedSection(state, archived)}`;
  }

  async function archivePlayer(target) {
    const player = store.player(target.dataset.id);
    if (!player) return;
    const activePlans = store.state.plans.filter((p) => p.playerId === player.id && !calc.planIsFinished(p));
    let stopPlans = false;
    if (activePlans.length) {
      const answer = await ui.confirm({
        title: `Archive ${player.name}?`,
        message: `<p>${esc(player.name)} will be hidden from forms and the dashboard. Their expenses and budgets are kept, and you can restore them any time.</p>`,
        confirmLabel: 'Archive player',
        checkbox: {
          label: `Also stop their ${U.plural(activePlans.length, 'payment plan')}`,
          checked: true,
          hint: 'Stopped plans stop recording new payments.',
        },
      });
      if (!answer) return;
      stopPlans = answer.checked;
    }
    const undo = store.checkpoint();
    if (stopPlans) for (const plan of activePlans) store.stopPlan(plan.id);
    store.updatePlayer(player.id, { archived: true });
    ui.toast(`${player.name} archived`, { action: { label: 'Undo', run: undo } });
  }

  function restorePlayer(target) {
    const player = store.player(target.dataset.id);
    if (!player) return;
    store.updatePlayer(player.id, { archived: false });
    ui.toast(`${player.name} restored`);
  }

  // Moves a player past the next active player, skipping archived ones that aren't shown.
  function movePlayer(target) {
    const id = target.dataset.id;
    const dir = Number(target.dataset.dir) < 0 ? -1 : 1;
    const players = store.state.players;
    const i = players.findIndex((p) => p.id === id);
    if (i < 0) return;
    let j = i + dir;
    while (j >= 0 && j < players.length && players[j].archived) j += dir;
    if (j < 0 || j >= players.length) return;
    store.movePlayer(id, j - i);
  }

  function setBudget(target) {
    const player = store.player(target.dataset.id);
    if (!player) return;
    const state = store.state;
    const year = Number(target.dataset.year);
    const label = calc.yearLabel(state, year);
    const scope = target.closest('.player-card') || document;
    const raw = target.value.trim();
    const current = calc.budgetFor(player, year);
    ui.setError(scope, 'budget', '');

    let next;
    if (!raw) {
      if (!current.cents) {
        HB.app.render();
        return;
      }
      // Empty means "no budget this year"; an explicit 0 stops an earlier budget from carrying over.
      next = earlierBudget(player, year).cents > 0 ? 0 : null;
    } else {
      const cents = U.parseMoney(raw);
      let error = '';
      if (Number.isNaN(cents)) error = 'Enter a number, like 1500 or 1,500.';
      else if (cents < 0) error = 'A budget must be zero or more.';
      else if (cents >= MAX_CENTS) error = 'That amount is too large.';
      if (error) {
        ui.setError(scope, 'budget', error);
        return;
      }
      if (current.explicit && cents === current.cents) {
        HB.app.render();
        return;
      }
      next = cents;
    }

    const undo = store.checkpoint();
    store.setBudget(player.id, year, next);
    let message;
    if (next == null) message = `${player.name}'s ${label} budget was removed`;
    else if (next === 0) message = `${player.name} has no budget for ${label}`;
    else message = `${player.name}'s ${label} budget is now ${fmt.money(next)}`;
    ui.toast(message, { action: { label: 'Undo', run: undo } });
  }

  HB.pages = HB.pages || {};
  HB.pages.players = {
    title: 'Players & budgets',
    yearPicker: true,
    render,
    actions: {
      'archive-player': archivePlayer,
      'restore-player': restorePlayer,
      'move-player': movePlayer,
    },
    changes: {
      'set-budget': setBudget,
    },
  };
})();
