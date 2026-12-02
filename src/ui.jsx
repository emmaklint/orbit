// Shared building blocks on top of Konsta UI:
// - useStore: re-render when the data changes
// - toasts with Undo (announced to screen readers)
// - AppSheet: Konsta's Sheet as a real dialog (focus in, focus back, Back closes)
// - SwipeRow: swipe a list row to reveal its actions; long press opens them too
// - InlineText: tap text to edit it in place

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { Sheet, Toast, Button, Actions, ActionsGroup, ActionsButton, ActionsLabel } from 'konsta/react';
import { pushLayer, back, backThen } from './nav.js';

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
export const StoreContext = createContext(null);
export function useStore() {
  const store = useContext(StoreContext);
  useSyncExternalStore(store.subscribe, store.version);
  return store;
}

// ---------------------------------------------------------------------------
// Toast with Undo. One at a time, about 4 seconds.
// ---------------------------------------------------------------------------
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(0);
  const show = useCallback((text, undo) => {
    clearTimeout(timer.current);
    setToast({ text, undo, key: Date.now() });
    timer.current = setTimeout(() => setToast((t) => t && { ...t, closing: true }), undo ? 4000 : 3000);
  }, []);
  const open = !!toast && !toast.closing;
  return (
    <ToastContext.Provider value={show}>
      {children}
      <Toast
        position="center"
        opened={open}
        className="toast"
        button={
          toast?.undo && (
            <Button
              rounded
              clear
              small
              inline
              onClick={() => {
                clearTimeout(timer.current);
                setToast(null);
                toast.undo();
              }}
            >
              Undo
            </Button>
          )
        }
      >
        <div className="shrink">{toast?.text}</div>
      </Toast>
      {/* Screen readers hear the toast from here. */}
      <div role="status" aria-live="polite" className="sr-only">
        {open ? toast.text : ''}
      </div>
    </ToastContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Layer: opening adds a history entry; Back (any kind) calls onClose.
// Close from the UI with back(), never by flipping state directly.
// ---------------------------------------------------------------------------
export function useLayer(opened, onClose, owner) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (opened) pushLayer(() => closeRef.current(), owner);
  }, [opened, owner]);
}

// ---------------------------------------------------------------------------
// AppSheet: a Konsta Sheet that behaves like a dialog.
// ---------------------------------------------------------------------------
// Where focus was before a sheet took it, so it can go back there.
let lastFocusOutside = null;
document.addEventListener('focusin', (e) => {
  if (!e.target.closest?.('.app-sheet, .k-actions')) lastFocusOutside = e.target;
});

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function AppSheet({ opened, onClose, label, children, className = '' }) {
  const ref = useRef(null);
  const opener = useRef(null);
  useLayer(opened, onClose);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (opened) {
      opener.current = el.contains(document.activeElement) ? lastFocusOutside : document.activeElement;
      // Focus may already have been moved in by the opener (for the keyboard
      // on iPhone); otherwise move it to the first field, or the sheet.
      if (!el.contains(document.activeElement)) {
        (el.querySelector('[data-autofocus]') || el).focus({ preventScroll: true });
      }
    } else if (opener.current) {
      const o = opener.current;
      opener.current = null;
      if (o.isConnected) o.focus({ preventScroll: true });
    }
  }, [opened]);

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      back();
    } else if (e.key === 'Tab') {
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  return (
    <Sheet
      ref={ref}
      opened={opened}
      onBackdropClick={back}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-hidden={!opened}
      inert={!opened}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={'app-sheet ' + className}
    >
      {children}
    </Sheet>
  );
}

