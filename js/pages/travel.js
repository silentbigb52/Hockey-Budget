/* Travel: trips, hotel stays, ratings and travel costs. Tracked separately from player budgets. */
(function () {
  'use strict';
  const HB = window.HB;
  const U = HB.utils;
  const ui = HB.ui;
  const store = HB.store;
  const calc = HB.calc;
  const fmt = HB.fmt;
  const esc = U.escapeHtml;

  const COSTS = [
    { key: 'food', label: 'Food' },
    { key: 'gas', label: 'Gas' },
    { key: 'souvenirs', label: 'Souvenirs' },
    { key: 'misc', label: 'Miscellaneous' },
  ];
  const BLANK_HOTEL = { id: '', name: '', address: '', checkIn: '', checkOut: '', rooms: 1, total: 0, rating: 0, notes: '' };
  const NEW_TAB = '<span class="sr-only"> (opens Google Maps in a new tab)</span>';

  const getView = () => HB.app.view('travel', { year: 'all' });

  /* ---------- Math ---------- */
  function nightsBetween(from, to) {
    return U.isValidISO(from) && U.isValidISO(to) ? Math.max(0, U.daysBetween(from, to)) : 0;
  }
  const nights = (h) => nightsBetween(h.checkIn, h.checkOut);
  const hotelsCost = (t) => U.sumBy(t.hotels, (h) => h.total);
  const otherCost = (t) => U.sumBy(COSTS, (c) => t[c.key] || 0);
  const tripTotal = (t) => hotelsCost(t) + otherCost(t);

  function tripStatus(t, today) {
    if (today < t.startDate) return 'upcoming';
    return today <= t.endDate ? 'current' : 'past';
  }

  /* ---------- Google Maps links ---------- */
  const mapsQuery = (name, address) =>
    [name, address]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(', ');
  const mapsSearchUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const mapsDirectionsUrl = (q) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;

  /* ---------- Small pieces ---------- */
  function dateChip(iso) {
    const d = U.parseISO(iso);
    return `<span class="date-chip" aria-hidden="true"><span class="m">${U.MONTHS_SHORT[d.m - 1]}</span><span class="d">${d.d}</span></span>`;
  }

  function kpi({ iconName, label, value, foot = '' }) {
    return `<div class="card kpi"><div class="kpi-label">${ui.icon(iconName)}<span>${esc(label)}</span></div><div class="kpi-value">${value}</div>${
      foot ? `<div class="kpi-foot">${foot}</div>` : ''
    }</div>`;
  }

  function dateRange(start, end) {
    if (start === end) return fmt.date(start);
    const sameYear = U.parseISO(start).y === U.parseISO(end).y;
    return `${sameYear ? fmt.dateShort(start) : fmt.date(start)} – ${fmt.date(end)}`;
  }

  const ratingText = (r) => (Number.isInteger(r) ? String(r) : r.toFixed(1));

  // Five stars for a 0-5 rating, rounded to the nearest half star. 0 means "not rated".
  function stars(rating, label) {
    const r = Math.round((Number(rating) || 0) * 2) / 2;
    if (r <= 0) return '<span class="stars none">Not rated</span>';
    let html = '';
    for (let i = 1; i <= 5; i++) {
      if (r >= i) html += `<span class="on">${ui.icon('star')}</span>`;
      else if (r >= i - 0.5) html += `<span class="half">${ui.icon('star-half')}</span>`;
      else html += `<span>${ui.icon('star')}</span>`;
    }
    const text = label || `Rated ${ratingText(r)} out of 5`;
    return `<span class="stars" role="img" aria-label="${esc(text)}" title="${esc(text)}">${html}</span>`;
  }

  /* ---------- Page ---------- */
  function render(state) {
    const all = state.trips || [];
    const intro =
      "<p>Keep a record of team trips: where you stayed, what it cost and how you'd rate each hotel. Travel is tracked separately and isn't counted in player budgets.</p>";
    if (!all.length) {
      return `<div class="page-intro">${intro}</div><div class="card">${ui.emptyState({
        iconName: 'travel',
        title: 'No trips yet',
        text: 'Add a trip to save each hotel with its address, rooms, total price and your rating, plus what you spent on food, gas, souvenirs and everything else.',
        actions: `<button type="button" class="btn primary" data-action="add-trip">${ui.icon('plus')}<span>Add your first trip</span></button>`,
      })}</div>`;
    }

    const today = U.todayISO();
    const v = getView();
    const years = [...new Set(all.map((t) => calc.yearOf(state, t.startDate)))].sort((a, b) => b - a);
    if (v.year !== 'all' && !years.some((y) => String(y) === String(v.year))) v.year = 'all';
    const trips = v.year === 'all' ? all : all.filter((t) => String(calc.yearOf(state, t.startDate)) === String(v.year));

    const yearSelect = ui.field({
      label: 'Year',
      name: 'year',
      id: 'travel-year',
      type: 'select',
      value: v.year,
      cls: 'travel-year-field',
      options: [{ value: 'all', label: 'All years' }, ...years.map((y) => ({ value: String(y), label: calc.yearLabel(state, y) }))],
      extra: { 'data-change': 'travel-year' },
    });

    const byName = (a, b) => U.compareText(a.name, b.name);
    const upcoming = trips.filter((t) => tripStatus(t, today) !== 'past').sort((a, b) => a.startDate.localeCompare(b.startDate) || byName(a, b));
    const past = trips.filter((t) => tripStatus(t, today) === 'past').sort((a, b) => b.startDate.localeCompare(a.startDate) || byName(a, b));
    const stays = trips.flatMap((t) => t.hotels);
    const hotelTotal = U.sumBy(trips, hotelsCost);
    const otherTotal = U.sumBy(trips, otherCost);
    const unpriced = stays.filter((h) => !h.total).length;
    const priced = stays.length - unpriced;
    const soon = upcoming.filter((t) => tripStatus(t, today) === 'upcoming').length;
    const now = upcoming.length - soon;

    const kpis = `<div class="kpis">${[
      kpi({
        iconName: 'travel',
        label: 'Trips',
        value: esc(fmt.number(trips.length)),
        foot: [`${soon} upcoming`, now ? `${now} happening now` : ''].filter(Boolean).join(' · '),
      }),
      kpi({
        iconName: 'wallet',
        label: 'Total spent',
        value: ui.money(hotelTotal + otherTotal),
        foot: `Hotels ${esc(fmt.money(hotelTotal))} · Other ${esc(fmt.money(otherTotal))}`,
      }),
      kpi({
        iconName: 'bed',
        label: 'Hotel nights',
        value: esc(fmt.number(U.sumBy(stays, nights))),
        foot: esc(U.plural(stays.length, 'hotel stay')),
      }),
      kpi({
        iconName: 'tag',
        label: 'Avg per hotel stay',
        value: priced ? ui.money(Math.round(hotelTotal / priced)) : '–',
        foot: unpriced ? `Leaves out ${esc(U.plural(unpriced, 'stay'))} with no price` : 'Hotel cost ÷ hotel stays',
      }),
    ].join('')}</div>`;

    const section = (id, title, list) =>
      list.length
        ? `<section aria-labelledby="${id}" class="stack"><h2 id="${id}" class="section-title">${title}</h2><div class="grid grid-auto trip-grid">${list
            .map((t) => tripCard(t, today))
            .join('')}</div></section>`
        : '';

    return `<div class="page-intro">${intro}<div class="actions">${yearSelect}</div></div>
      ${kpis}
      ${section('travel-upcoming', 'Upcoming &amp; current', upcoming)}
      ${section('travel-past', 'Past trips', past)}
      ${placesCard(trips, today)}`;
  }

  function tripCard(t, today) {
    const status = tripStatus(t, today);
    const n = nightsBetween(t.startDate, t.endDate);
    const badge =
      status === 'upcoming' ? '<span class="badge info">Upcoming</span>' : status === 'current' ? '<span class="badge ok">Happening now</span>' : '';
    const costRow = (label, cents) => `<div><dt>${esc(label)}</dt><dd>${ui.money(cents)}</dd></div>`;
    const rows = [];
    if (t.hotels.length) rows.push(costRow(t.hotels.length === 1 ? 'Hotel' : 'Hotels', hotelsCost(t)));
    COSTS.forEach((c) => {
      if (t[c.key]) rows.push(costRow(c.label, t[c.key]));
    });
    rows.push(`<div class="total"><dt>Total</dt><dd>${ui.money(tripTotal(t))}</dd></div>`);
    const titleId = `trip-${esc(t.id)}`;
    const menu = ui.menu(`Actions for ${t.name}`, [
      { label: 'Edit trip', action: 'edit-trip', icon: 'edit', data: { 'data-id': t.id } },
      { label: 'Delete trip', action: 'delete-trip', icon: 'trash', danger: true, data: { 'data-id': t.id } },
    ]);
    return `<article class="card trip-card is-${status}" aria-labelledby="${titleId}">
      <div class="trip-head">${dateChip(t.startDate)}<div class="grow"><h3 id="${titleId}">${esc(t.name)}</h3><div class="sub-line"><span class="trip-dates">${ui.icon(
      'calendar'
    )}<span>${esc(dateRange(t.startDate, t.endDate))} · ${n ? esc(U.plural(n, 'night')) : 'Day trip'}</span></span>${badge}</div></div>${menu}</div>
      ${t.hotels.length ? `<ul class="hotel-list">${t.hotels.map((h) => hotelItem(h, t)).join('')}</ul>` : '<p class="muted no-hotel">No hotel for this trip</p>'}
      <dl class="trip-costs">${rows.join('')}</dl>
      ${t.notes ? `<p class="card-sub trip-notes">${esc(t.notes)}</p>` : ''}
    </article>`;
  }

  function hotelItem(h, t) {
    const q = mapsQuery(h.name, h.address);
    const hasAddress = !!h.address.trim();
    const n = nights(h);
    const address = hasAddress
      ? `<a class="hotel-address" href="${esc(mapsSearchUrl(q))}" target="_blank" rel="noopener noreferrer">${ui.icon('map-pin')}<span>${esc(h.address)}</span>${NEW_TAB}</a>`
      : '<span class="hotel-address muted">No address saved</span>';
    const summary = [
      esc(U.plural(h.rooms, 'room')),
      n ? esc(U.plural(n, 'night')) : 'same-day check-out',
      h.total ? `<strong>${esc(fmt.money(h.total))}</strong>` : 'no price saved',
    ].join(' · ');
    const dates =
      h.checkIn !== t.startDate || h.checkOut !== t.endDate
        ? `<span class="hotel-dates">${ui.icon('calendar')}<span>${esc(dateRange(h.checkIn, h.checkOut))}</span></span>`
        : '';
    const directions = hasAddress
      ? `<a class="btn small ghost hotel-directions" href="${esc(mapsDirectionsUrl(q))}" target="_blank" rel="noopener noreferrer">${ui.icon(
          'directions'
        )}<span>Directions<span class="sr-only"> to ${esc(h.name)}</span></span>${NEW_TAB}</a>`
      : '';
    return `<li class="hotel">
      <div class="hotel-head"><span class="hotel-icon" aria-hidden="true">${ui.icon('bed')}</span><div class="grow"><span class="hotel-name">${esc(
      h.name
    )}</span>${address}</div>${stars(h.rating)}</div>
      <div class="hotel-foot"><div class="hotel-math"><span>${summary}</span>${dates}</div>${directions}</div>
      ${h.notes ? `<p class="hotel-notes">${esc(h.notes)}</p>` : ''}
    </li>`;
  }

  // Every hotel stay that has started, grouped by hotel name and address.
  function placesCard(trips, today) {
    const groups = new Map();
    trips.forEach((t) =>
      t.hotels.forEach((h) => {
        if (h.checkIn > today) return;
        const key = `${h.name.trim().toLowerCase()}|${h.address.trim().toLowerCase()}`;
        const p = groups.get(key) || { name: h.name, address: h.address, stays: 0, nights: 0, cost: 0, ratings: [], last: '' };
        p.stays += 1;
        p.nights += nights(h);
        p.cost += h.total;
        if (h.rating > 0) p.ratings.push(h.rating);
        if (h.checkIn >= p.last) Object.assign(p, { last: h.checkIn, name: h.name, address: h.address });
        groups.set(key, p);
      })
    );
    const places = [...groups.values()].sort((a, b) => b.last.localeCompare(a.last) || U.compareText(a.name, b.name));
    if (!places.length) return '';
    const items = places.map((p) => {
      const count = p.ratings.length;
      const avg = count ? p.ratings.reduce((sum, r) => sum + r, 0) / count : 0;
      const label = count > 1 ? `Average rating ${avg.toFixed(1)} out of 5 from ${count} ratings` : '';
      const facts = [
        U.plural(p.stays, 'stay'),
        U.plural(p.nights, 'night'),
        p.cost ? `${fmt.money(p.cost)} spent` : '',
        `last stayed ${fmt.date(p.last)}`,
      ]
        .filter(Boolean)
        .map(esc)
        .join(' · ');
      const hasAddress = !!p.address.trim();
      const link = hasAddress
        ? `<a class="icon-btn" href="${esc(mapsSearchUrl(mapsQuery(p.name, p.address)))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(
            `Open ${p.name} in Google Maps (new tab)`
          )}" title="Open in Google Maps">${ui.icon('external')}</a>`
        : '';
      return `<li class="list-item place"><span class="place-icon" aria-hidden="true">${ui.icon('map-pin')}</span><div class="grow"><div class="title">${esc(p.name)}</div>${
        hasAddress ? `<div class="sub">${esc(p.address)}</div>` : ''
      }<div class="sub">${facts}</div></div><div class="place-side">${stars(avg, label)}${link}</div></li>`;
    });
    return `<section class="card places-card" aria-labelledby="travel-places"><div class="card-header"><h2 id="travel-places">Places we've stayed</h2><span class="card-sub">${
      places.length === 1 ? '1 hotel' : `${places.length} hotels`
    }, ratings averaged across stays</span></div><ul class="list places-list">${items.join('')}</ul></section>`;
  }

  /* ---------- Trip form ---------- */
  // Blank means $0. Returns cents, or null when the entry is invalid (the error is shown inline).
  function optionalMoney(form, name) {
    if (!String(form.elements[name].value || '').trim()) return 0;
    return HB.forms.readMoney(form, name, { allowZero: true });
  }

  function looseCents(input) {
    const raw = input ? String(input.value || '').trim() : '';
    const cents = raw ? U.parseMoney(raw) : 0;
    return Number.isFinite(cents) && cents > 0 ? cents : 0;
  }

  function tripForm(trip) {
    const F = HB.forms;
    const today = U.todayISO();
    const t = trip || { name: '', startDate: today, endDate: U.addDays(today, 2), hotels: [], food: 0, gas: 0, souvenirs: 0, misc: 0, notes: '' };
    let counter = 0;

    function hotelFieldset(data) {
      const h = { ...BLANK_HOTEL, ...data };
      const k = ++counter;
      const rating = h.rating || 0;
      const radio = (value, inner, cls) =>
        `<label class="${cls}${value && value <= rating ? ' on' : ''}"><input type="radio" name="hotelRating_${k}" value="${value}"${
          value === rating ? ' checked' : ''
        }>${inner}</label>`;
      const ratingField = `<fieldset class="field full star-input" data-field="hotelRating_${k}"><legend>Rating</legend><div class="star-row">${radio(
        0,
        '<span>Not rated</span>',
        'star-none'
      )}${[1, 2, 3, 4, 5].map((n) => radio(n, `<span class="sr-only">${n} out of 5 stars</span>${ui.icon('star')}`, 'star-option')).join('')}</div></fieldset>`;
      return `<fieldset class="hotel-fieldset split-box" data-hotel="${k}">
        <legend>Hotel ${k}</legend>
        <input type="hidden" name="hotelId_${k}" value="${esc(h.id)}">
        <div class="form-grid">
          ${ui.field({ label: 'Hotel name', name: `hotelName_${k}`, value: h.name, required: true, cls: 'full', extra: { maxlength: '120', autocomplete: 'off' } })}
          ${ui.field({
            label: 'Address',
            name: `hotelAddress_${k}`,
            value: h.address,
            cls: 'full',
            hint: `<a class="maps-check" data-maps-check target="_blank" rel="noopener noreferrer" hidden>${ui.icon(
              'map-pin'
            )}<span>Check this address on Google Maps</span>${NEW_TAB}</a>`,
            extra: { maxlength: '300', autocomplete: 'off', placeholder: 'Street, city, state or province' },
          })}
          ${ui.field({ label: 'Check-in', name: `hotelIn_${k}`, type: 'date', value: h.checkIn })}
          ${ui.field({ label: 'Check-out', name: `hotelOut_${k}`, type: 'date', value: h.checkOut })}
          ${ui.field({
            label: 'Rooms booked',
            name: `hotelRooms_${k}`,
            type: 'number',
            value: String(h.rooms),
            extra: { min: '1', max: String(store.MAX_HOTEL_ROOMS), step: '1', inputmode: 'numeric' },
          })}
          ${F.moneyField({ label: 'Total price', name: `hotelTotal_${k}`, cents: h.total || null, hint: 'For all rooms and nights combined.' })}
          ${ratingField}
          ${ui.field({
            label: 'Hotel notes',
            name: `hotelNotes_${k}`,
            type: 'textarea',
            value: h.notes,
            cls: 'full',
            extra: { maxlength: '2000', placeholder: 'Breakfast, parking, pool, distance to the rink...' },
          })}
        </div>
        <div class="hotel-fieldset-foot"><span class="hint" data-hotel-math></span><button type="button" class="btn small subtle danger-text" data-hotel-remove>${ui.icon(
          'trash'
        )}<span>Remove<span class="sr-only" data-hotel-label> hotel ${k}</span></span></button></div>
      </fieldset>`;
    }

    const firstHotels = trip ? t.hotels : [{ checkIn: t.startDate, checkOut: t.endDate }];
    const body = `<p class="muted form-note">Travel is kept separate from player budgets. Only the trip name and dates are required.</p>
      <div class="form-grid">
        ${ui.field({ label: 'Trip name', name: 'name', value: t.name, required: true, cls: 'full', extra: { maxlength: '120', autocomplete: 'off', placeholder: 'e.g. Spring Classic' } })}
        ${ui.field({ label: 'Start date', name: 'startDate', type: 'date', value: t.startDate, required: true })}
        ${ui.field({ label: 'End date', name: 'endDate', type: 'date', value: t.endDate, required: true })}
      </div>
      <h3 class="form-section-title">${ui.icon('bed')}<span>Hotels</span></h3>
      <p class="hint hotels-hint">Add each hotel you stayed at. For a day trip, remove the hotel or leave it blank.</p>
      <div class="stack hotel-fieldsets" data-hotels>${firstHotels.map((h) => hotelFieldset(h)).join('')}</div>
      <div class="hotel-add-row"><button type="button" class="btn small" data-hotel-add>${ui.icon('plus')}<span>Add a hotel</span></button></div>
      <h3 class="form-section-title">${ui.icon('wallet')}<span>Other costs</span></h3>
      <div class="form-grid">
        ${F.moneyField({ label: 'Food budget', name: 'food', cents: t.food || null })}
        ${F.moneyField({ label: 'Gas', name: 'gas', cents: t.gas || null })}
        ${F.moneyField({ label: 'Souvenirs', name: 'souvenirs', cents: t.souvenirs || null })}
        ${F.moneyField({ label: 'Miscellaneous', name: 'misc', cents: t.misc || null, hint: 'Parking, tolls, laundry and anything else.' })}
        ${ui.field({ label: 'Trip notes', name: 'notes', type: 'textarea', value: t.notes, cls: 'full', extra: { maxlength: '2000' } })}
        <div class="preview-box full" data-trip-preview aria-live="polite"></div>
      </div>`;

    const actions = [
      { label: 'Cancel', kind: 'ghost', value: 'cancel' },
      { label: trip ? 'Save trip' : 'Add trip', kind: 'primary', submit: true },
    ];
    if (trip) actions.unshift({ label: 'Delete', kind: 'subtle danger-text', value: 'delete' });

    ui.modal({
      title: trip ? 'Edit trip' : 'New trip',
      size: 'lg',
      body,
      actions,
      initialFocus: '[name=name]',
      onOpen(dialog, form) {
        const list = form.querySelector('[data-hotels]');
        const addBtn = form.querySelector('[data-hotel-add]');
        const preview = form.querySelector('[data-trip-preview]');
        const blocks = () => [...list.querySelectorAll('[data-hotel]')];
        const input = (fs, prefix) => form.elements[prefix + fs.dataset.hotel];
        let prevStart = form.elements.startDate.value;
        let prevEnd = form.elements.endDate.value;

        function renumber() {
          blocks().forEach((fs, i) => {
            fs.querySelector('legend').textContent = `Hotel ${i + 1}`;
            fs.querySelector('[data-hotel-label]').textContent = ` hotel ${i + 1}`;
          });
          addBtn.disabled = blocks().length >= store.MAX_TRIP_HOTELS;
        }

        function syncStars(fs) {
          const checked = fs.querySelector('.star-input input:checked');
          const value = checked ? Number(checked.value) : 0;
          fs.querySelectorAll('.star-option').forEach((label) => label.classList.toggle('on', Number(label.querySelector('input').value) <= value));
        }

        function update() {
          let hotels = 0;
          blocks().forEach((fs) => {
            const address = input(fs, 'hotelAddress_').value.trim();
            const link = fs.querySelector('[data-maps-check]');
            if (address) link.href = mapsSearchUrl(mapsQuery(input(fs, 'hotelName_').value, address));
            else link.removeAttribute('href');
            link.hidden = !address;

            const checkIn = input(fs, 'hotelIn_').value;
            const checkOut = input(fs, 'hotelOut_').value;
            const n = nightsBetween(checkIn, checkOut);
            const roomsValue = Number(input(fs, 'hotelRooms_').value);
            const rooms = Number.isInteger(roomsValue) && roomsValue >= 1 && roomsValue <= store.MAX_HOTEL_ROOMS ? roomsValue : 0;
            const total = looseCents(input(fs, 'hotelTotal_'));
            hotels += total;
            let summary;
            if (!U.isValidISO(checkIn) || !U.isValidISO(checkOut)) summary = 'Choose check-in and check-out dates to count the nights.';
            else if (checkOut < checkIn) summary = 'Check-out is before check-in.';
            else if (!rooms) summary = `Enter the number of rooms (1 to ${store.MAX_HOTEL_ROOMS}).`;
            else {
              const stay = `${U.plural(rooms, 'room')} · ${n ? U.plural(n, 'night') : 'same-day check-out'}`;
              summary = total ? `${stay} · ${fmt.money(total)} total` : `${stay}. Add the total price for this hotel.`;
            }
            fs.querySelector('[data-hotel-math]').textContent = summary;
          });
          const other = U.sumBy(COSTS, (c) => looseCents(form.elements[c.key]));
          preview.innerHTML = `Hotels <strong>${esc(fmt.money(hotels))}</strong> + other costs <strong>${esc(fmt.money(other))}</strong> = trip total <strong>${esc(
            fmt.money(hotels + other)
          )}</strong>`;
        }

        // Hotel dates that matched the trip dates (or were blank) follow the trip dates when they change.
        function tripDatesChanged(changed) {
          const start = form.elements.startDate;
          const end = form.elements.endDate;
          if (changed === 'startDate' && U.isValidISO(start.value) && (!U.isValidISO(end.value) || end.value < start.value)) {
            const length = U.isValidISO(prevStart) && U.isValidISO(prevEnd) ? Math.max(0, U.daysBetween(prevStart, prevEnd)) : 0;
            end.value = U.addDays(start.value, length);
          }
          blocks().forEach((fs) => {
            const checkIn = input(fs, 'hotelIn_');
            const checkOut = input(fs, 'hotelOut_');
            if (U.isValidISO(start.value) && (!checkIn.value || checkIn.value === prevStart)) checkIn.value = start.value;
            if (U.isValidISO(end.value) && (!checkOut.value || checkOut.value === prevEnd)) checkOut.value = end.value;
          });
          prevStart = start.value;
          prevEnd = end.value;
        }

        form.addEventListener('click', (event) => {
          const add = event.target.closest('[data-hotel-add]');
          const remove = event.target.closest('[data-hotel-remove]');
          if (add) {
            if (blocks().length >= store.MAX_TRIP_HOTELS) return;
            list.insertAdjacentHTML('beforeend', hotelFieldset({ checkIn: form.elements.startDate.value, checkOut: form.elements.endDate.value }));
            renumber();
            update();
            list.lastElementChild.querySelector('[name^="hotelName_"]').focus();
          } else if (remove) {
            const fs = remove.closest('[data-hotel]');
            const index = blocks().indexOf(fs);
            fs.remove();
            renumber();
            update();
            const rest = blocks();
            const next = rest[index] || rest[index - 1];
            (next ? next.querySelector('[name^="hotelName_"]') : addBtn).focus();
          }
        });
        form.addEventListener('input', update);
        form.addEventListener('change', (event) => {
          const name = event.target.name || '';
          if (name === 'startDate' || name === 'endDate') tripDatesChanged(name);
          if (name.startsWith('hotelRating_')) syncStars(event.target.closest('[data-hotel]'));
          update();
        });
        renumber();
        update();
      },
      onSubmit(form) {
        return saveTrip(form, trip);
      },
      onClose(result) {
        if (result === 'delete') deleteTrip(trip);
      },
    });
  }

  function saveTrip(form, trip) {
    const F = HB.forms;
    let ok = true;
    const name = form.elements.name.value.trim();
    if (!name) {
      ui.setError(form, 'name', 'Enter a name for the trip, like "Spring Classic".');
      ok = false;
    }
    const startDate = F.readDate(form, 'startDate');
    const endDate = F.readDate(form, 'endDate');
    if (!startDate || !endDate) ok = false;
    else if (endDate < startDate) {
      ui.setError(form, 'endDate', "The end date can't be before the start date.");
      ok = false;
    }
    const data = { name, startDate, endDate, notes: form.elements.notes.value.trim(), hotels: [] };
    COSTS.forEach((c) => {
      const cents = optionalMoney(form, c.key);
      if (cents === null) ok = false;
      data[c.key] = cents || 0;
    });

    form.querySelectorAll('[data-hotel]').forEach((fs) => {
      const k = fs.dataset.hotel;
      const value = (prefix) => String(form.elements[prefix + k].value || '').trim();
      const checked = fs.querySelector('.star-input input:checked');
      const hotel = {
        id: value('hotelId_'),
        name: value('hotelName_'),
        address: value('hotelAddress_'),
        rooms: Number(value('hotelRooms_')),
        rating: checked ? Number(checked.value) : 0,
        notes: value('hotelNotes_'),
      };
      // A hotel left completely blank is skipped, so a day trip doesn't need it removed.
      if (!hotel.name && !hotel.address && !hotel.notes && !hotel.rating && !value('hotelTotal_')) return;
      if (!hotel.name) {
        ui.setError(form, `hotelName_${k}`, 'Enter the hotel name.');
        ok = false;
      }
      hotel.checkIn = F.readDate(form, `hotelIn_${k}`);
      hotel.checkOut = F.readDate(form, `hotelOut_${k}`);
      if (!hotel.checkIn || !hotel.checkOut) ok = false;
      else if (hotel.checkOut < hotel.checkIn) {
        ui.setError(form, `hotelOut_${k}`, "Check-out can't be before check-in.");
        ok = false;
      }
      if (!Number.isInteger(hotel.rooms) || hotel.rooms < 1 || hotel.rooms > store.MAX_HOTEL_ROOMS) {
        ui.setError(form, `hotelRooms_${k}`, `Enter a whole number from 1 to ${store.MAX_HOTEL_ROOMS}.`);
        ok = false;
      }
      hotel.total = optionalMoney(form, `hotelTotal_${k}`);
      if (hotel.total === null) ok = false;
      data.hotels.push(hotel);
    });
    if (!ok) return false;

    // Show the saved trip even if the year filter was set to a different year.
    const v = getView();
    if (v.year !== 'all' && String(calc.yearOf(store.state, startDate)) !== String(v.year)) v.year = 'all';
    const undo = store.checkpoint();
    const saved = trip ? store.updateTrip(trip.id, data) : store.addTrip(data);
    if (!saved) {
      ui.toast("This trip was deleted in another tab, so it couldn't be saved.", { type: 'error' });
      return true;
    }
    ui.toast(trip ? 'Trip updated' : 'Trip added', { action: { label: 'Undo', run: undo } });
    return true;
  }

  async function deleteTrip(trip) {
    const stays = trip.hotels.length ? ` and its ${esc(U.plural(trip.hotels.length, 'hotel stay'))}` : '';
    const answer = await ui.confirm({
      title: 'Delete trip?',
      message: `<p>This removes <strong>${esc(trip.name)}</strong> (${esc(dateRange(trip.startDate, trip.endDate))})${stays} from Travel. Player budgets aren't affected.</p>`,
      confirmLabel: 'Delete trip',
      danger: true,
    });
    if (!answer) return;
    const undo = store.checkpoint();
    store.deleteTrip(trip.id);
    ui.toast('Trip deleted', { action: { label: 'Undo', run: undo } });
  }

  HB.pages.travel = {
    title: 'Travel',
    render,
    topActions: () => `<button type="button" class="btn primary" id="top-add-trip" data-action="add-trip">${ui.icon('plus')}<span>New trip</span></button>`,
    actions: {
      'add-trip': () => tripForm(),
      'edit-trip': (target) => {
        const trip = store.trip(target.dataset.id);
        if (trip) tripForm(trip);
      },
      'delete-trip': (target) => {
        const trip = store.trip(target.dataset.id);
        if (trip) deleteTrip(trip);
      },
    },
    changes: {
      'travel-year': (target) => {
        getView().year = target.value;
        HB.app.render();
      },
    },
  };
})();
