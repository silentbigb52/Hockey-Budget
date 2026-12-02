/* Expenses: searchable, filterable list of every expense with bulk delete and CSV export. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const PAGE_SIZE = 100;
  const DEFAULTS = { q: '', player: '', category: '', year: 'all', source: '', sort: 'date-desc', limit: PAGE_SIZE, selected: [] };
  const SORTS = [
    { value: 'date-desc', label: 'Newest first' },
    { value: 'date-asc', label: 'Oldest first' },
    { value: 'amount-desc', label: 'Highest amount' },
    { value: 'amount-asc', label: 'Lowest amount' },
    { value: 'player', label: 'Player' },
    { value: 'category', label: 'Category' },
  ];
  const SOURCES = [
    { value: '', label: 'All expenses' },
    { value: 'manual', label: 'Added by hand' },
    { value: 'plan', label: 'From payment plans' },
  ];
  const FILTER_KEYS = ['q', 'player', 'category', 'year', 'source'];

  const getView = () => HB.app.view('expenses', DEFAULTS);

  function hasFilters(v) {
    return FILTER_KEYS.some((k) => v[k] !== DEFAULTS[k]);
  }

  function haystack(state, e) {
    const player = store.player(e.playerId);
    const plan = e.planId ? store.plan(e.planId) : null;
    return [
      e.description,
      e.notes,
      player && player.name,
      store.category(e.categoryId).name,
      plan && plan.description,
      U.centsToInput(e.amount),
      fmt.money(e.amount),
      e.date,
      fmt.date(e.date),
    ]
      .filter(Boolean)
      .join(' \u0001 ')
      .toLowerCase();
  }

  function filtered(state, v) {
    let list = state.expenses;
    if (v.player) list = list.filter((e) => e.playerId === v.player);
    if (v.category) list = list.filter((e) => e.categoryId === v.category);
    if (v.year !== 'all') {
      const year = Number(v.year);
      list = list.filter((e) => calc.yearOf(state, e.date) === year);
    }
    if (v.source === 'manual') list = list.filter((e) => !e.planId);
    else if (v.source === 'plan') list = list.filter((e) => e.planId);
    const terms = v.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length) list = list.filter((e) => {
      const text = haystack(state, e);
      return terms.every((t) => text.includes(t));
    });
    return sortList(state, list, v.sort);
  }

  function sortList(state, list, sort) {
    const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
    const order = new Map(state.players.map((p, i) => [p.id, i]));
    const out = list.slice();
    switch (sort) {
      case 'date-asc':
        return out.sort((a, b) => newest(b, a));
      case 'amount-desc':
        return out.sort((a, b) => b.amount - a.amount || newest(a, b));
      case 'amount-asc':
        return out.sort((a, b) => a.amount - b.amount || newest(a, b));
      case 'player':
        return out.sort((a, b) => (order.get(a.playerId) ?? 1e9) - (order.get(b.playerId) ?? 1e9) || newest(a, b));
      case 'category':
        return out.sort((a, b) => U.compareText(store.category(a.categoryId).name, store.category(b.categoryId).name) || newest(a, b));
      default:
        return out.sort(newest);
    }
  }

  function select(id, label, name, options, value) {
    return ui.field({ label, name, id, type: 'select', value, options, extra: { 'data-change': 'exp-filter', 'data-key': name } });
  }

  function toolbar(state, v) {
    const players = state.players.map((p) => ({ value: p.id, label: p.archived ? `${p.name} (archived)` : p.name }));
    const categories = state.categories.map((c) => ({ value: c.id, label: c.name }));
    const years = calc.pickerYears(state);
    if (v.year !== 'all' && !years.includes(Number(v.year))) years.push(Number(v.year));
    years.sort((a, b) => b - a);
    return `<section class="card" aria-label="Filters"><div class="toolbar" role="search">
      <div class="field wide"><label for="exp-q">Search</label><div class="search-input">${ui.icon('search')}<input id="exp-q" type="search" value="${esc(
        v.q
      )}" placeholder="Description, notes, amount..." autocomplete="off" data-input="exp-search"></div></div>
      ${select('exp-player', 'Player', 'player', [{ value: '', label: 'All players' }, ...players], v.player)}
      ${select('exp-category', 'Category', 'category', [{ value: '', label: 'All categories' }, ...categories], v.category)}
      ${select('exp-year', 'Year', 'year', [{ value: 'all', label: 'All years' }, ...years.map((y) => ({ value: String(y), label: calc.yearLabel(state, y) }))], v.year)}
      ${select('exp-source', 'Type', 'source', SOURCES, v.source)}
      ${select('exp-sort', 'Sort by', 'sort', SORTS, v.sort)}
      ${
        hasFilters(v)
          ? `<div><button type="button" class="btn ghost" id="exp-clear-filters" data-action="exp-clear-filters">${ui.icon('close')}<span>Clear filters</span></button></div>`
          : ''
      }
    </div></section>`;
  }

  function heading(state, v) {
    const player = v.player ? store.player(v.player) : null;
    let title = player ? `${player.name}'s expenses` : 'Expenses';
    if (v.category) title += ` for ${store.category(v.category).name}`;
    if (v.year !== 'all') title += ` in ${calc.yearLabel(state, Number(v.year))}`;
    return title;
  }

  function summary(state, list) {
    const total = U.sumBy(list, (e) => e.amount);
    const refunds = U.sumBy(
      list.filter((e) => e.amount < 0),
      (e) => e.amount
    );
    const parts = [
      `<span><strong>${esc(U.plural(list.length, 'expense'))}</strong></span>`,
      `<span>Total: <strong>${esc(fmt.money(total))}</strong></span>`,
      `<span>Average: <strong>${esc(fmt.money(Math.round(total / list.length)))}</strong></span>`,
    ];
    if (refunds) parts.push(`<span>Includes refunds of <strong class="negative">${esc(fmt.money(-refunds))}</strong></span>`);
    const byPlayer = new Map();
    for (const e of list) byPlayer.set(e.playerId, (byPlayer.get(e.playerId) || 0) + e.amount);
    if (byPlayer.size > 1) {
      for (const p of state.players) {
        if (byPlayer.has(p.id)) parts.push(`<span>${ui.playerTag(p)}: <strong>${esc(fmt.money(byPlayer.get(p.id)))}</strong></span>`);
      }
    }
    return `<div class="summary-strip">${parts.join('')}</div>`;
  }

  function planNote(e) {
    if (!e.planId) return '';
    const plan = store.plan(e.planId);
    const of = plan && plan.payments ? ` of ${plan.payments}` : '';
    return `<span class="badge info">${ui.icon('plans')}<span>${e.planSeq ? `Payment ${e.planSeq}${of}` : 'Payment plan'}</span></span>`;
  }

  function row(state, e, selected) {
    const player = store.player(e.playerId);
    const category = store.category(e.categoryId);
    const title = e.description || category.name;
    const notes = e.notes ? `<span>${esc(e.notes.length > 140 ? e.notes.slice(0, 140) + '...' : e.notes)}</span>` : '';
    const note = [planNote(e), `<span class="only-mobile">${ui.categoryTag(category)}</span>`, notes].filter(Boolean).join('');
    const label = `${title}, ${fmt.date(e.date)}, ${fmt.money(e.amount)}`;
    return `<tr${selected ? ' class="selected"' : ''}>
      <td class="check-cell"><input type="checkbox" id="sel-${esc(e.id)}" data-change="exp-select" data-id="${esc(e.id)}" aria-label="Select ${esc(label)}"${selected ? ' checked' : ''}></td>
      <td class="nowrap">${esc(fmt.date(e.date))}</td>
      <td>${ui.playerTag(player)}</td>
      <td class="desc"><div class="title">${esc(title)}</div><div class="note">${note}</div></td>
      <td class="hide-mobile">${ui.categoryTag(category)}</td>
      <td class="num">${ui.money(e.amount)}</td>
      <td class="actions-cell"><button type="button" class="icon-btn" data-action="edit-expense" data-id="${esc(e.id)}" aria-label="Edit ${esc(label)}" title="Edit">${ui.icon(
        'edit'
      )}</button><button type="button" class="icon-btn danger" data-action="delete-expense" data-id="${esc(e.id)}" aria-label="Delete ${esc(label)}" title="Delete">${ui.icon('trash')}</button></td>
    </tr>`;
  }

  function monthKey(iso) {
    return iso.slice(0, 7);
  }

  function table(state, list, v) {
    const shown = list.slice(0, v.limit);
    const selected = new Set(v.selected);
    const byDate = v.sort === 'date-desc' || v.sort === 'date-asc';
    const groups = new Map();
    if (byDate) {
      for (const e of list) {
        const key = monthKey(e.date);
        const g = groups.get(key) || { total: 0, count: 0 };
        g.total += e.amount;
        g.count += 1;
        groups.set(key, g);
      }
    }
    let lastKey = null;
    const rows = [];
    for (const e of shown) {
      if (byDate && monthKey(e.date) !== lastKey) {
        lastKey = monthKey(e.date);
        const g = groups.get(lastKey);
        const p = U.parseISO(e.date);
        rows.push(
          `<tr class="group-row"><th colspan="4" scope="rowgroup">${esc(U.MONTHS_LONG[p.m - 1])} ${p.y} <span class="muted">· ${esc(U.plural(g.count, 'expense'))}</span></th><td class="hide-mobile"></td><td class="num">${esc(
            fmt.money(g.total)
          )}</td><td></td></tr>`
        );
      }
      rows.push(row(state, e, selected.has(e.id)));
    }
    const allShownSelected = shown.length > 0 && shown.every((e) => selected.has(e.id));
    const total = U.sumBy(list, (e) => e.amount);
    return `<div class="table-wrap"><table class="table expenses-table"><caption class="sr-only">${esc(heading(state, v))}</caption>
      <thead><tr>
        <th scope="col" class="check-cell"><input type="checkbox" id="exp-select-all" data-change="exp-select-all" aria-label="Select all shown expenses"${allShownSelected ? ' checked' : ''}></th>
        <th scope="col">Date</th><th scope="col">Player</th><th scope="col">Description</th><th scope="col" class="hide-mobile">Category</th><th scope="col" class="num">Amount</th><th scope="col"><span class="sr-only">Actions</span></th>
      </tr></thead>
      <tbody>${rows.join('')}</tbody>
      <tfoot><tr><th scope="row" colspan="4">Total${list.length > shown.length ? ` of all ${esc(U.plural(list.length, 'expense'))}` : ''}</th><td class="hide-mobile"></td><td class="num">${ui.money(
        total
      )}</td><td></td></tr></tfoot>
    </table></div>`;
  }

  function selectionBar(state, v) {
    if (!v.selected.length) return '';
    const total = U.sumBy(
      v.selected.map((id) => store.expense(id)).filter(Boolean),
      (e) => e.amount
    );
    return `<div class="selection-bar" role="status"><span class="grow">${esc(U.plural(v.selected.length, 'expense'))} selected · ${esc(
      fmt.money(total)
    )}</span><button type="button" class="btn small ghost" data-action="exp-clear-selection">Clear selection</button><button type="button" class="btn small danger" data-action="exp-delete-selected">${ui.icon(
      'trash'
    )}<span>Delete selected</span></button></div>`;
  }

  function pagination(list, v) {
    if (list.length <= v.limit) return '';
    const remaining = list.length - v.limit;
    return `<div class="pagination"><span>Showing ${esc(fmt.number(v.limit))} of ${esc(fmt.number(list.length))} expenses</span><div class="actions"><button type="button" class="btn small" data-action="exp-more">Show ${esc(
      fmt.number(Math.min(PAGE_SIZE, remaining))
    )} more</button><button type="button" class="btn small ghost" data-action="exp-all">Show all</button></div></div>`;
  }

  function render(state) {
    const v = getView();
    if (!state.players.length) {
      return `<div class="card">${ui.emptyState({
        iconName: 'expenses',
        title: 'Add a player first',
        text: 'Expenses belong to a player, so start by adding the players you pay for.',
        actions: `<button type="button" class="btn primary" data-action="add-player">${ui.icon('plus')}<span>Add player</span></button><button type="button" class="btn" data-action="load-sample">${ui.icon(
          'eye'
        )}<span>Explore with sample data</span></button>`,
      })}</div>`;
    }
    if (!state.expenses.length) {
      return `<div class="card">${ui.emptyState({
        iconName: 'expenses',
        title: 'No expenses yet',
        text: 'Add expenses like registration, equipment, ice time and travel. For monthly payment plans, set up a plan and the payments are added for you.',
        actions: `<button type="button" class="btn primary" data-action="add-expense">${ui.icon('plus')}<span>Add expense</span></button><button type="button" class="btn" data-action="add-plan">${ui.icon(
          'plans'
        )}<span>Set up a payment plan</span></button>`,
      })}</div>`;
    }

    if (v.player && !store.player(v.player)) v.player = '';
    if (v.category && !state.categories.some((c) => c.id === v.category)) v.category = '';
    const list = filtered(state, v);
    const ids = new Set(list.map((e) => e.id));
    v.selected = v.selected.filter((id) => ids.has(id));

    const results = list.length
      ? `${summary(state, list)}${selectionBar(state, v)}${table(state, list, v)}${pagination(list, v)}`
      : ui.emptyState({
          iconName: 'search',
          title: 'No expenses match',
          text: 'Try a different search or clear the filters.',
          actions: `<button type="button" class="btn" data-action="exp-clear-filters">${ui.icon('close')}<span>Clear filters</span></button>`,
        });

    return `${toolbar(state, v)}<section class="card" aria-labelledby="exp-heading"><div class="card-header"><h2 id="exp-heading">${esc(
      heading(state, v)
    )}</h2><div class="actions"><button type="button" class="btn small" data-action="exp-export"${list.length ? '' : ' disabled'}>${ui.icon(
      'download'
    )}<span>Export CSV</span></button></div></div>${results}</section>`;
  }

  function afterRender(root) {
    const all = root.querySelector('#exp-select-all');
    if (!all) return;
    const boxes = [...root.querySelectorAll('input[data-change="exp-select"]')];
    const checked = boxes.filter((b) => b.checked).length;
    all.indeterminate = checked > 0 && checked < boxes.length;
  }

  function onEnter(ctx, params) {
    if (!params || !Object.keys(params).length) return;
    const v = getView();
    Object.assign(v, U.deepClone(DEFAULTS));
    if (params.player && store.player(params.player)) v.player = params.player;
    if (params.category && store.state.categories.some((c) => c.id === params.category)) v.category = params.category;
    if (/^\d{4}$/.test(params.year || '')) v.year = params.year;
  }

  const applySearch = U.debounce(() => {
    const input = document.getElementById('exp-q');
    if (!input || HB.app.ctx.route !== 'expenses') return;
    const v = getView();
    if (v.q === input.value) return;
    v.q = input.value;
    v.limit = PAGE_SIZE;
    HB.app.render();
  }, 200);

  function exportCsv() {
    const state = store.state;
    const v = getView();
    const list = filtered(state, v);
    if (!list.length) return;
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
    U.downloadFile(`hockey-expenses-${U.todayISO()}.csv`, U.toCSV(rows), 'text/csv;charset=utf-8');
    ui.toast(`Exported ${U.plural(list.length, 'expense')} to a CSV file`);
  }

  HB.pages = HB.pages || {};
  HB.pages.expenses = {
    title: 'Expenses',
    render,
    afterRender,
    onEnter,
    actions: {
      'exp-clear-filters': () => {
        const v = getView();
        for (const k of FILTER_KEYS) v[k] = DEFAULTS[k];
        v.limit = PAGE_SIZE;
        HB.app.render();
      },
      'exp-more': () => {
        getView().limit += PAGE_SIZE;
        HB.app.render();
      },
      'exp-all': () => {
        getView().limit = Number.MAX_SAFE_INTEGER;
        HB.app.render();
      },
      'exp-clear-selection': () => {
        getView().selected = [];
        HB.app.render();
      },
      'exp-delete-selected': () => {
        const v = getView();
        const ids = v.selected.filter((id) => store.expense(id));
        if (ids.length) return HB.forms.deleteExpenses(ids, { confirmFirst: true });
        return undefined;
      },
      'exp-export': exportCsv,
    },
    changes: {
      'exp-filter': (t) => {
        const v = getView();
        const key = t.dataset.key;
        if (!(key in DEFAULTS)) return;
        v[key] = t.value;
        v.limit = PAGE_SIZE;
        HB.app.render();
      },
      'exp-select': (t) => {
        const v = getView();
        const id = t.dataset.id;
        v.selected = t.checked ? [...new Set([...v.selected, id])] : v.selected.filter((x) => x !== id);
        HB.app.render();
      },
      'exp-select-all': (t) => {
        const v = getView();
        const shown = filtered(store.state, v)
          .slice(0, v.limit)
          .map((e) => e.id);
        if (t.checked) v.selected = [...new Set([...v.selected, ...shown])];
        else {
          const hide = new Set(shown);
          v.selected = v.selected.filter((id) => !hide.has(id));
        }
        HB.app.render();
      },
    },
    inputs: {
      'exp-search': (t, event) => {
        if (event && event.isComposing) return;
        applySearch();
      },
    },
  };
})();
