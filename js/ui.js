/* UI building blocks: icons, dialogs, confirmations, toasts and form helpers. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;
  const esc = U.escapeHtml;

  const ICONS = {
    dashboard: '<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.5"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/>',
    players: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.6c2.1.7 3.5 2.6 3.5 5.4"/>',
    expenses: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    plans: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
    years: '<path d="M3 21h18"/><rect x="5" y="11" width="3.5" height="7" rx="1"/><rect x="10.25" y="5" width="3.5" height="13" rx="1"/><rect x="15.5" y="13" width="3.5" height="5" rx="1"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    alert: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    more: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    wallet: '<path d="M5 7V6a2 2 0 0 1 2-2h11v3"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h2"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
    reset: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    puck: '<ellipse cx="12" cy="9" rx="8" ry="3.5"/><path d="M4 9v5c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5V9"/>',
    travel: '<rect x="6" y="6" width="12" height="13" rx="2"/><path d="M9 6V4h6v2M10 10v5M14 10v5M8.5 19v2M15.5 19v2"/>',
    bed: '<path d="M3 5v15M3 16h18M21 20v-6a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="12" r="1.8"/>',
    'map-pin': '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    directions: '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z"/><path d="M9 14.5V12a2 2 0 0 1 2-2h4.5M13.5 8l2 2-2 2"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    star: '<path d="M12 2.8l2.84 5.76 6.36.92-4.6 4.48 1.08 6.33L12 17.3l-5.68 2.99 1.08-6.33-4.6-4.48 6.36-.92z"/>',
    'star-half':
      '<path d="M12 2.8L9.16 8.56 2.8 9.48l4.6 4.48-1.08 6.33L12 17.3z" fill="currentColor" stroke="none"/><path d="M12 2.8l2.84 5.76 6.36.92-4.6 4.48 1.08 6.33L12 17.3l-5.68 2.99 1.08-6.33-4.6-4.48 6.36-.92z"/>',
  };

  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  }

  /* ---------- Small render helpers ---------- */
  function avatar(player, size = '') {
    if (!player) return '';
    const bg = player.color || '#64748b';
    const label = player.number ? `#${player.number}` : U.initials(player.name);
    return `<span class="avatar ${size}" style="--avatar-bg:${esc(bg)};--avatar-fg:${U.readableTextOn(bg)}" aria-hidden="true">${esc(label)}</span>`;
  }

  function playerTag(player) {
    if (!player) return '<span class="muted">Unknown</span>';
    return `<span class="player-tag"><span class="dot" style="--dot:${esc(player.color)}"></span>${esc(player.name)}</span>`;
  }

  function categoryTag(category) {
    if (!category) return '';
    return `<span class="cat-tag"><span class="dot" style="--dot:${esc(category.color)}"></span>${esc(category.name)}</span>`;
  }

  function money(cents, { signed = false, cls = '' } = {}) {
    const text = HB.fmt.money(cents);
    const sign = signed && cents > 0 ? '+' : '';
    return `<span class="money ${cents < 0 ? 'negative' : ''} ${cls}">${sign}${esc(text)}</span>`;
  }

  function progress(ratio, status, label) {
    const pct = ratio == null ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
    const text = label || (ratio == null ? 'No budget set' : `${Math.round(ratio * 100)}% of budget used`);
    return `<div class="progress ${status || ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${esc(text)}"><span style="width:${pct.toFixed(1)}%"></span></div>`;
  }

  function statusBadge(status) {
    const map = {
      ok: ['On track', 'ok'],
      warn: ['Almost there', 'warn'],
      over: ['Over budget', 'over'],
      nobudget: ['No budget', 'muted'],
      none: ['No budget', 'muted'],
      active: ['Active', 'ok'],
      upcoming: ['Starts soon', 'info'],
      completed: ['Completed', 'muted'],
      stopped: ['Stopped', 'warn'],
    };
    const [text, kind] = map[status] || [status, 'muted'];
    return `<span class="badge ${kind}">${esc(text)}</span>`;
  }

  function emptyState({ iconName = 'info', title, text = '', actions = '' }) {
    return `<div class="empty-state">${icon(iconName, 'empty-icon')}<h3>${esc(title)}</h3>${text ? `<p>${text}</p>` : ''}${actions ? `<div class="empty-actions">${actions}</div>` : ''}</div>`;
  }

  /* ---------- Form helpers ---------- */
  function attrs(map = {}) {
    return Object.entries(map)
      .filter(([, v]) => v !== false && v != null)
      .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
      .join('');
  }

  function field({ label, name, type = 'text', value = '', id, hint = '', options, required = false, extra = {}, cls = '', prefix = '' }) {
    const fid = id || `f_${name}_${Math.random().toString(36).slice(2, 7)}`;
    const hintId = hint ? `${fid}_hint` : null;
    const errId = `${fid}_err`;
    const describedBy = [hintId, errId].filter(Boolean).join(' ');
    let control;
    if (type === 'select') {
      control = `<select id="${fid}" name="${esc(name)}"${attrs({ required, 'aria-describedby': describedBy, ...extra })}>${(options || [])
        .map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}${o.disabled ? ' disabled' : ''}>${esc(o.label)}</option>`)
        .join('')}</select>`;
    } else if (type === 'textarea') {
      control = `<textarea id="${fid}" name="${esc(name)}" rows="2"${attrs({ required, 'aria-describedby': describedBy, ...extra })}>${esc(value)}</textarea>`;
    } else {
      control = `<input id="${fid}" name="${esc(name)}" type="${type}" value="${esc(value)}"${attrs({ required, 'aria-describedby': describedBy, ...extra })}>`;
      if (prefix) control = `<div class="input-prefix"><span aria-hidden="true">${esc(prefix)}</span>${control}</div>`;
    }
    return `<div class="field ${cls}" data-field="${esc(name)}"><label for="${fid}">${esc(label)}${required ? ' <span class="req" aria-hidden="true">*</span>' : ''}</label>${control}${
      hint ? `<p class="hint" id="${hintId}">${hint}</p>` : ''
    }<p class="error" id="${errId}" role="alert" hidden></p></div>`;
  }

  function checkbox({ label, name, checked = false, hint = '', value = 'on', cls = '' }) {
    return `<label class="check ${cls}"><input type="checkbox" name="${esc(name)}" value="${esc(value)}"${checked ? ' checked' : ''}><span>${esc(label)}${
      hint ? `<small>${hint}</small>` : ''
    }</span></label>`;
  }

  function formValues(form) {
    const values = {};
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      if (el.type === 'checkbox') {
        if (form.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(el.name)}"]`).length > 1) {
          values[el.name] = values[el.name] || [];
          if (el.checked) values[el.name].push(el.value);
        } else values[el.name] = el.checked;
      } else if (el.type === 'radio') {
        if (el.checked) values[el.name] = el.value;
      } else values[el.name] = el.value;
    }
    return values;
  }

  function setError(form, name, message) {
    const wrap = form.querySelector(`[data-field="${CSS.escape(name)}"]`);
    if (!wrap) return;
    const err = wrap.querySelector('.error');
    const control = wrap.querySelector('input, select, textarea');
    if (err) {
      err.textContent = message || '';
      err.hidden = !message;
    }
    if (control) control.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function clearErrors(form) {
    form.querySelectorAll('.field .error').forEach((el) => {
      el.textContent = '';
      el.hidden = true;
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.setAttribute('aria-invalid', 'false'));
  }

  function focusFirstError(form) {
    const el = form.querySelector('[aria-invalid="true"]');
    if (el) el.focus();
  }

  /* ---------- Dialogs ---------- */
  const openDialogs = [];

  function modal({ title, body, size = 'md', actions, onSubmit, onOpen, onClose, initialFocus }) {
    const dialog = document.createElement('dialog');
    dialog.className = `modal modal-${size}`;
    const titleId = U.uid('dlg');
    dialog.setAttribute('aria-labelledby', titleId);
    const buttons = (actions || [{ label: 'Cancel', kind: 'ghost', value: 'cancel' }, { label: 'Save', kind: 'primary', submit: true }])
      .map((a) =>
        a.submit
          ? `<button type="submit" class="btn ${a.kind || 'primary'}">${esc(a.label)}</button>`
          : `<button type="button" class="btn ${a.kind || 'ghost'}" data-dialog-value="${esc(a.value || 'cancel')}">${esc(a.label)}</button>`
      )
      .join('');
    dialog.innerHTML = `<form class="modal-form" novalidate>
      <header class="modal-header"><h2 id="${titleId}">${esc(title)}</h2>
        <button type="button" class="icon-btn" data-dialog-value="cancel" aria-label="Close">${icon('close')}</button></header>
      <div class="modal-body">${body}</div>
      <footer class="modal-footer">${buttons}</footer></form>`;
    document.body.appendChild(dialog);
    const form = dialog.querySelector('form');
    let result = 'cancel';

    const close = (value) => {
      result = value;
      if (dialog.open) dialog.close();
    };
    dialog.addEventListener('close', () => {
      const i = openDialogs.indexOf(dialog);
      if (i >= 0) openDialogs.splice(i, 1);
      // Messages shown inside the dialog stay on screen after it closes.
      const live = dialog.querySelectorAll(':scope > .toasts > .toast:not(.leaving)');
      if (live.length) {
        const host = toastHost();
        live.forEach((t) => host.appendChild(t));
      }
      dialog.remove();
      if (onClose) onClose(result);
    });
    dialog.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-dialog-value]');
      if (btn && dialog.contains(btn)) close(btn.dataset.dialogValue);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      clearErrors(form);
      const outcome = onSubmit ? onSubmit(form, close) : true;
      // false = validation failed, 'keep' = saved but stay open (e.g. "add another").
      Promise.resolve(outcome).then((ok) => {
        if (ok === false) focusFirstError(form);
        else if (ok !== 'keep') close('submit');
      });
    });

    openDialogs.push(dialog);
    dialog.showModal();
    if (onOpen) onOpen(dialog, form, close);
    const focusTarget = initialFocus ? form.querySelector(initialFocus) : form.querySelector('.modal-body input:not([type=hidden]):not([type=checkbox]), .modal-body select, .modal-body textarea');
    if (focusTarget) focusTarget.focus();
    else {
      const primary = form.querySelector('.modal-footer .primary, .modal-footer .danger');
      if (primary) primary.focus();
    }
    return { dialog, form, close };
  }

  // Resolves to null when cancelled, or { checked } when confirmed.
  function confirm({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, checkbox: box }) {
    return new Promise((resolve) => {
      let answer = null;
      modal({
        title,
        size: 'sm',
        body: `<div class="confirm-message">${message}</div>${box ? checkbox({ label: box.label, name: 'confirmCheck', checked: !!box.checked, hint: box.hint || '' }) : ''}`,
        actions: [
          { label: cancelLabel, kind: 'ghost', value: 'cancel' },
          { label: confirmLabel, kind: danger ? 'danger' : 'primary', submit: true },
        ],
        initialFocus: '.modal-footer [type=submit]',
        onSubmit(form) {
          answer = { checked: box ? form.elements.confirmCheck.checked : false };
          return true;
        },
        onClose() {
          resolve(answer);
        },
      });
    });
  }

  function hasOpenDialog() {
    return openDialogs.length > 0;
  }

  /* ---------- Toasts ---------- */
  // Toasts go inside the top open dialog (so they render above the modal), otherwise in #toasts.
  function toastHost() {
    const dialog = openDialogs.length ? openDialogs[openDialogs.length - 1] : null;
    let host = dialog ? dialog.querySelector(':scope > .toasts') : document.getElementById('toasts');
    if (!host) {
      host = document.createElement('div');
      host.className = 'toasts';
      if (!dialog) host.id = 'toasts';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      (dialog || document.body).appendChild(host);
    }
    return host;
  }

  function toast(message, { type = 'success', action, duration } = {}) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const iconName = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check';
    el.innerHTML = `${icon(iconName, 'toast-icon')}<span class="toast-text">${esc(message)}</span>${
      action ? `<button type="button" class="toast-action">${esc(action.label)}</button>` : ''
    }<button type="button" class="icon-btn toast-close" aria-label="Dismiss">${icon('close')}</button>`;
    // Placed on the next tick so a dialog that is closing after submit doesn't swallow the toast.
    setTimeout(() => toastHost().appendChild(el), 0);

    let timer = null;
    const remove = () => {
      clearTimeout(timer);
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 180);
    };
    const start = () => {
      timer = setTimeout(remove, duration || (action ? 8000 : type === 'error' ? 7000 : 4000));
    };
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', start);
    el.querySelector('.toast-close').addEventListener('click', remove);
    if (action) {
      el.querySelector('.toast-action').addEventListener('click', () => {
        remove();
        action.run();
      });
    }
    start();
    return remove;
  }

  // Close any open dropdown menus when clicking elsewhere or pressing Escape.
  document.addEventListener('click', (event) => {
    document.querySelectorAll('details.menu[open]').forEach((menu) => {
      if (!menu.contains(event.target) || event.target.closest('.menu-list button')) menu.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('details.menu[open]').forEach((menu) => {
      menu.removeAttribute('open');
      const summary = menu.querySelector('summary');
      if (summary) summary.focus();
    });
  });

  function menu(label, items, { iconName = 'more', cls = '' } = {}) {
    return `<details class="menu ${cls}"><summary class="icon-btn" aria-label="${esc(label)}" title="${esc(label)}">${icon(iconName)}</summary><div class="menu-list" role="menu">${items
      .filter(Boolean)
      .map(
        (item) =>
          `<button type="button" role="menuitem" class="${item.danger ? 'danger-text' : ''}" data-action="${esc(item.action)}"${attrs(item.data || {})}${
            item.disabled ? ' disabled' : ''
          }>${item.icon ? icon(item.icon) : ''}<span>${esc(item.label)}</span></button>`
      )
      .join('')}</div></details>`;
  }

  function options(list, valueKey = 'id', labelKey = 'label') {
    return list.map((o) => ({ value: o[valueKey], label: o[labelKey] }));
  }

  HB.ui = {
    icon,
    avatar,
    playerTag,
    categoryTag,
    money,
    progress,
    statusBadge,
    emptyState,
    attrs,
    field,
    checkbox,
    formValues,
    setError,
    clearErrors,
    modal,
    confirm,
    hasOpenDialog,
    toast,
    menu,
    options,
  };
})();
