// Orbit screens: Today and Loops, the bottom bar, and the sheets they open.
// Wireframe look for now: white, black lines, black text.
// Views read from and write to the store only, and re-render on store changes.

import { DISTANCES, today, addDays, parseDay } from './store.js';
import { openSheet, toast } from './ui.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// What people see for each distance.
const DISTANCE_NAME = { now: 'Close', soon: 'Soon', resting: 'Resting' };

const svg = (path, extra = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;
const ICON = {
  prev: svg('<path d="M15 5l-7 7 7 7"/>', 'stroke-width="2.2"'),
  next: svg('<path d="M9 5l7 7-7 7"/>', 'stroke-width="2.2"'),
  later: svg('<path d="M5 12h13M13 6l6 6-6 6"/>', 'stroke-width="2"'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.4"'),
  tick: svg('<path d="M5 12l5 5 9-10"/>', 'stroke-width="2.6"'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 'stroke-width="2.4"'),
  send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 'stroke-width="2.6"'),
  down: svg('<path d="M6 9l6 6 6-6"/>', 'stroke-width="2.2"'),
  grip: svg('<path d="M5 8h14M5 12h14M5 16h14"/>', 'stroke-width="2"'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 'stroke-width="1.8"'),
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>',
  loops: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="6" stroke-width="1.6"/><circle cx="12" cy="12" r="10" stroke-width="1.6" stroke-dasharray="2.5 2.5"/></svg>',
};

// ---------------------------------------------------------------------------
// Day names
// ---------------------------------------------------------------------------
function dayTitle(day) {
  const t = today();
  if (day === t) return 'Today';
  if (day === addDays(t, 1)) return 'Tomorrow';
  if (day === addDays(t, -1)) return 'Yesterday';
  return parseDay(day).toLocaleDateString('en-GB', { weekday: 'long' });
}

// For "Moved to tomorrow" and "Pick for Friday".
function dayName(day) {
  const t = today();
  if (day === t) return 'today';
  if (day === addDays(t, 1)) return 'tomorrow';
  const d = parseDay(day);
  const far = Math.abs(d - parseDay(t)) > 6 * 864e5;
  return d.toLocaleDateString('en-GB', far ? { weekday: 'long', day: 'numeric', month: 'short' } : { weekday: 'long' });
}

const dateLine = (day) => parseDay(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
const time = (at) => at.slice(0, 5);

// After a re-render, put focus back on the control that had it.
function keepFocus(container, render) {
  const key = document.activeElement?.closest?.('[data-key]')?.dataset.key;
  render();
  if (key && container.contains(document.activeElement) === false) {
    container.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------
export function todayView({ store }) {
  const el = document.createElement('section');
  el.className = 'view';
  el.dataset.view = 'today';
  el.setAttribute('aria-label', 'Today');
  el.innerHTML = '<div class="scroller"><div class="today-content"></div></div>';
  const scroller = el.querySelector('.scroller');
  const content = el.querySelector('.today-content');

  let day = today();
  let lastToday = today();

  function render() {
    keepFocus(content, () => {
      const tasks = store.plannedFor(day);
      const anchors = store.anchors(day);
      const next = dayName(addDays(day, 1));
      content.innerHTML = `
        <div class="day-nav">
          <button type="button" class="icon-btn" data-act="prev" data-key="prev" aria-label="Previous day">${ICON.prev}</button>
          <p class="day-date">${esc(dateLine(day))}</p>
          <button type="button" class="icon-btn" data-act="next" data-key="next" aria-label="Next day">${ICON.next}</button>
        </div>
        <h1 class="day-title">${esc(dayTitle(day))}</h1>

        <h2 class="visually-hidden">Anytime</h2>
        ${
          tasks.length
            ? `<ul class="plate">${tasks
                .map(
                  (t) => `
              <li class="plate-row${t.done_at ? ' done' : ''}">
                <button type="button" class="check" role="checkbox" aria-checked="${!!t.done_at}" data-act="toggle" data-id="${t.id}" data-key="toggle-${t.id}">
                  <span class="box">${ICON.tick}</span>
                  <span class="check-text">${esc(t.title)}</span>
                </button>
                <button type="button" class="icon-btn" data-act="later" data-id="${t.id}" data-key="later-${t.id}" aria-label="Move ${esc(t.title)} to ${esc(next)}">${ICON.later}</button>
              </li>`
                )
                .join('')}</ul>`
            : `<p class="plate-empty">Nothing picked for ${esc(dayName(day))} yet.</p>`
        }
        <button type="button" class="pill" data-act="pick" data-key="pick">${ICON.plus}<span>Pick from loops</span></button>

        <h2 class="visually-hidden">Fixed points</h2>
        <ul class="anchors">
          ${anchors
            .map(
              (a) => `
            <li class="anchor">
              <span class="anchor-time">${esc(time(a.at))}</span>
              <span class="anchor-title">${esc(a.title)}</span>
              <button type="button" class="icon-btn small" data-act="unanchor" data-id="${a.id}" data-key="unanchor-${a.id}" aria-label="Remove ${esc(a.title)}">${ICON.close}</button>
            </li>`
            )
            .join('')}
          <li><button type="button" class="pill outline-dashed" data-act="anchor" data-key="anchor">${ICON.plus}<span>Add a fixed point</span></button></li>
        </ul>`;
    });
  }

  function go(n) {
    day = n === 0 ? today() : addDays(day, n);
    render();
    if (n !== 0) {
      content.classList.remove('from-left', 'from-right');
      void content.offsetWidth; // restart the animation
      content.classList.add(n > 0 ? 'from-right' : 'from-left');
    }
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'prev':
        return go(-1);
      case 'next':
        return go(1);
      case 'toggle': {
        const done = !store.task(id)?.done_at;
        store.setDone(id, done);
        if (done) toast('Done', () => store.setDone(id, false));
        return;
      }
      case 'later': {
        const from = day;
        const to = addDays(day, 1);
        store.plan(id, to);
        return toast(`Moved to ${dayName(to)}`, () => store.plan(id, from));
      }
      case 'pick':
        return pickSheet(store, day);
      case 'anchor':
        return anchorSheet(store, day);
      case 'unanchor': {
        const a = store.anchor(id);
        store.removeAnchor(id);
        return a && toast('Removed', () => store.restoreAnchor(a));
      }
    }
  });

  // Swipe left or right to change day (the arrows do the same).
  let swipe = null;
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  scroller.addEventListener('pointerup', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });
  scroller.addEventListener('pointercancel', () => (swipe = null));

  // Back in the app on a new day: if you were looking at today, follow it.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const t = today();
    if (t !== lastToday && day === lastToday) day = t;
    lastToday = t;
    render();
  });

  return {
    el,
    name: 'today',
    render,
    // Tapping the Today tab again: back to today, at the top.
    reset() {
      if (day !== today()) go(0);
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    },
  };
}

