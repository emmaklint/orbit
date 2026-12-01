// Orbit views: Capture, Loops, Today. Switched with a bottom tab bar.
// Plain iOS list patterns. Views read from and write to the store only,
// and re-render on store changes.

import { COLORS, DISTANCES } from './store.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const dot = (loop) => `<span class="dot" style="background:${COLORS[loop.color] || COLORS.coral}"></span>`;

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const CHEVRON = '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------------------------------------------------------------------------
// Completed tasks fade at once but only move (or leave Capture) after a
// moment, so nothing jumps away from your finger. Tap again to undo.
// ---------------------------------------------------------------------------
const settling = new Map(); // task id -> done state it had before the tap
const settleTimers = new Map();
const SETTLE_MS = 1000;

function effectiveDone(t) {
  return settling.has(t.id) ? settling.get(t.id) : !!t.done_at;
}

function orderForDisplay(tasks) {
  return [...tasks.filter((t) => !effectiveDone(t)), ...tasks.filter((t) => effectiveDone(t))];
}

function taskRow(t, extra = '') {
  return `
    <li class="row task${t.done_at ? ' done' : ''}" data-task="${t.id}">
      <button class="check" data-toggle="${t.id}" role="checkbox" aria-checked="${!!t.done_at}" aria-label="${esc(t.title)}">
        <span class="box">${TICK}</span>
      </button>
      <span class="task-title">${esc(t.title)}</span>
      ${extra}
    </li>`;
}

function taskRows(tasks) {
  return orderForDisplay(tasks).map((t) => taskRow(t)).join('');
}

function makeToggle(store, rerender) {
  return (id) => {
    const task = store.task(id);
    if (!task) return;
    if (!settling.has(id)) settling.set(id, !!task.done_at);
    clearTimeout(settleTimers.get(id));
    settleTimers.set(
      id,
      setTimeout(() => {
        settling.delete(id);
        settleTimers.delete(id);
        rerender();
      }, SETTLE_MS)
    );
    store.toggleTask(id);
  };
}

// ---------------------------------------------------------------------------
// View frame: small title in the top bar once the large title scrolls under
// it, a scroll area, and an optional add bar.
// ---------------------------------------------------------------------------
function frame({ name, title, addBar = null, body = '' }) {
  const el = document.createElement('section');
  el.className = 'view' + (addBar ? ' has-bar' : '');
  el.dataset.view = name;
  el.innerHTML = `
    <header class="navbar"><div class="nav-title">${esc(title)}</div></header>
    <div class="scroller">${body}</div>
    ${
      addBar
        ? `<form class="addbar" autocomplete="off">
             <input class="add-input" type="text" enterkeyhint="done" placeholder="${esc(addBar)}" aria-label="${esc(addBar)}" maxlength="500">
             <button class="add-btn" type="submit" aria-label="Add">${PLUS}</button>
           </form>`
        : ''
    }`;

  const navbar = el.querySelector('.navbar');
  const scroller = el.querySelector('.scroller');
  let ticking = false;
  scroller.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const big = scroller.querySelector('.bigtitle');
        const threshold = big ? big.offsetTop + big.offsetHeight - navbar.offsetHeight : 40;
        navbar.classList.toggle('scrolled', scroller.scrollTop > threshold);
      });
    },
    { passive: true }
  );

  let input = null;
  if (addBar) {
    input = el.querySelector('.add-input');
    // Keep the keyboard open when tapping +.
    el.querySelector('.add-btn').addEventListener('pointerdown', (e) => e.preventDefault());
  }
  return { el, scroller, input };
}

function onAddBar(el, handler) {
  const form = el.querySelector('.addbar');
  const input = form.querySelector('.add-input');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    if (handler(title) !== false) input.value = '';
  });
}

// ---------------------------------------------------------------------------
// Capture: write anything down, give it a loop later with "Move".
// ---------------------------------------------------------------------------
export function captureView({ store, rerender }) {
  const { el, scroller } = frame({ name: 'capture', title: 'Capture', addBar: 'New item' });
  const toggle = makeToggle(store, rerender);

  onAddBar(el, (title) => {
    store.capture(title);
    scroller.scrollTop = 0;
  });

  // A native picker: on iPhone this opens the standard iOS menu.
  function movePicker(t) {
    const groups = DISTANCES.map((d) => {
      const loops = store.loops(d);
      if (!loops.length) return '';
      return `<optgroup label="${cap(d)}">${loops.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</optgroup>`;
    }).join('');
    if (!groups) return '';
    return `
      <label class="move">
        <span>Move</span>
        <select data-move="${t.id}" aria-label="Move to loop">
          <option value="" selected disabled>Move to…</option>${groups}
        </select>
      </label>`;
  }

  function render() {
    const items = store.inbox().filter((t) => !t.done_at || settling.has(t.id));
    const rows = orderForDisplay(items).map((t) => taskRow(t, movePicker(t))).join('');
    scroller.innerHTML = `
      <h1 class="bigtitle">Capture</h1>
      ${rows ? `<ul class="list">${rows}</ul>` : '<p class="empty">Nothing here yet.</p>'}`;
  }

  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (t) toggle(t.dataset.toggle);
  });
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-move]');
    if (sel && sel.value) store.moveTask(sel.dataset.move, sel.value);
  });

  return { el, name: 'capture', render };
}