// Open a sheet from a tap and focus a field in it in the same tap, so the
// keyboard shows on iPhone.
export function openAndFocus(setOpen, fieldId) {
  flushSync(() => setOpen(true));
  const el = document.getElementById(fieldId);
  el?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Actions (long press menu): the same actions as the swipe, plus extras.
// ---------------------------------------------------------------------------
const ActionsContext = createContext(() => {});
export const useActions = () => useContext(ActionsContext);

export function ActionsProvider({ children }) {
  const [menu, setMenu] = useState(null);
  const [opened, setOpened] = useState(false);
  useLayer(opened, () => setOpened(false));
  const show = useCallback((title, actions) => {
    setMenu({ title, actions });
    setOpened(true);
  }, []);
  // Close the menu first, then run the action (it may open a sheet).
  const run = (fn) => backThen(() => setTimeout(fn, 0));
  return (
    <ActionsContext.Provider value={show}>
      {children}
      <Actions opened={opened} onBackdropClick={back} role="dialog" aria-modal="true" aria-label={menu?.title} inert={!opened}>
        <ActionsGroup>
          {menu?.title && <ActionsLabel>{menu.title}</ActionsLabel>}
          {menu?.actions.map((a) => (
            <ActionsButton key={a.label} onClick={() => run(a.onClick)} className={a.destructive ? 'text-red-600' : ''}>
              {a.label}
            </ActionsButton>
          ))}
        </ActionsGroup>
        <ActionsGroup>
          <ActionsButton bold onClick={back}>
            Cancel
          </ActionsButton>
        </ActionsGroup>
      </Actions>
    </ActionsContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// SwipeRow: a list row you can swipe left to show its actions.
// The same actions are in the long-press menu (and so reachable without
// swiping). Only one row is open at a time.
// ---------------------------------------------------------------------------
let closeOpenRow = null;
const LONG_PRESS_MS = 500;

export function SwipeRow({ actions, menuTitle, menuExtras = [], children }) {
  const showActions = useActions();
  const content = useRef(null);
  const buttons = useRef(null);
  const g = useRef(null); // gesture
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const justSwiped = useRef(false);

  const width = () => buttons.current?.offsetWidth || 0;
  const close = useCallback(() => setOffset(0), []);

  useEffect(() => () => closeOpenRow === close && (closeOpenRow = null), [close]);

  function openMenu() {
    showActions(menuTitle, [...actions, ...menuExtras]);
  }

  function onPointerDown(e) {
    if (e.button > 0) return;
    if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
    g.current = {
      x: e.clientX,
      y: e.clientY,
      start: offset,
      id: e.pointerId,
      swiping: false,
      timer: setTimeout(() => {
        if (g.current && !g.current.swiping) {
          g.current = null;
          navigator.vibrate?.(10);
          openMenu();
        }
      }, LONG_PRESS_MS),
    };
  }
  function onPointerMove(e) {
    const s = g.current;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.swiping) {
      if (Math.abs(dy) > 10) {
        clearTimeout(s.timer);
        g.current = null; // a scroll
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        s.swiping = true;
        clearTimeout(s.timer);
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      } else return;
    }
    s.offset = Math.max(-width() * 1.2, Math.min(0, s.start + dx));
    setOffset(s.offset);
  }
  function onPointerUp() {
    const s = g.current;
    g.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    if (!s.swiping) return;
    // The browser sends a click right after; that one isn't a tap.
    justSwiped.current = true;
    setTimeout(() => (justSwiped.current = false), 50);
    setDragging(false);
    const open = s.offset < -width() / 2;
    setOffset(open ? -width() : 0);
    closeOpenRow = open ? close : null;
  }

  // A swipe shouldn't also count as a tap on what's under the finger.
  function onClickCapture(e) {
    if (justSwiped.current) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (offset !== 0) {
      if (!e.target.closest('.swipe-actions')) {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    }
  }

  return (
    <li
      className="swipe-row"
      data-swipe-row
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
      onContextMenu={(e) => {
        // Right click on desktop: same menu as long press.
        e.preventDefault();
        openMenu();
      }}
    >
      <div className="swipe-actions" ref={buttons} aria-hidden={offset === 0} inert={offset === 0}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            className={'swipe-action ' + (a.destructive ? 'bg-red-600' : a.secondary ? 'bg-gray-600' : 'bg-primary')}
            onClick={() => {
              close();
              a.onClick();
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div
        ref={content}
        className={'swipe-content' + (dragging ? ' dragging' : '')}
        style={{ transform: offset ? `translateX(${offset}px)` : undefined }}
      >
        {children}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// InlineText: shows text; tap to edit in place. Return or leaving saves.
// Empty text is not saved (the old text comes back).
// ---------------------------------------------------------------------------
export function InlineText({ value, onSave, id, placeholder, startEditing = false, label, className = '' }) {
  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState(value);
  const input = useRef(null);
  const done = useRef(false); // finish() runs once per edit

  function start() {
    done.current = false;
    flushSync(() => {
      setDraft(value);
      setEditing(true);
    });
    input.current?.focus();
  }
  // save: false when cancelled with Escape.
  function finish(save = true) {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    const text = draft.trim();
    if (save && text && text !== value) onSave(text);
  }

  if (editing) {
    return (
      <input
        ref={input}
        id={id}
        className={'inline-input ' + className}
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        maxLength={500}
        enterKeyHint="done"
        autoFocus={startEditing}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish();
          if (e.key === 'Escape') {
            e.stopPropagation();
            finish(false);
          }
        }}
      />
    );
  }
  return (
    <button type="button" className={'inline-text ' + className} onClick={start} aria-label={label ? `${label}: ${value || placeholder}` : undefined}>
      {value || <span className="opacity-60">{placeholder}</span>}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Icons (inline, stroke only)
// ---------------------------------------------------------------------------
const svg = (d, size = 24) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
export const Icon = {
  prev: svg(<path d="M15 5l-7 7 7 7" />),
  next: svg(<path d="M9 5l7 7-7 7" />),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  info: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>, 22),
  send: svg(<path d="M12 19V5M6 11l6-6 6 6" />),
  inbox: svg(<><path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 13h5a3 3 0 0 0 6 0h5" /></>),
  settings: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  today: svg(<><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  loops: svg(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3" /></>),
};