// Pick tasks from close loops for a day. Soon loops are one tap away.
// Resting loops never show here.
function pickSheet(store, day) {
  let showSoon = false;
  let unsubscribe;
  openSheet({
    labelledBy: 'pick-title',
    className: 'tall',
    onClose: () => unsubscribe?.(),
    build(body, close) {
      function render() {
        keepFocus(body, () => {
          const loops = [...store.loops('now'), ...(showSoon ? store.loops('soon') : [])];
          const groups = loops
            .map((l) => ({ l, tasks: store.openTasks(l.id) }))
            .filter((g) => g.tasks.length);
          const hasSoon = store.loops('soon').some((l) => store.openTasks(l.id).length);
          body.innerHTML = `
            <div class="sheet-head">
              <h2 id="pick-title">Pick for ${esc(dayName(day))}</h2>
              <button type="button" class="icon-btn round" data-act="close" aria-label="Close">${ICON.close}</button>
            </div>
            ${
              groups.length
                ? groups
                    .map(
                      (g) => `
                <section class="pick-group" aria-labelledby="pg-${g.l.id}">
                  <h3 id="pg-${g.l.id}">${esc(g.l.name)}</h3>
                  <ul class="pick-list">${g.tasks
                    .map((t) => {
                      const on = t.planned_for === day;
                      return `<li><button type="button" class="pick-row" aria-pressed="${on}" data-id="${t.id}" data-key="pick-${t.id}">
                        <span>${esc(t.title)}</span><span class="mark">${on ? ICON.tick : ICON.plus}</span>
                      </button></li>`;
                    })
                    .join('')}</ul>
                </section>`
                    )
                    .join('')
                : `<p class="plate-empty">No open tasks in your close loops.</p>`
            }
            ${
              hasSoon
                ? `<button type="button" class="pill" data-act="soon" data-key="soon" aria-expanded="${showSoon}">${showSoon ? 'Hide soon loops' : 'Show soon loops'}</button>`
                : ''
            }`;
        });
      }
      body.addEventListener('click', (e) => {
        if (e.target.closest('[data-act="close"]')) return close();
        if (e.target.closest('[data-act="soon"]')) {
          showSoon = !showSoon;
          return render();
        }
        const row = e.target.closest('.pick-row');
        if (row) {
          const t = store.task(row.dataset.id);
          store.plan(t.id, t.planned_for === day ? null : day);
        }
      });
      render();
      unsubscribe = store.subscribe(render);
    },
  });
}

