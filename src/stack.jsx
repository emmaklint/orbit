// A stack of pages for one tab. Konsta has no router, so this is ours:
// - push(page): the new page slides in from the right (fades with reduced motion)
// - Back (button, Android back, browser back): the top page slides out
// - Edge swipe: drag from the left edge to go back, like iOS

import { createContext, useContext, useRef, useState, useCallback, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { pushLayer, back, reducedMotion } from './nav.js';

const StackContext = createContext(null);
export const useStack = () => useContext(StackContext);

const ANIM_MS = 320;
let nextKey = 1;

export function Stack({ owner, root, render, active }) {
  // Each entry: { key, page, leaving }
  const [pages, setPages] = useState([]);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const topEl = useRef(null);
  const swipe = useRef(null);

  const pop = useCallback(() => {
    const top = pagesRef.current.filter((p) => !p.leaving).at(-1);
    if (!top) return;
    setPages((ps) => ps.map((p) => (p.key === top.key ? { ...p, leaving: true } : p)));
    setTimeout(() => setPages((ps) => ps.filter((p) => p.key !== top.key)), reducedMotion() ? 150 : ANIM_MS);
  }, []);

  // push(page, { sync }) — sync renders it right away, so a field on the new
  // page can be focused in the same tap (keyboard on iPhone).
  const push = useCallback(
    (page, { sync = false } = {}) => {
      const entry = { key: nextKey++, page, leaving: false };
      const add = () => setPages((ps) => [...ps, entry]);
      if (sync) flushSync(add);
      else add();
      pushLayer(pop, owner);
      return entry.key;
    },
    [owner, pop]
  );

  // Change the props of an open page (for example a new loop getting its id).
  const replace = useCallback((key, page) => {
    setPages((ps) => ps.map((p) => (p.key === key ? { ...p, page } : p)));
  }, []);

  const api = { push, replace, back, depth: pages.length };

  // ---- edge swipe back ----
  function onEdgeDown(e) {
    if (e.button > 0 || !topEl.current) return;
    swipe.current = { x: e.clientX, t: performance.now(), id: e.pointerId, dx: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onEdgeMove(e) {
    const s = swipe.current;
    if (!s || e.pointerId !== s.id) return;
    s.dx = Math.max(0, e.clientX - s.x);
    topEl.current.style.transition = 'none';
    topEl.current.style.transform = `translateX(${s.dx}px)`;
  }
  function onEdgeUp() {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !topEl.current) return;
    const el = topEl.current;
    const speed = s.dx / Math.max(1, performance.now() - s.t);
    el.style.transition = '';
    if (s.dx > el.offsetWidth / 3 || speed > 0.5) {
      el.style.transform = 'translateX(100%)';
      back();
    } else {
      el.style.transform = '';
    }
  }

  const visible = pages.filter((p) => !p.leaving);
  const topKey = visible.at(-1)?.key;

  useEffect(() => {
    if (topEl.current) topEl.current.style.transform = '';
  }, [topKey]);

  return (
    <StackContext.Provider value={api}>
      <div className="stack" hidden={!active}>
        <div className="stack-page" inert={!!topKey}>
          {root}
        </div>
        {pages.map((p) => {
          const isTop = p.key === topKey;
          return (
            <div
              key={p.key}
              ref={isTop ? topEl : undefined}
              className={'stack-page pushed' + (p.leaving ? ' leaving' : '')}
              inert={!isTop}
            >
              <PageKeyContext.Provider value={p.key}>{render(p.page)}</PageKeyContext.Provider>
            </div>
          );
        })}
        {topKey && <div className="edge-swipe" onPointerDown={onEdgeDown} onPointerMove={onEdgeMove} onPointerUp={onEdgeUp} onPointerCancel={onEdgeUp} />}
      </div>
    </StackContext.Provider>
  );
}

const PageKeyContext = createContext(null);
export const usePageKey = () => useContext(PageKeyContext);
