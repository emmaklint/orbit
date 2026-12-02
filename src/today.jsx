// Today tab: one day at a time. Arrows or a sideways swipe change the day.

import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Page, Navbar, Link, List, ListItem, Block, BlockTitle } from 'konsta/react';
import { today, addDays } from './store.js';
import { useStore, useToast, Icon } from './ui.jsx';
import { TaskRow } from './loops.jsx';
import { useSheets } from './sheets.jsx';
import { dayTitle, dayName, dateLine } from './dates.js';
import { reducedMotion } from './nav.js';

export const TodayPage = forwardRef(function TodayPage(_, ref) {
  const store = useStore();
  const toast = useToast();
  const sheets = useSheets();
  const [day, setDay] = useState(today());
  const [slide, setSlide] = useState(null); // 'from-left' | 'from-right'
  const pageRef = useRef(null);
  const lastToday = useRef(today());
  const swipe = useRef(null);

  function go(n) {
    setDay((d) => (n === 0 ? today() : addDays(d, n)));
    setSlide(n === 0 ? null : n > 0 ? 'from-right' : 'from-left');
  }

  // Tapping the Today tab again: back to today, at the top.
  useImperativeHandle(ref, () => ({
    reset() {
      if (day !== today()) go(0);
      pageRef.current?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    },
  }));

  // Opened again on a new day while looking at "today": follow the date.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const t = today();
      if (t !== lastToday.current) {
        setDay((d) => (d === lastToday.current ? t : d));
        lastToday.current = t;
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Sideways swipe anywhere except on a task row (rows have their own swipe).
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' || e.target.closest('[data-swipe-row]')) return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function onPointerUp(e) {
    const s = swipe.current;
    swipe.current = null;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  }

  const tasks = store.plannedFor(day);
  const anchors = store.anchors(day);
  const next = addDays(day, 1);

  return (
    <Page ref={pageRef} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (swipe.current = null)} className="touch-pan-y">
      <Navbar
        title={dayTitle(day)}
        subtitle={dateLine(day)}
        left={
          <Link iconOnly onClick={() => go(-1)} aria-label="Previous day">
            {Icon.prev}
          </Link>
        }
        right={
          <Link iconOnly onClick={() => go(1)} aria-label="Next day">
            {Icon.next}
          </Link>
        }
      />
      <div key={day} className={slide || ''}>
        {!tasks.length && <Block>Nothing planned. Pick something from your loops.</Block>}
        <List strong inset>
          {tasks.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              actions={[
                {
                  label: 'Tomorrow',
                  secondary: true,
                  onClick: () => {
                    store.plan(t.id, next);
                    toast(`Moved to ${dayName(next)}`, () => store.plan(t.id, day));
                  },
                },
                {
                  label: t.done_at ? 'Not done' : 'Done',
                  onClick: () => {
                    const done = !t.done_at;
                    store.setDone(t.id, done);
                    toast(done ? 'Done' : 'Not done', () => store.setDone(t.id, !done));
                  },
                },
              ]}
            />
          ))}
          <ListItem link chevron={false} title="Pick from loops" media={<span className="text-primary">{Icon.plus}</span>} onClick={() => sheets.pick(day)} />
        </List>

        {anchors.length > 0 && (
          <>
            <BlockTitle>Fixed points</BlockTitle>
            <List strong inset>
              {anchors.map((a) => (
                <ListItem key={a.id} title={a.title} after={a.at.slice(0, 5)} />
              ))}
            </List>
          </>
        )}
      </div>
    </Page>
  );
});