// Add a fixed point (an anchor) to a day: a time and a name.
function anchorSheet(store, day) {
  openSheet({
    labelledBy: 'anchor-title',
    build(body, close) {
      body.innerHTML = `
        <form class="sheet-form" autocomplete="off">
          <div class="sheet-head">
            <h2 id="anchor-title">Fixed point for ${esc(dayName(day))}</h2>
            <button type="button" class="icon-btn round" data-act="close" aria-label="Close">${ICON.close}</button>
          </div>
          <label class="field">What
            <input name="title" type="text" maxlength="200" required data-autofocus enterkeyhint="next">
          </label>
          <label class="field">Time
            <input name="at" type="time" required>
          </label>
          <p class="form-error" role="alert"></p>
          <button type="submit" class="pill solid">Add</button>
        </form>`;
      const form = body.querySelector('form');
      body.querySelector('[data-act="close"]').addEventListener('click', close);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = form.title.value.trim();
        const at = form.at.value;
        if (!title || !at) {
          form.querySelector('.form-error').textContent = !title ? 'Write what it is first.' : 'Pick a time first.';
          return;
        }
        store.addAnchor(day, at, title);
        close();
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Capture: one field, straight to the inbox. Never to Today.
// ---------------------------------------------------------------------------
export function captureSheet(store) {
  openSheet({
    labelledBy: 'cap-title',
    className: 'capture',
    build(body, close) {
      body.innerHTML = `
        <form class="capture-form" autocomplete="off">
          <label id="cap-title" for="cap" class="visually-hidden">Capture</label>
          <textarea id="cap" rows="3" maxlength="500" placeholder="What's on your mind?" data-autofocus enterkeyhint="send"></textarea>
          <div class="capture-foot">
            <p class="form-error" role="alert"></p>
            <button type="submit" class="send" aria-label="Drop in inbox">${ICON.send}</button>
          </div>
        </form>`;
      const form = body.querySelector('form');
      const field = form.querySelector('textarea');
      const error = form.querySelector('.form-error');
      // Keep the keyboard up when tapping send.
      form.querySelector('.send').addEventListener('pointerdown', (e) => e.preventDefault());
      field.addEventListener('input', () => (error.textContent = ''));
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          form.requestSubmit();
        }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = field.value.trim();
        if (!text) {
          error.textContent = 'Write something first.';
          return;
        }
        const id = store.capture(text);
        close();
        toast('In your inbox', () => store.removeTask(id));
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Settings: notifications, AI keys, log out. Reuses the static footer block.
// ---------------------------------------------------------------------------
export function settingsSheet(block, home) {
  openSheet({
    labelledBy: 'settings-title',
    className: 'tall',
    onClose: () => home.append(block),
    build(body, close) {
      body.innerHTML = `
        <div class="sheet-head">
          <h2 id="settings-title">Settings</h2>
          <button type="button" class="icon-btn round" data-act="close" aria-label="Close">${ICON.close}</button>
        </div>`;
      body.querySelector('[data-act="close"]').addEventListener('click', close);
      block.hidden = false;
      body.append(block);
    },
  });
}

// ---------------------------------------------------------------------------
// Loops: inbox at the top, then close, soon and resting loops. Scrolling down
// is moving outward. Drag a loop (grip, or long-press) to change its distance.
// Tapping a loop does nothing yet (open question).
// ---------------------------------------------------------------------------
const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE = 8;

export function loopsView({ store, onSettings }) {
  const el = document.createElement('section');
  el.className = 'view';
  el.dataset.view = 'loops';
  el.setAttribute('aria-label', 'Loops');
  el.innerHTML = `
    <div class="scroller">
      <div class="loops-head">
        <h1 class="title">Loops</h1>
        <button type="button" class="icon-btn" data-act="settings" aria-label="Settings">${ICON.settings}</button>
      </div>
      <div class="inbox"></div>
      <div class="loops-content"></div>
    </div>`;
  const scroller = el.querySelector('.scroller');
  const inboxEl = el.querySelector('.inbox');
  const content = el.querySelector('.loops-content');

  let inboxOpen = false;
  let drag = null; // active drag
  let pending = null; // long-press waiting to start
  let renderWhenDone = false;

  function moveMenu(t) {
    const groups = DISTANCES.map((d) => {
      const loops = store.loops(d);
      if (!loops.length) return '';
      return `<optgroup label="${DISTANCE_NAME[d]}">${loops.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</optgroup>`;
    }).join('');
    return `
      <label class="move">
        <span aria-hidden="true">Move</span>
        <select data-move="${t.id}" data-key="move-${t.id}" aria-label="Move ${esc(t.title)} to a loop">
          <option value="" selected disabled>Move to…</option>${groups}
        </select>
      </label>`;
  }

  function renderInbox() {
    keepFocus(inboxEl, () => {
      const items = store.inbox();
      const label = items.length ? `${items.length} in your inbox` : 'Your inbox is empty';
      inboxEl.innerHTML = `
        <button type="button" class="inbox-btn" data-act="inbox" data-key="inbox" aria-expanded="${inboxOpen}" aria-controls="inbox-list">
          <span>${label}</span>${ICON.down}
        </button>
        <ul id="inbox-list" class="inbox-list" ${inboxOpen ? '' : 'hidden'}>
          ${items.map((t) => `<li class="inbox-row"><span class="inbox-text">${esc(t.title)}</span>${moveMenu(t)}</li>`).join('')}
        </ul>`;
    });
  }

  function render() {
    renderInbox();
    // Don't swap rows out from under a press or a drag; render after.
    if (drag || pending) {
      renderWhenDone = true;
      return;
    }
    content.innerHTML = DISTANCES.map((d) => {
      const loops = store.loops(d);
      const rows = loops
        .map(
          (l) => `
          <li class="loop dist-${d}" data-loop="${l.id}">
            <span class="loop-name">${esc(l.name)}</span>
            <span class="grip" aria-hidden="true">${ICON.grip}</span>
          </li>`
        )
        .join('');
      return `
        <section class="drop" data-drop="${d}" aria-label="${DISTANCE_NAME[d]} loops">
          <ul class="loop-list">${rows}<li class="drop-hint">No ${DISTANCE_NAME[d].toLowerCase()} loops</li></ul>
        </section>`;
    }).join('');
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'settings') onSettings();
    if (b.dataset.act === 'inbox') {
      inboxOpen = !inboxOpen;
      renderInbox();
    }
  });
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-move]');
    if (!sel || !sel.value) return;
    const id = sel.dataset.move;
    const loop = store.loop(sel.value);
    store.moveToLoop(id, sel.value);
    toast(`Moved to ${loop.name}`, () => store.moveToLoop(id, null));
  });

  // ---- drag between distances ----
  function targetAt(y) {
    let best = null;
    let bestDist = Infinity;
    for (const sec of content.querySelectorAll('[data-drop]')) {
      const r = sec.getBoundingClientRect();
      const dist = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = sec;
      }
    }
    return best;
  }

  function startDrag(row, x, y) {
    pending = null;
    if (!row.isConnected) row = content.querySelector(`[data-loop="${row.dataset.loop}"]`);
    if (!row) return flushRender();
    row.classList.remove('pressing');
    content.classList.add('dragging-active');
    const r = row.getBoundingClientRect();
    const ghost = row.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.width = r.width + 'px';
    ghost.style.left = r.left + 'px';
    ghost.style.top = r.top + 'px';
    document.body.append(ghost);
    row.classList.add('dragging');
    drag = { row, ghost, id: row.dataset.loop, from: row.closest('[data-drop]').dataset.drop, dy: y - r.top, y, target: null, raf: 0 };
    moveDrag(x, y);
    autoScroll();
  }

  function moveDrag(x, y) {
    drag.y = y;
    drag.ghost.style.top = y - drag.dy + 'px';
    const target = targetAt(y);
    if (target !== drag.target) {
      drag.target?.classList.remove('over');
      drag.target = target;
      target?.classList.add('over');
    }
  }

  // Scroll the list when dragging near the top or bottom edge.
  function autoScroll() {
    if (!drag) return;
    const r = scroller.getBoundingClientRect();
    const top = r.top + 100;
    const bottom = r.bottom - 140;
    if (drag.y < top) scroller.scrollTop -= Math.ceil((top - drag.y) / 8);
    else if (drag.y > bottom) scroller.scrollTop += Math.ceil((drag.y - bottom) / 8);
    moveDrag(0, drag.y);
    drag.raf = requestAnimationFrame(autoScroll);
  }

  function endDrag(cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.row.classList.remove('dragging');
    d.target?.classList.remove('over');
    content.classList.remove('dragging-active');
    const to = d.target?.dataset.drop;
    if (!cancelled && to && to !== d.from) {
      renderWhenDone = false;
      store.setDistance(d.id, to);
      const name = store.loop(d.id)?.name || '';
      toast(`${name}: ${DISTANCE_NAME[to].toLowerCase()}`, () => store.setDistance(d.id, d.from));
    } else flushRender();
  }

  function flushRender() {
    if (renderWhenDone && !drag && !pending) {
      renderWhenDone = false;
      render();
    }
  }

  content.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('[data-loop]');
    if (!row || e.button > 0) return;
    if (e.target.closest('.grip')) {
      e.preventDefault();
      startDrag(row, e.clientX, e.clientY);
      return;
    }
    const timer = setTimeout(() => pending && startDrag(row, pending.x, pending.y), LONG_PRESS_MS);
    pending = { row, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, timer };
    row.classList.add('pressing');
  });

  window.addEventListener('pointermove', (e) => {
    if (drag) return moveDrag(e.clientX, e.clientY);
    if (pending) {
      pending.x = e.clientX;
      pending.y = e.clientY;
      if (Math.abs(e.clientX - pending.x0) > MOVE_TOLERANCE || Math.abs(e.clientY - pending.y0) > MOVE_TOLERANCE) cancelPending();
    }
  });

  function cancelPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.row.classList.remove('pressing');
    pending = null;
    flushRender();
  }

  window.addEventListener('pointerup', () => {
    cancelPending();
    endDrag(false);
  });
  window.addEventListener('pointercancel', () => {
    cancelPending();
    endDrag(true);
  });

  // While dragging, stop the page from scrolling under the finger.
  content.addEventListener('touchmove', (e) => {
    if (drag) e.preventDefault();
  }, { passive: false });
  content.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-loop]')) e.preventDefault();
  });

  return {
    el,
    name: 'loops',
    render,
    reset() {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    },
  };
}

// ---------------------------------------------------------------------------
// Bottom bar: Today and Loops (left is closest), and a round capture button.
// ---------------------------------------------------------------------------
export function bottomBar({ onSelect, onCapture }) {
  const el = document.createElement('div');
  el.className = 'bottombar';
  el.innerHTML = `
    <nav class="tabs" aria-label="Main">
      <button type="button" class="tab" data-tab="today">${ICON.today}<span>Today</span></button>
      <button type="button" class="tab" data-tab="loops">${ICON.loops}<span>Loops</span></button>
    </nav>
    <button type="button" class="capture-btn" aria-label="Capture">${ICON.plus}</button>`;
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) onSelect(t.dataset.tab);
    if (e.target.closest('.capture-btn')) onCapture();
  });
  return {
    el,
    select(name) {
      el.querySelectorAll('.tab').forEach((b) => {
        if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
    },
  };
}
