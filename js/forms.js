/* Shared dialogs used across pages: player, budget, expense and payment-plan forms, plus delete confirmations. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const MAX_CENTS = 1e10;
  const COLOR_NAMES = {
    '#2563eb': 'Blue',
    '#dc2626': 'Red',
    '#16a34a': 'Green',
    '#9333ea': 'Purple',
    '#ea580c': 'Orange',
    '#0891b2': 'Cyan',
    '#db2777': 'Pink',
    '#ca8a04': 'Gold',
    '#4f46e5': 'Indigo',
    '#059669': 'Emerald',
    '#b91c1c': 'Dark red',
    '#0f766e': 'Teal',
  };
  // Remembers choices between dialogs so repeated entry is quicker.
  const memory = { categoryId: null, addAnother: false };

  /* ---------- Field helpers ---------- */
  function moneyField({ label, name, cents = null, required = false, hint = '', cls = '', id }) {
    const symbol = fmt.currencySymbol();
    return ui.field({
      label,
      name,
      id,
      hint,
      required,
      cls,
      value: cents == null ? '' : U.centsToInput(cents),
      prefix: symbol,
      extra: {
        inputmode: 'decimal',
        autocomplete: 'off',
        placeholder: store.state.settings.showCents ? '0.00' : '0',
        style: `--prefix-w:${(0.6 * symbol.length + 0.5).toFixed(2)}em`,
      },
    });
  }

  // Reads a money input and reports problems inline. Returns cents, or null when invalid.
  function readMoney(form, name, { allowZero = false, allowNegative = false, what = 'an amount' } = {}) {
    const raw = String(form.elements[name].value || '').trim();
    if (!raw) {
      ui.setError(form, name, `Enter ${what}.`);
      return null;
    }
    const cents = U.parseMoney(raw);
    if (Number.isNaN(cents)) {
      ui.setError(form, name, 'Enter a number, like 125 or 125.50.');
      return null;
    }
    if (Math.abs(cents) >= MAX_CENTS) {
      ui.setError(form, name, 'That amount is too large.');
      return null;
    }
    if (!allowNegative && cents < 0) {
      ui.setError(form, name, 'Enter an amount of zero or more.');
      return null;
    }
    if (!allowZero && cents === 0) {
      ui.setError(form, name, "The amount can't be zero.");
      return null;
    }
    return cents;
  }

  function readDate(form, name) {
    const value = form.elements[name].value;
    if (!U.isValidISO(value)) {
      ui.setError(form, name, 'Choose a valid date.');
      return null;
    }
    return value;
  }

  function colorPicker(name, value, label = 'Color') {
    const current = (U.normalizeHex(value) || store.PLAYER_COLORS[0]).toLowerCase();
    const swatches = store.PLAYER_COLORS.map(
      (hex) =>
        `<button type="button" class="swatch" data-swatch="${hex}" style="--swatch:${hex};--swatch-fg:${U.readableTextOn(hex)}" aria-pressed="${hex === current}" aria-label="${esc(
          COLOR_NAMES[hex] || hex
        )}" title="${esc(COLOR_NAMES[hex] || hex)}">${ui.icon('check')}</button>`
    ).join('');
    return `<fieldset class="full"><legend>${esc(label)}</legend><div class="swatches">${swatches}<label class="custom-color"><input type="color" name="${esc(
      name
    )}" value="${current}"> Custom</label></div></fieldset>`;
  }

  function wireColorPicker(form, name = 'color') {
    const input = form.elements[name];
    if (!input) return;
    const sync = () => {
      const value = input.value.toLowerCase();
      form.querySelectorAll('[data-swatch]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.swatch === value)));
    };
    form.addEventListener('click', (event) => {
      const swatch = event.target.closest('[data-swatch]');
      if (!swatch) return;
      input.value = swatch.dataset.swatch;
      sync();
    });
    input.addEventListener('input', sync);
  }

  function playerOptions(players, { placeholder } = {}) {
    const list = players.map((p) => ({ value: p.id, label: p.archived ? `${p.name} (archived)` : p.name }));
    return placeholder ? [{ value: '', label: placeholder }, ...list] : list;
  }

  function categoryOptions() {
    return store.state.categories.map((c) => ({ value: c.id, label: c.name }));
  }

  // Players that can be picked in forms: active ones, plus a specific player even if archived.
  function selectablePlayers(includeId) {
    return store.state.players.filter((p) => !p.archived || p.id === includeId);
  }

  function requirePlayers() {
    if (store.state.players.some((p) => !p.archived)) return true;
    if (store.state.players.length) {
      ui.toast('All players are archived. Restore one on the Players page, or add a new player.', { type: 'info' });
    } else {
      ui.toast('Add a player first, then you can record their expenses.', { type: 'info' });
    }
    playerForm();
    return false;
  }

  /* ---------- Player ---------- */
  function playerForm({ player, year } = {}) {
    const state = store.state;
    const isNew = !player;
    const p = player || { name: '', number: '', team: '', color: store.nextPlayerColor(), notes: '' };
    const budgetYear = year != null ? year : calc.currentYear(state);
    const body = `<div class="form-grid">
      ${ui.field({ label: 'Name', name: 'name', value: p.name, required: true, extra: { maxlength: 60, autocomplete: 'off' } })}
      ${ui.field({ label: 'Jersey number', name: 'number', value: p.number, hint: 'Optional', extra: { maxlength: 10, autocomplete: 'off' } })}
      ${ui.field({ label: 'Team', name: 'team', value: p.team, cls: 'full', hint: 'Optional, e.g. U13 AA Lightning', extra: { maxlength: 60, autocomplete: 'off' } })}
      ${
        isNew
          ? moneyField({
              label: `Budget for ${calc.yearLabel(state, budgetYear)}`,
              name: 'budget',
              cls: 'full',
              hint: 'Optional. Each player has their own budget, and you can change it any time.',
            })
          : ''
      }
      ${colorPicker('color', p.color)}
      ${ui.field({ label: 'Notes', name: 'notes', type: 'textarea', value: p.notes, cls: 'full', extra: { maxlength: 2000 } })}
    </div>`;

    ui.modal({
      title: isNew ? 'Add player' : `Edit ${p.name}`,
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost', value: 'cancel' },
        { label: isNew ? 'Add player' : 'Save changes', kind: 'primary', submit: true },
      ],
      onOpen: (dialog, form) => wireColorPicker(form),
      onSubmit(form) {
        const v = ui.formValues(form);
        let ok = true;
        if (!v.name.trim()) {
          ui.setError(form, 'name', 'Enter a name.');
          ok = false;
        }
        let budget = null;
        if (isNew && v.budget.trim()) {
          budget = readMoney(form, 'budget', { allowZero: true, what: 'a budget' });
          if (budget == null) ok = false;
        }
        if (!ok) return false;
        const data = { name: v.name, number: v.number, team: v.team, color: v.color, notes: v.notes };
        if (isNew) {
          const created = store.addPlayer({ ...data, budget, budgetYear: budget != null ? budgetYear : null });
          ui.toast(`${created.name} added`);
        } else {
          store.updatePlayer(p.id, data);
          ui.toast('Player updated');
        }
        return true;
      },
    });
  }

  async function deletePlayer(player) {
    const state = store.state;
    const expenseCount = state.expenses.filter((e) => e.playerId === player.id).length;
    const planCount = state.plans.filter((p) => p.playerId === player.id).length;
    const parts = [];
    if (expenseCount) parts.push(U.plural(expenseCount, 'expense'));
    if (planCount) parts.push(U.plural(planCount, 'payment plan'));
    const answer = await ui.confirm({
      title: `Delete ${player.name}?`,
      message: `<p>${
        parts.length ? `This also deletes their ${esc(parts.join(' and '))}.` : 'They have no expenses or payment plans yet.'
      }</p>${player.archived ? '' : '<p class="muted">Tip: archive the player instead to hide them but keep their history.</p>'}`,
      confirmLabel: 'Delete player',
      danger: true,
    });
    if (!answer) return;
    const undo = store.checkpoint();
    store.deletePlayer(player.id);
    ui.toast(`${player.name} deleted`, { action: { label: 'Undo', run: undo } });
  }

  /* ---------- Budget ---------- */
  function budgetForm({ player, year }) {
    const state = store.state;
    const label = calc.yearLabel(state, year);
    const current = calc.budgetFor(player, year);
    const spentByYear = new Map();
    for (const e of state.expenses) {
      if (e.playerId !== player.id) continue;
      const y = calc.yearOf(state, e.date);
      spentByYear.set(y, (spentByYear.get(y) || 0) + e.amount);
    }
    const years = new Set([year, ...spentByYear.keys(), ...Object.keys(player.budgets || {}).map(Number)]);
    const history = [...years]
      .sort((a, b) => b - a)
      .slice(0, 8)
      .map((y) => {
        const b = calc.budgetFor(player, y);
        const spent = spentByYear.get(y) || 0;
        const status = calc.budgetStatus(spent, b.cents);
        const budgetText = b.cents || b.explicit ? ui.money(b.cents) : '<span class="muted">-</span>';
        return `<tr${y === year ? ' class="selected"' : ''}><th scope="row">${esc(calc.yearLabel(state, y))}</th><td class="num">${budgetText}${
          !b.explicit && b.fromYear != null ? ' <span class="muted">(carried)</span>' : ''
        }</td><td class="num">${ui.money(spent, { cls: status === 'over' ? 'text-danger' : '' })}</td></tr>`;
      })
      .join('');

    let hint = 'Budgets carry forward to later years until you change them.';
    if (!current.explicit && current.fromYear != null) {
      hint = `No budget has been set for ${esc(label)}, so the ${esc(calc.yearLabel(state, current.fromYear))} budget of ${esc(fmt.money(current.cents))} is being used.`;
    }
    const body = `${moneyField({ label: `Budget for ${label}`, name: 'budget', cents: current.explicit || current.cents ? current.cents : null, required: true, hint })}
      <div><h3 class="label">Budget history</h3><div class="table-wrap"><table class="table compact"><thead><tr><th scope="col">Year</th><th scope="col" class="num">Budget</th><th scope="col" class="num">Spent</th></tr></thead><tbody>${history}</tbody></table></div></div>`;

    const actions = [{ label: 'Cancel', kind: 'ghost', value: 'cancel' }];
    if (current.explicit) {
      const earlier = calc.budgetFor({ budgets: { ...player.budgets, [year]: undefined } }, year);
      actions.unshift({ label: earlier.fromYear != null ? `Use ${calc.yearLabel(state, earlier.fromYear)} budget` : 'Clear budget', kind: 'subtle', value: 'clear' });
    }
    actions.push({ label: 'Save budget', kind: 'primary', submit: true });

    ui.modal({
      title: `${player.name}'s budget`,
      size: 'sm',
      body,
      actions,
      onSubmit(form) {
        const cents = readMoney(form, 'budget', { allowZero: true, what: 'a budget' });
        if (cents == null) return false;
        store.setBudget(player.id, year, cents);
        ui.toast(`${player.name}'s ${label} budget is ${fmt.money(cents)}`);
        return true;
      },
      onClose(result) {
        if (result !== 'clear') return;
        const undo = store.checkpoint();
        store.setBudget(player.id, year, null);
        ui.toast(`${player.name}'s ${label} budget was removed`, { action: { label: 'Undo', run: undo } });
      },
    });
  }

  /* ---------- Expense ---------- */
  function expenseForm({ expense, playerId, date } = {}) {
    const state = store.state;
    const isNew = !expense;
    if (isNew && !requirePlayers()) return;
    const players = selectablePlayers(expense ? expense.playerId : playerId);
    const activeCount = players.filter((p) => !p.archived).length;
    const defaultCategory = store.category(memory.categoryId || 'cat_equipment').id;
    const e = expense || {
      playerId: playerId || (players.length === 1 ? players[0].id : ''),
      date: date || U.todayISO(),
      amount: null,
      categoryId: defaultCategory,
      description: '',
      notes: '',
    };
    const plan = expense && expense.planId ? store.plan(expense.planId) : null;
    const canSplit = isNew && activeCount > 1;

    const planNote = plan
      ? `<div class="banner info">${ui.icon('plans')}<div class="grow">Recorded automatically by the payment plan <strong>${esc(plan.description)}</strong>${
          expense.planSeq ? ` (payment ${expense.planSeq}${plan.payments ? ` of ${plan.payments}` : ''})` : ''
        }. Changes here only affect this payment.</div></div>`
      : '';
    const splitBox = canSplit
      ? `${ui.checkbox({ label: 'Split this cost evenly between players', name: 'split', cls: 'full' })}
        <div class="field split-box full" data-field="splitPlayers" hidden>
          <span class="label" id="split-label">Split between</span>
          <div class="chips" role="group" aria-labelledby="split-label">${players
            .filter((p) => !p.archived)
            .map(
              (p) =>
                `<label class="chip"><input type="checkbox" name="splitPlayers" value="${esc(p.id)}" checked><span class="dot" style="--dot:${esc(p.color)}"></span>${esc(p.name)}</label>`
            )
            .join('')}</div>
          <p class="hint" data-split-preview></p>
          <p class="error" role="alert" hidden></p>
        </div>`
      : '';

    const body = `${planNote}<div class="form-grid">
      ${ui.field({
        label: 'Player',
        name: 'playerId',
        type: 'select',
        value: e.playerId,
        required: true,
        cls: 'full',
        options: playerOptions(players, { placeholder: e.playerId ? null : 'Choose a player' }),
      })}
      ${splitBox}
      ${moneyField({ label: 'Amount', name: 'amount', cents: e.amount, required: true, hint: 'Use a minus sign for refunds, e.g. -25' })}
      ${ui.field({ label: 'Date', name: 'date', type: 'date', value: e.date, required: true })}
      ${ui.field({ label: 'Category', name: 'categoryId', type: 'select', value: e.categoryId, options: categoryOptions() })}
      ${ui.field({ label: 'Description', name: 'description', value: e.description, extra: { maxlength: 120, placeholder: 'e.g. New skates', autocomplete: 'off' } })}
      ${ui.field({ label: 'Notes', name: 'notes', type: 'textarea', value: e.notes, cls: 'full', extra: { maxlength: 2000 } })}
      ${isNew ? ui.checkbox({ label: 'Add another after saving', name: 'another', checked: memory.addAnother, cls: 'full' }) : ''}
    </div>`;

    const actions = [{ label: 'Cancel', kind: 'ghost', value: 'cancel' }];
    if (!isNew) actions.unshift({ label: 'Delete', kind: 'subtle danger-text', value: 'delete' });
    actions.push({ label: isNew ? 'Add expense' : 'Save changes', kind: 'primary', submit: true });

    ui.modal({
      title: isNew ? 'Add expense' : 'Edit expense',
      body,
      actions,
      initialFocus: e.playerId ? '[name=amount]' : '[name=playerId]',
      onOpen(dialog, form) {
        if (!canSplit) return;
        const playerField = form.querySelector('[data-field="playerId"]');
        const box = form.querySelector('[data-field="splitPlayers"]');
        const preview = form.querySelector('[data-split-preview]');
        const update = () => {
          const on = form.elements.split.checked;
          box.hidden = !on;
          playerField.hidden = on;
          form.elements.playerId.disabled = on;
          if (!on) return;
          const ids = [...form.querySelectorAll('[name=splitPlayers]:checked')];
          const cents = U.parseMoney(form.elements.amount.value);
          if (ids.length < 2) preview.textContent = 'Pick at least two players.';
          else if (Number.isNaN(cents) || !cents) preview.textContent = `The amount will be split ${ids.length} ways.`;
          else {
            const parts = U.splitCents(cents, ids.length);
            const same = parts.every((x) => x === parts[0]);
            preview.textContent = same
              ? `Each player is charged ${fmt.money(parts[0], { cents: true })}.`
              : `Each player is charged about ${fmt.money(parts[0], { cents: true })} (the extra cent goes to the first ${U.plural(
                  parts.filter((x) => x !== parts[parts.length - 1]).length,
                  'player'
                )}).`;
          }
        };
        form.addEventListener('input', update);
        form.addEventListener('change', update);
        update();
      },
      onSubmit(form) {
        const v = ui.formValues(form);
        let ok = true;
        const split = canSplit && v.split;
        const ids = split ? v.splitPlayers || [] : [v.playerId];
        if (split && ids.length < 2) {
          ui.setError(form, 'splitPlayers', 'Pick at least two players to split between.');
          ok = false;
        } else if (!split && !v.playerId) {
          ui.setError(form, 'playerId', 'Choose a player.');
          ok = false;
        }
        const amount = readMoney(form, 'amount', { allowNegative: true });
        if (amount == null) ok = false;
        const day = readDate(form, 'date');
        if (!day) ok = false;
        if (!ok) return false;

        memory.categoryId = v.categoryId;
        const base = { date: day, categoryId: v.categoryId, description: v.description, notes: v.notes };
        if (!isNew) {
          store.updateExpense(expense.id, { ...base, playerId: v.playerId, amount });
          ui.toast('Expense updated');
          return true;
        }
        const parts = U.splitCents(amount, ids.length);
        const undo = store.checkpoint();
        store.addExpenses(ids.map((id, i) => ({ ...base, playerId: id, amount: parts[i] })));
        memory.addAnother = !!v.another;
        const name = split ? `${ids.length} players` : (store.player(ids[0]) || {}).name || 'player';
        ui.toast(`${fmt.money(amount)} added for ${name}`, { action: { label: 'Undo', run: undo } });
        if (v.another) {
          ['amount', 'description', 'notes'].forEach((n) => {
            form.elements[n].value = '';
          });
          form.elements.amount.dispatchEvent(new Event('input', { bubbles: true }));
          form.elements.amount.focus();
          return 'keep';
        }
        return true;
      },
      onClose(result) {
        if (result === 'delete') deleteExpenses([expense.id]);
      },
    });
  }

  async function deleteExpenses(ids, { confirmFirst = ids.length > 1 } = {}) {
    if (!ids.length) return;
    if (confirmFirst) {
      const total = U.sumBy(
        ids.map((id) => store.expense(id)).filter(Boolean),
        (e) => e.amount
      );
      const answer = await ui.confirm({
        title: `Delete ${U.plural(ids.length, 'expense')}?`,
        message: `<p>${esc(U.plural(ids.length, 'expense'))} totalling <strong>${esc(fmt.money(total))}</strong> will be deleted.</p>`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!answer) return;
    }
    const undo = store.checkpoint();
    store.deleteExpenses(ids);
    ui.toast(ids.length > 1 ? `${U.plural(ids.length, 'expense')} deleted` : 'Expense deleted', { action: { label: 'Undo', run: undo } });
  }

  /* ---------- Payment plan ---------- */
  function planDraft(v, fallback) {
    const cents = U.parseMoney(v.amount);
    const payments = String(v.payments || '').trim() === '' ? null : Number(v.payments);
    return {
      ...fallback,
      amount: Number.isNaN(cents) ? 0 : cents,
      frequency: v.frequency,
      startDate: U.isValidISO(v.startDate) ? v.startDate : null,
      payments: payments != null && Number.isInteger(payments) && payments > 0 && payments <= store.MAX_PAYMENTS ? payments : payments == null ? null : NaN,
    };
  }

  function planPreview(draft, { isNew, posted }) {
    if (!draft.startDate || !draft.amount || Number.isNaN(draft.payments)) {
      return 'Fill in the amount, schedule and first payment date to see the payment schedule.';
    }
    const f = calc.frequency(draft.frequency);
    const amount = fmt.money(draft.amount, { cents: true });
    const lines = [];
    if (draft.payments == null) {
      lines.push(
        `<strong>${esc(amount)}</strong> ${esc(f.label.toLowerCase())} until you stop the plan (about <strong>${esc(fmt.money(Math.round(draft.amount * f.perMonth * 12)))}</strong> a year).`
      );
      lines.push(`First payment: ${esc(fmt.date(draft.startDate))}.`);
    } else {
      lines.push(
        `<strong>${draft.payments}</strong> ${esc(f.label.toLowerCase())} ${draft.payments === 1 ? 'payment' : 'payments'} of <strong>${esc(amount)}</strong> = <strong>${esc(
          fmt.money(draft.amount * draft.payments)
        )}</strong> total.`
      );
      lines.push(
        draft.payments === 1
          ? `Payment date: ${esc(fmt.date(draft.startDate))}.`
          : `First payment ${esc(fmt.date(draft.startDate))}, last payment ${esc(fmt.date(calc.planLastDate(draft)))}.`
      );
    }
    if (isNew) {
      const due = calc.planCountThrough({ ...draft, postedCount: 0 }, U.todayISO());
      if (due) lines.push(`${esc(U.plural(due, 'payment'))} ${due === 1 ? 'is' : 'are'} already due (on or before today).`);
    } else if (posted) {
      const next = calc.planUpcoming({ ...draft, postedCount: posted, stoppedAt: null }, null, 1)[0];
      lines.push(next ? `Next payment after the ${posted} already recorded: ${esc(fmt.date(next.date))}.` : 'All payments have been recorded.');
    }
    return lines.map((l) => `<div>${l}</div>`).join('');
  }

  function planForm({ plan, playerId } = {}) {
    const state = store.state;
    const isNew = !plan;
    if (isNew && !requirePlayers()) return;
    const players = selectablePlayers(plan ? plan.playerId : playerId);
    const today = U.parseISO(U.todayISO());
    const p = plan || {
      playerId: playerId || (players.length === 1 ? players[0].id : ''),
      description: '',
      amount: null,
      frequency: 'monthly',
      startDate: U.addMonths(U.toISO(today.y, today.m, 1), 1, 1),
      payments: 10,
      categoryId: store.category('cat_registration').id,
      notes: '',
    };
    const recorded = plan ? store.planExpenses(plan.id).length : 0;

    const body = `<p class="muted">Payments are added to the player's expenses automatically on each due date while this app is open (or the next time you open it).</p>
      <div class="form-grid">
      ${ui.field({
        label: 'Player',
        name: 'playerId',
        type: 'select',
        value: p.playerId,
        required: true,
        options: playerOptions(players, { placeholder: p.playerId ? null : 'Choose a player' }),
      })}
      ${ui.field({ label: 'Category', name: 'categoryId', type: 'select', value: p.categoryId, options: categoryOptions() })}
      ${ui.field({
        label: 'Description',
        name: 'description',
        value: p.description,
        required: true,
        cls: 'full',
        extra: { maxlength: 120, placeholder: 'e.g. Club fees - monthly plan', autocomplete: 'off' },
      })}
      ${moneyField({ label: 'Amount per payment', name: 'amount', cents: p.amount, required: true })}
      ${ui.field({
        label: 'How often',
        name: 'frequency',
        type: 'select',
        value: p.frequency,
        options: calc.FREQUENCIES.map((f) => ({ value: f.id, label: f.label })),
      })}
      ${ui.field({ label: isNew ? 'First payment date' : 'First payment date (schedule start)', name: 'startDate', type: 'date', value: p.startDate, required: true })}
      ${ui.field({
        label: 'Number of payments',
        name: 'payments',
        type: 'number',
        value: p.payments == null ? '' : p.payments,
        hint: 'Leave blank for an ongoing plan that runs until you stop it.',
        extra: { min: 1, max: store.MAX_PAYMENTS, step: 1, inputmode: 'numeric' },
      })}
      ${ui.field({ label: 'Notes', name: 'notes', type: 'textarea', value: p.notes, cls: 'full', extra: { maxlength: 2000 } })}
      <div class="preview-box full" data-plan-preview aria-live="polite"></div>
      ${isNew ? `<div class="full" data-past-due hidden>${ui.checkbox({ label: 'Record the payments that are already due', name: 'recordPastDue', checked: true, hint: 'Uncheck if you already entered those payments yourself.' })}</div>` : ''}
      ${
        !isNew && recorded
          ? `<div class="full">${ui.checkbox({
              label: `Also update the ${U.plural(recorded, 'payment')} already recorded`,
              name: 'applyToRecorded',
              hint: 'Changes the player, category, description, amount and dates of past payments to match.',
            })}</div>`
          : ''
      }
    </div>`;

    const actions = [{ label: 'Cancel', kind: 'ghost', value: 'cancel' }];
    if (!isNew) actions.unshift({ label: 'Delete', kind: 'subtle danger-text', value: 'delete' });
    actions.push({ label: isNew ? 'Add payment plan' : 'Save changes', kind: 'primary', submit: true });

    ui.modal({
      title: isNew ? 'Add payment plan' : 'Edit payment plan',
      size: 'lg',
      body,
      actions,
      initialFocus: p.playerId ? '[name=description]' : '[name=playerId]',
      onOpen(dialog, form) {
        const preview = form.querySelector('[data-plan-preview]');
        const pastDue = form.querySelector('[data-past-due]');
        const update = () => {
          const draft = planDraft(ui.formValues(form), { postedCount: 0, stoppedAt: null });
          preview.innerHTML = planPreview(draft, { isNew, posted: plan ? plan.postedCount : 0 });
          if (pastDue) {
            const ready = draft.startDate && draft.amount && !Number.isNaN(draft.payments);
            pastDue.hidden = !(ready && calc.planCountThrough({ ...draft, postedCount: 0 }, U.todayISO()) > 0);
          }
        };
        form.addEventListener('input', update);
        form.addEventListener('change', update);
        update();
      },
      onSubmit(form) {
        const v = ui.formValues(form);
        let ok = true;
        if (!v.playerId) {
          ui.setError(form, 'playerId', 'Choose a player.');
          ok = false;
        }
        if (!v.description.trim()) {
          ui.setError(form, 'description', 'Enter a description, like "Club fees".');
          ok = false;
        }
        const amount = readMoney(form, 'amount');
        if (amount == null) ok = false;
        const startDate = readDate(form, 'startDate');
        if (!startDate) ok = false;
        let payments = null;
        if (String(v.payments).trim() !== '') {
          payments = Number(v.payments);
          if (!Number.isInteger(payments) || payments < 1 || payments > store.MAX_PAYMENTS) {
            ui.setError(form, 'payments', `Enter a whole number from 1 to ${store.MAX_PAYMENTS}, or leave it blank.`);
            ok = false;
          } else if (plan && payments < plan.postedCount) {
            ui.setError(form, 'payments', `${U.plural(plan.postedCount, 'payment')} ${plan.postedCount === 1 ? 'has' : 'have'} already been recorded, so enter at least ${plan.postedCount}.`);
            ok = false;
          }
        }
        if (!ok) return false;

        const data = { playerId: v.playerId, categoryId: v.categoryId, description: v.description, amount, frequency: v.frequency, startDate, payments, notes: v.notes };
        memory.categoryId = v.categoryId;
        if (isNew) {
          const undo = store.checkpoint();
          const { posted } = store.addPlan(data, { recordPastDue: v.recordPastDue !== false });
          ui.toast(posted ? `Payment plan added and ${U.plural(posted, 'past payment')} recorded` : 'Payment plan added', { action: { label: 'Undo', run: undo } });
        } else {
          const { posted } = store.updatePlan(plan.id, data, { applyToRecorded: !!v.applyToRecorded });
          ui.toast(posted ? `Payment plan updated and ${U.plural(posted, 'payment')} recorded` : 'Payment plan updated');
        }
        return true;
      },
      onClose(result) {
        if (result === 'delete') deletePlan(plan);
      },
    });
  }

  async function deletePlan(plan) {
    const recorded = store.planExpenses(plan.id).length;
    const answer = await ui.confirm({
      title: 'Delete payment plan?',
      message: `<p><strong>${esc(plan.description)}</strong> will be removed and no more payments will be scheduled.</p>`,
      confirmLabel: 'Delete plan',
      danger: true,
      checkbox: recorded
        ? {
            label: `Also delete the ${U.plural(recorded, 'payment')} already recorded`,
            checked: false,
            hint: 'Leave unchecked to keep them as regular expenses.',
          }
        : null,
    });
    if (!answer) return;
    const undo = store.checkpoint();
    store.deletePlan(plan.id, { deleteExpenses: answer.checked });
    ui.toast('Payment plan deleted', { action: { label: 'Undo', run: undo } });
  }

  async function stopPlan(plan) {
    const answer = await ui.confirm({
      title: 'Stop this payment plan?',
      message: `<p>No more payments will be recorded for <strong>${esc(plan.description)}</strong>. Payments already recorded are kept.</p><p class="muted">You can resume it later.</p>`,
      confirmLabel: 'Stop plan',
    });
    if (!answer) return;
    const undo = store.checkpoint();
    store.stopPlan(plan.id);
    ui.toast('Payment plan stopped', { action: { label: 'Undo', run: undo } });
  }

  HB.forms = {
    moneyField,
    readMoney,
    readDate,
    colorPicker,
    wireColorPicker,
    requirePlayers,
    player: playerForm,
    deletePlayer,
    budget: budgetForm,
    expense: expenseForm,
    deleteExpenses,
    plan: planForm,
    deletePlan,
    stopPlan,
  };
})();