// ---------------------------------------------------------------------------
// Loops: grouped list (Now, Soon, Resting). Tap a loop to open it in place.
// ---------------------------------------------------------------------------
export function loopsView({ store, rerender, footer }) {
  const { el } = frame({
    name: 'loops',
    title: 'Loops',
    body: `<div class="loops-content"></div><div class="loops-footer"></div>`,
  });
  const content = el.querySelector('.loops-content');
  el.querySelector('.loops-footer').append(footer);
  const toggle = makeToggle(store, rerender);
  let openId = null;

  function loopRow(l) {
    const open = l.id === openId;
    const head = `
      <button class="row loop-row" data-open="${l.id}" aria-expanded="${open}">
        ${dot(l)}
        <span class="loop-name">${esc(l.name)}</span>
        <span class="count">${store.openCount(l.id) || ''}</span>
        ${CHEVRON}
      </button>`;
    if (!open) return `<li class="loop${open ? ' open' : ''}">${head}</li>`;
    const seg = DISTANCES.map(
      (d) => `<button data-distance="${d}" aria-pressed="${l.distance === d}">${cap(d)}</button>`
    ).join('');
    return `
      <li class="loop open" data-panel="${l.id}">
        ${head}
        <div class="loop-body">
          <div class="seg" role="group" aria-label="Distance">${seg}</div>
          <ul class="sublist">${taskRows(store.tasks(l.id))}</ul>
          <form class="inline-add" data-add="${l.id}" autocomplete="off">
            <span class="inline-plus">${PLUS}</span>
            <input type="text" enterkeyhint="done" placeholder="New task" aria-label="New task in ${esc(l.name)}" maxlength="500">
          </form>
        </div>
      </li>`;
  }

  function render() {
    // Keep focus and typed text in an open add field across re-renders.
    const active = document.activeElement;
    const focusedAdd = active && el.contains(active) && active.closest('[data-add]')?.dataset.add;
    const draft = focusedAdd ? active.value : '';

    const sections = DISTANCES.map((d) => {
      const loops = store.loops(d);
      if (!loops.length) return '';
      return `<h2 class="section">${cap(d)}</h2><ul class="list">${loops.map(loopRow).join('')}</ul>`;
    }).join('');
    content.innerHTML = `<h1 class="bigtitle">Loops</h1>${sections || '<p class="empty">No loops yet.</p>'}`;

    if (focusedAdd) {
      const input = content.querySelector(`[data-add="${focusedAdd}"] input`);
      if (input) {
        input.value = draft;
        input.focus({ preventScroll: true });
      }
    }
  }

  content.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-add]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input');
    const title = input.value.trim();
    if (!title) return;
    input.value = '';
    store.addTask(form.dataset.add, title);
  });

  content.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle],[data-distance],[data-open]');
    if (!t) return;
    if (t.dataset.toggle) return toggle(t.dataset.toggle);
    if (t.dataset.distance) {
      const id = t.closest('[data-panel]').dataset.panel;
      store.setDistance(id, t.dataset.distance);
      requestAnimationFrame(() => content.querySelector(`[data-panel="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      return;
    }
    openId = openId === t.dataset.open ? null : t.dataset.open;
    render();
  });

  return { el, name: 'loops', render };
}

// ---------------------------------------------------------------------------
// Today: tasks from loops that are now, grouped by loop.
// ---------------------------------------------------------------------------
export function todayView({ store, rerender }) {
  const { el, scroller, input } = frame({ name: 'today', title: 'Today', addBar: 'New task' });
  const toggle = makeToggle(store, rerender);

  onAddBar(el, (title) => {
    const loop = store.firstNowLoop();
    if (!loop) return false;
    store.addTask(loop.id, title);
  });

  function render() {
    const nowLoops = store.loops('now');
    const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const groups = nowLoops
      .map(
        (loop) => `
        <h2 class="section">${dot(loop)}${esc(loop.name)}</h2>
        <ul class="list">${taskRows(store.tasks(loop.id)) || '<li class="row muted">No tasks</li>'}</ul>`
      )
      .join('');
    scroller.innerHTML = `
      <p class="dateline">${esc(date)}</p>
      <h1 class="bigtitle">Today</h1>
      ${groups || '<p class="empty">No loops are set to Now.</p>'}`;
    input.disabled = nowLoops.length === 0;
  }

  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (t) toggle(t.dataset.toggle);
  });

  return { el, name: 'today', render };
}

// ---------------------------------------------------------------------------
// Tab bar
// ---------------------------------------------------------------------------
const ICONS = {
  capture: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  loops: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5a4.5 4.5 0 1 1-4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

export function tabBar({ onSelect }) {
  const el = document.createElement('nav');
  el.className = 'tabbar';
  el.setAttribute('aria-label', 'Views');
  el.innerHTML = ['capture', 'loops', 'today']
    .map(
      (name) => `
      <button class="tab" data-tab="${name}">
        <span class="tab-icon">${ICONS[name]}<span class="badge" hidden></span></span>
        <span class="tab-label">${cap(name)}</span>
      </button>`
    )
    .join('');
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) onSelect(t.dataset.tab);
  });
  return {
    el,
    select(name) {
      el.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
    },
    setBadge(name, n) {
      const b = el.querySelector(`[data-tab="${name}"] .badge`);
      b.hidden = !n;
      b.textContent = n > 99 ? '99+' : String(n);
    },
  };
}
