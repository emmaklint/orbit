// Shared UI pieces: bottom sheets and the undo toast.
//
// Sheets are modal dialogs:
//   - focus moves in, stays in (Tab wraps), and goes back to the opener on close
//   - close by dragging down, tapping outside, Escape, or the phone's back
//     button (each open sheet adds a history entry; Back pops it)
//   - everything behind is inert while a sheet is open
// Toasts are announced to screen readers (role=status) and can carry Undo.

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let behind = []; // elements made inert while a sheet is open
export function setBackground(els) {
  behind = els;
}

const stack = []; // open sheets, last = top

window.addEventListener('popstate', () => {
  // Back button: close the top sheet if its history entry is gone.
  const top = stack[stack.length - 1];
  if (top && history.state?.sheet !== top.id) top.teardown();
});

document.addEventListener('keydown', (e) => {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    top.close();
  } else if (e.key === 'Tab') {
    const items = [...top.panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!top.panel.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
});

let sheetCount = 0;

// Open a sheet. `build(panel, close)` fills it. `label` names the dialog for
// screen readers (or pass labelledBy). Returns { close, panel }.
// Call this straight from a tap handler: then a field focused inside `build`
// gets the keyboard on iPhone.
export function openSheet({ label, labelledBy, build, onClose, className = '' }) {
  const opener = document.activeElement;
  const openerKey = opener?.dataset?.key;
  const id = 'sheet-' + ++sheetCount;

  const root = document.createElement('div');
  root.className = 'sheet-root';
  root.innerHTML = `
    <div class="sheet-backdrop" aria-hidden="true"></div>
    <div class="sheet ${className}" role="dialog" aria-modal="true" tabindex="-1">
      <div class="sheet-handle" aria-hidden="true"><span></span></div>
      <div class="sheet-body"></div>
    </div>`;
  const panel = root.querySelector('.sheet');
  const body = root.querySelector('.sheet-body');
  if (labelledBy) panel.setAttribute('aria-labelledby', labelledBy);
  else panel.setAttribute('aria-label', label);

  document.body.append(root);
  for (const el of behind) el.inert = true;
  for (const s of stack) s.root.inert = true;

  let closed = false;
  const sheet = {
    id,
    root,
    panel,
    close() {
      if (closed) return;
      // Pop our history entry; popstate then tears down.
      if (history.state?.sheet === id) history.back();
      else sheet.teardown();
    },
    teardown() {
      if (closed) return;
      closed = true;
      stack.splice(stack.indexOf(sheet), 1);
      root.classList.remove('open');
      const done = () => root.remove();
      // Remove after the close transition (or a fallback timer, whichever first).
      setTimeout(done, reducedMotion() ? 150 : 400);
      if (stack.length) stack[stack.length - 1].root.inert = false;
      else for (const el of behind) el.inert = false;
      document.activeElement?.blur?.();
      onClose?.();
      // The opener may have been re-rendered meanwhile: find it again by key.
      const back = opener?.isConnected ? opener : openerKey && document.querySelector(`[data-key="${CSS.escape(openerKey)}"]`);
      back?.focus({ preventScroll: true });
    },
  };
  stack.push(sheet);
  history.pushState({ sheet: id }, '');

  build(body, () => sheet.close());

  // Start the open transition next frame. Focus now, inside the tap.
  requestAnimationFrame(() => root.classList.add('open'));
  const auto = body.querySelector('[data-autofocus]');
  (auto || panel).focus({ preventScroll: true });

  root.querySelector('.sheet-backdrop').addEventListener('click', () => sheet.close());
  dragToClose(panel, () => sheet.close());
  return sheet;
}

// Drag the sheet down to close it. Starts from the handle, or from anywhere
// when the sheet's content is scrolled to the top.
function dragToClose(panel, close) {
  let start = null;
  panel.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const onHandle = e.target.closest('.sheet-handle');
    const atTop = panel.scrollTop <= 0;
    if (!onHandle && (!atTop || e.target.closest('input, textarea, select, button'))) return;
    start = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId, moved: false };
  });
  panel.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    start.dy = Math.max(0, e.clientY - start.y);
    if (start.dy > 6 && !start.moved) {
      start.moved = true;
      panel.setPointerCapture(e.pointerId);
      panel.classList.add('dragging');
    }
    if (start.moved) panel.style.transform = `translateY(${start.dy}px)`;
  });
  const end = () => {
    if (!start) return;
    const { dy, t, moved } = start;
    start = null;
    panel.classList.remove('dragging');
    panel.style.transform = '';
    if (!moved) return;
    const speed = dy / Math.max(1, performance.now() - t);
    if (dy > 100 || speed > 0.6) close();
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------------------
// Toast: one at a time, about 4 seconds, optional Undo.
// ---------------------------------------------------------------------------
let toastEl = null;
let toastTimer = 0;

export function toast(text, undo) {
  if (!toastEl) {
    toastEl = document.getElementById('toast');
  }
  clearTimeout(toastTimer);
  toastEl.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'toast-box';
  const span = document.createElement('span');
  span.textContent = text;
  box.append(span);
  if (undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => {
      hide();
      undo();
    });
    box.append(btn);
  }
  toastEl.append(box);
  requestAnimationFrame(() => toastEl.classList.add('show'));
  toastTimer = setTimeout(hide, undo ? 4000 : 3000);
}

function hide() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('show');
  toastTimer = setTimeout(() => (toastEl.innerHTML = ''), 250);
}
