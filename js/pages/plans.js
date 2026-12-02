/* Payment plans: recurring payments (monthly fees, installments) that are recorded as expenses when they come due. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const ALL_PILLS_UP_TO = 24;

  function dateChip(iso) {
    const d = U.parseISO(iso);
    return `<span class="date-chip" aria-hidden="true"><span class="m">${U.MONTHS_SHORT[d.m - 1]}</span><span class="d">${d.d}</span></span>`;
  }

  function kpi({ iconName, label, value, foot = '' }) {
    return `<div class="card kpi"><div class="kpi-label">${ui.icon(iconName)}<span>${esc(label)}</span></div><div class="kpi-value">${value}</div>${
      foot ? `<div class="kpi-foot">${foot}</div>` : ''
    }</div>`;
  }

  function byNextDate(a, b) {
    const na = calc.planNextPayment(a);
    const nb = calc.planNextPayment(b);
    const da = na ? na.date : '9999';
    const db = nb ? nb.date : '9999';
    return da < db ? -1 : da > db ? 1 : U.compareText(a.description, b.description);
  }

  function kpis(state, active, finished, today) {
    const upcoming = active.filter((p) => calc.planStatus(p, today) === 'upcoming').length;
    const monthly = U.sumBy(active, (p) => calc.planMonthlyEquivalent(p));
    const fixed = active.filter((p) => p.payments != null);
    const left = U.sumBy(fixed, (p) => p.payments - p.postedCount);
    const remaining = U.sumBy(fixed, (p) => (p.payments - p.postedCount) * p.amount);
    const ongoing = active.length - fixed.length;
    const next = active
      .map((p) => calc.planNextPayment(p))
      .filter(Boolean)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0];

    const activeFoot = [upcoming ? `${upcoming} starting soon` : '', finished.length ? `${finished.length} finished or stopped` : ''].filter(Boolean).join(' · ');
    const leftFoot = [fixed.length ? `${U.plural(left, 'payment')} left` : '', ongoing ? `plus ${U.plural(ongoing, 'ongoing plan')} with no end date` : '']
      .filter(Boolean)
      .join(', ');
    return `<div class="kpis">${[
      kpi({ iconName: 'plans', label: 'Active plans', value: esc(fmt.number(active.length)), foot: esc(activeFoot || 'Plans that still have payments to make') }),
      kpi({ iconName: 'calendar', label: 'Per month', value: esc(fmt.money(monthly)), foot: 'All active plans, as a monthly amount' }),
      kpi({ iconName: 'wallet', label: 'Still to pay', value: esc(fmt.money(remaining)), foot: esc(leftFoot || 'Nothing left to pay') }),
      kpi({
        iconName: 'clock',
        label: 'Next payment',
        value: next ? esc(fmt.money(next.amount)) : '<span class="muted">-</span>',
        foot: next ? `${esc(next.plan.description)}, ${esc(fmt.relativeDays(next.date, today))} (${esc(fmt.dateShort(next.date))})` : 'Nothing scheduled',
      }),
    ].join('')}</div>`;
  }

  function schedulePills(plan, nextIndex) {
    const total = plan.payments;
    const showAll = total != null && total <= ALL_PILLS_UP_TO;
    const start = showAll ? 0 : Math.max(0, plan.postedCount - 3);
    let end = showAll ? total : plan.postedCount + 6;
    if (plan.stoppedAt) end = plan.postedCount;
    if (total != null) end = Math.min(end, total);
    const pill = (cls, content, title = '') => `<span role="listitem" class="pill${cls ? ' ' + cls : ''}"${title ? ` title="${esc(title)}"` : ''}>${content}</span>`;
    const pills = [];
    if (start > 0) pills.push(pill('', `${esc(fmt.number(start))} earlier`));
    for (let i = start; i < end; i++) {
      const date = calc.planOccurrence(plan, i);
      const posted = i < plan.postedCount;
      const cls = posted ? 'posted' : i === nextIndex ? 'next' : '';
      const status = posted ? 'recorded' : i === nextIndex ? 'next payment' : 'scheduled';
      pills.push(pill(cls, `${posted ? ui.icon('check') : ''}${esc(fmt.dateShort(date))}<span class="sr-only">, ${status}</span>`, `Payment ${i + 1}: ${fmt.date(date)} (${status})`));
    }
    if (total == null) {
      if (!plan.stoppedAt) pills.push(pill('', 'and so on'));
    } else if (total > end && !plan.stoppedAt) {
      pills.push(pill('', `+${esc(fmt.number(total - end))} more`));
    }
    return pills.length ? `<div class="schedule" role="list" aria-label="Payment schedule">${pills.join('')}</div>` : '';
  }

  function planMenu(plan, status) {
    const items = [{ label: 'Edit plan', action: 'edit-plan', icon: 'edit', data: { 'data-id': plan.id } }];
    if (status === 'stopped') items.push({ label: 'Resume plan', action: 'resume-plan', icon: 'play', data: { 'data-id': plan.id } });
    else if (status !== 'completed') items.push({ label: 'Stop plan', action: 'stop-plan', icon: 'pause', data: { 'data-id': plan.id } });
    items.push({ label: 'View player expenses', action: 'view-expenses', icon: 'expenses', data: { 'data-player': plan.playerId } });
    items.push({ label: 'Delete plan', action: 'delete-plan', icon: 'trash', danger: true, data: { 'data-id': plan.id } });
    return ui.menu(`Actions for ${plan.description}`, items);
  }

  function planCard(state, plan, today) {
    const player = store.player(plan.playerId);
    const category = store.category(plan.categoryId);
    const f = calc.frequency(plan.frequency);
    const status = calc.planStatus(plan, today);
    const recorded = store.planExpenses(plan.id);
    const recordedTotal = U.sumBy(recorded, (e) => e.amount);
    const next = calc.planNextPayment(plan);

    let progress;
    if (plan.payments != null) {
      const total = calc.planTotal(plan);
      const last = calc.planLastDate(plan);
      progress = `<div class="plan-progress">${ui.progress(plan.postedCount / plan.payments, 'ok', `${plan.postedCount} of ${plan.payments} payments recorded`)}<span class="meta">${esc(
        `${plan.postedCount} of ${plan.payments} payments recorded · ${fmt.money(recordedTotal)} of ${fmt.money(total)}`
      )}${last && !plan.stoppedAt ? ` · last payment ${esc(fmt.date(last))}` : ''}</span></div>`;
    } else {
      progress = `<div class="plan-progress"><span class="meta">${esc(
        `No end date. ${U.plural(plan.postedCount, 'payment')} recorded so far${plan.postedCount ? ` (${fmt.money(recordedTotal)})` : ''}.`
      )}</span></div>`;
    }

    let line = '';
    if (next) {
      line = `<div class="next-payment">${ui.icon('calendar')}<span>Next payment: <strong>${esc(fmt.money(next.amount))}</strong> ${esc(fmt.relativeDays(next.date, today))} (${esc(
        fmt.date(next.date)
      )})</span></div>`;
    } else if (status === 'stopped') {
      line = `<div class="next-payment">${ui.icon('pause')}<span>Stopped on ${esc(fmt.date(plan.stoppedAt))}. No new payments will be recorded.</span></div>`;
    } else if (status === 'completed') {
      line = `<div class="next-payment">${ui.icon('check')}<span>All payments recorded. The last one was on ${esc(fmt.date(calc.planLastDate(plan)))}.</span></div>`;
    }

    return `<article class="card plan-card" style="--player-color:${esc(player ? player.color : '')}" aria-labelledby="plan-${esc(plan.id)}">
      <div class="plan-head">${ui.avatar(player, 'sm')}<div class="grow"><h3 id="plan-${esc(plan.id)}">${esc(plan.description)}</h3><div class="sub-line">${ui.playerTag(player)}${ui.categoryTag(
        category
      )}</div></div>${ui.statusBadge(status)}${planMenu(plan, status)}</div>
      <div class="plan-body"><div><span class="plan-amount">${esc(fmt.money(plan.amount))}</span> <span class="muted">${esc(f.label.toLowerCase())}</span><div class="hint">About ${esc(
        fmt.money(calc.planMonthlyEquivalent(plan))
      )} a month</div></div>${progress}</div>
      ${line}
      ${schedulePills(plan, next ? next.index : -1)}
      ${plan.notes ? `<p class="card-sub">${esc(plan.notes)}</p>` : ''}
    </article>`;
  }

  function comingUp(state, active, today) {
    const items = [];
    for (const plan of active) items.push(...calc.planUpcoming(plan, null, 8));
    items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const list = items.slice(0, 8);
    if (!list.length) return '';
    return `<section class="card" aria-labelledby="plans-coming-title"><div class="card-header"><h2 id="plans-coming-title">Coming up</h2><span class="card-sub">Recorded automatically on the due date</span></div><ul class="list">${list
      .map((o) => {
        const count = o.plan.payments ? ` · payment ${o.index + 1} of ${o.plan.payments}` : '';
        return `<li class="list-item">${dateChip(o.date)}<div class="grow"><div class="title">${esc(o.plan.description)}</div><div class="sub">${ui.playerTag(store.player(o.plan.playerId))}<span>${esc(
          fmt.relativeDays(o.date, today)
        )}${esc(count)}</span><span class="sr-only">${esc(fmt.date(o.date))}</span></div></div>${ui.money(o.amount, { cls: 'strong' })}</li>`;
      })
      .join('')}</ul></section>`;
  }

  function finishedSection(state, finished, today) {
    if (!finished.length) return '';
    const items = finished
      .map((plan) => {
        const status = calc.planStatus(plan, today);
        const recorded = U.sumBy(store.planExpenses(plan.id), (e) => e.amount);
        const when = status === 'stopped' ? `Stopped ${fmt.date(plan.stoppedAt)}` : `Finished ${fmt.date(calc.planLastDate(plan))}`;
        return `<li class="list-item">${ui.avatar(store.player(plan.playerId), 'sm')}<div class="grow"><div class="title">${esc(plan.description)}</div><div class="sub">${ui.playerTag(
          store.player(plan.playerId)
        )}<span>${esc(when)}</span><span>${esc(U.plural(plan.postedCount, 'payment'))} · ${esc(fmt.money(recorded))}</span></div></div>${ui.statusBadge(status)}${planMenu(plan, status)}</li>`;
      })
      .join('');
    return `<details class="card disclosure" data-keep="finished-plans"><summary>${ui.icon('right', 'chev')}<span>Finished and stopped plans</span><span class="badge">${
      finished.length
    }</span></summary><p class="card-sub">Payments these plans already recorded stay in your expenses.</p><ul class="list">${items}</ul></details>`;
  }

  function intro() {
    return `<div class="page-intro"><p>Use a payment plan for anything you pay in installments, like monthly registration, academy fees or ice time. Each payment is added to Expenses automatically on its due date when the app is open, or the next time you open it.</p><div class="actions"><button type="button" class="btn" data-action="add-plan">${ui.icon(
      'plus'
    )}<span>New payment plan</span></button></div></div>`;
  }

  function render(state) {
    if (!state.players.length) {
      return `<div class="card">${ui.emptyState({
        iconName: 'plans',
        title: 'Add a player first',
        text: 'Payment plans belong to a player, so start by adding the players you pay for.',
        actions: `<button type="button" class="btn primary" data-action="add-player">${ui.icon('plus')}<span>Add player</span></button><button type="button" class="btn" data-action="load-sample">${ui.icon(
          'eye'
        )}<span>Explore with sample data</span></button>`,
      })}</div>`;
    }
    const today = U.todayISO();
    if (!state.plans.length) {
      return `${intro()}<div class="card">${ui.emptyState({
        iconName: 'plans',
        title: 'No payment plans yet',
        text: 'For example: registration of $1,200 paid as 6 monthly payments of $200, starting September 1. You can also create plans with no end date, like a monthly training fee.',
        actions: `<button type="button" class="btn primary" data-action="add-plan">${ui.icon('plus')}<span>Set up a payment plan</span></button>`,
      })}</div>`;
    }

    const active = state.plans.filter((p) => !calc.planIsFinished(p)).sort(byNextDate);
    const finished = state.plans
      .filter((p) => calc.planIsFinished(p))
      .sort((a, b) => {
        const da = a.stoppedAt || calc.planLastDate(a) || '';
        const db = b.stoppedAt || calc.planLastDate(b) || '';
        return da < db ? 1 : da > db ? -1 : 0;
      });

    const activeSection = active.length
      ? `<section aria-labelledby="plans-active-title" class="stack"><h2 id="plans-active-title" class="section-title">Active plans</h2><div class="grid grid-auto plan-grid">${active
          .map((p) => planCard(state, p, today))
          .join('')}</div></section>`
      : `<div class="card">${ui.emptyState({
          iconName: 'check',
          title: 'No active payment plans',
          text: 'All of your plans are finished or stopped.',
          actions: `<button type="button" class="btn primary" data-action="add-plan">${ui.icon('plus')}<span>New payment plan</span></button>`,
        })}</div>`;

    return `${intro()}${kpis(state, active, finished, today)}${activeSection}${comingUp(state, active, today)}${finishedSection(state, finished, today)}`;
  }

  HB.pages = HB.pages || {};
  HB.pages.plans = {
    title: 'Payment plans',
    render,
  };
})();
