// Sheets: capture, pick from loops, task details, move to loop.
// One provider holds which sheet is open; screens open them with useSheets().

import { createContext, useContext, useState, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { Toolbar, Link, List, ListItem, ListInput, Block, Button, Checkbox } from 'konsta/react';
import { DISTANCES } from './store.js';
import { useStore, useToast, AppSheet, Icon } from './ui.jsx';
import { back } from './nav.js';
import { dayName } from './dates.js';

const SheetsContext = createContext(null);
export const useSheets = () => useContext(SheetsContext);

const DISTANCE_NAME = { now: 'Close', soon: 'Soon', resting: 'Resting' };

export function SheetsProvider({ children }) {
  const [open, setOpen] = useState(null); // { kind, ... }
  const close = useCallback(() => setOpen((o) => (o ? { ...o, closed: true } : o)), []);
  const is = (kind) => open?.kind === kind && !open.closed;

  const api = {
    // Capture: open and focus the field in the same tap (keyboard on iPhone).
    capture() {
      flushSync(() => setOpen({ kind: 'capture' }));
      document.getElementById('capture-field')?.focus({ preventScroll: true });
    },
    pick: (day) => setOpen({ kind: 'pick', day }),
    details: (taskId) => setOpen({ kind: 'details', taskId }),
    moveToLoop: (taskId) => setOpen({ kind: 'move', taskId }),
  };

  return (
    <SheetsContext.Provider value={api}>
      {children}
      <CaptureSheet opened={is('capture')} onClose={close} />
      <PickSheet opened={is('pick')} day={open?.day} onClose={close} />
      <DetailsSheet opened={is('details')} taskId={open?.taskId} onClose={close} />
      <MoveSheet opened={is('move')} taskId={open?.taskId} onClose={close} />
    </SheetsContext.Provider>
  );
}

function SheetBar({ title, titleId, done = 'Done' }) {
  return (
    <Toolbar top className="sheet-bar">
      <h2 id={titleId} className="font-semibold text-lg px-2 truncate">
        {title}
      </h2>
      <Link onClick={back}>{done}</Link>
    </Toolbar>
  );
}

// ---------------------------------------------------------------------------
// Capture: one field, straight to the inbox. Never to Today.
// ---------------------------------------------------------------------------
function CaptureSheet({ opened, onClose }) {
  const store = useStore();
  const toast = useToast();
  const [text, setText] = useState('');

  function send(e) {
    e?.preventDefault();
    const title = text.trim();
    if (!title) return;
    const id = store.capture(title);
    setText('');
    back();
    toast('In your inbox', () => store.removeTask(id));
  }

  return (
    <AppSheet opened={opened} onClose={onClose} label="Capture">
      <form onSubmit={send} className="capture-form">
        <List strong inset className="my-4">
          <ListInput
            inputId="capture-field"
            type="textarea"
            placeholder="What's on your mind?"
            aria-label="Capture"
            value={text}
            maxLength={500}
            enterKeyHint="send"
            inputClassName="min-h-24"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
            }}
          />
        </List>
        <Block className="flex justify-end gap-2">
          <Button type="button" clear inline rounded onClick={back}>
            Cancel
          </Button>
          <Button type="submit" inline rounded disabled={!text.trim()} aria-label="Send to inbox">
            <span className="flex items-center gap-1">{Icon.send} Send</span>
          </Button>
        </Block>
      </form>
    </AppSheet>
  );
}

// ---------------------------------------------------------------------------
// Pick from loops: tasks from close loops, soon loops one tap away, resting
// loops never.
// ---------------------------------------------------------------------------
function PickSheet({ opened, day, onClose }) {
  const store = useStore();
  const [showSoon, setShowSoon] = useState(false);
  if (!day) return <AppSheet opened={false} onClose={onClose} label="Pick" />;

  const loops = [...store.loops('now'), ...(showSoon ? store.loops('soon') : [])];
  const groups = loops.map((l) => ({ l, tasks: store.openTasks(l.id) })).filter((g) => g.tasks.length);
  const hasSoon = store.loops('soon').some((l) => store.openTasks(l.id).length);
  const title = `Pick for ${dayName(day)}`;

  return (
    <AppSheet opened={opened} onClose={onClose} label={title} className="tall">
      <SheetBar title={title} />
      <div className="sheet-scroll">
        {groups.length ? (
          <List strong inset>
            {groups.map((g) => [
              <ListItem key={g.l.id} groupTitle title={g.l.name} />,
              ...g.tasks.map((t) => (
                <ListItem
                  key={t.id}
                  label
                  title={t.title}
                  media={<Checkbox component="div" checked={t.planned_for === day} onChange={() => store.plan(t.id, t.planned_for === day ? null : day)} />}
                />
              )),
            ])}
          </List>
        ) : (
          <Block>No open tasks in your close loops. Add some on a loop's page.</Block>
        )}
        {hasSoon && (
          <List strong inset>
            <ListItem link chevron={false} title={showSoon ? 'Hide soon loops' : 'Show soon loops'} aria-expanded={showSoon} onClick={() => setShowSoon(!showSoon)} />
          </List>
        )}
      </div>
    </AppSheet>
  );
}

// ---------------------------------------------------------------------------
// Task details: planned date, deadline, loop. Nothing else.
// ---------------------------------------------------------------------------
function DetailsSheet({ opened, taskId, onClose }) {
  const store = useStore();
  const toast = useToast();
  const task = taskId && store.task(taskId);
  if (!task) return <AppSheet opened={false} onClose={onClose} label="Details" />;

  function change(label, apply, revert) {
    apply();
    toast(label, revert);
  }

  return (
    <AppSheet opened={opened} onClose={onClose} label={`Details for ${task.title}`}>
      <SheetBar title={task.title} />
      <List strong inset>
        <ListInput
          label="Planned for"
          type="date"
          value={task.planned_for || ''}
          clearButton={!!task.planned_for}
          onClear={() => {
            const before = task.planned_for;
            change('Not planned', () => store.plan(task.id, null), () => store.plan(task.id, before));
          }}
          onChange={(e) => {
            const before = task.planned_for;
            const v = e.target.value || null;
            change(v ? `Planned for ${dayName(v)}` : 'Not planned', () => store.plan(task.id, v), () => store.plan(task.id, before));
          }}
        />
        <ListInput
          label="Deadline"
          type="date"
          value={task.deadline || ''}
          clearButton={!!task.deadline}
          onClear={() => {
            const before = task.deadline;
            change('Deadline removed', () => store.setDeadline(task.id, null), () => store.setDeadline(task.id, before));
          }}
          onChange={(e) => {
            const before = task.deadline;
            const v = e.target.value || null;
            change(v ? 'Deadline set' : 'Deadline removed', () => store.setDeadline(task.id, v), () => store.setDeadline(task.id, before));
          }}
        />
        <ListInput
          label="Loop"
          type="select"
          dropdown
          value={task.loop_id || ''}
          onChange={(e) => {
            const before = task.loop_id;
            const v = e.target.value || null;
            const name = v ? store.loop(v)?.name : 'Inbox';
            change(`Moved to ${name}`, () => store.moveToLoop(task.id, v), () => store.moveToLoop(task.id, before));
          }}
        >
          <option value="">Inbox</option>
          {DISTANCES.map((d) => {
            const loops = store.loops(d);
            return loops.length ? (
              <optgroup key={d} label={DISTANCE_NAME[d]}>
                {loops.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </ListInput>
      </List>
    </AppSheet>
  );
}

// ---------------------------------------------------------------------------
// Move to loop: pick a loop for an inbox item.
// ---------------------------------------------------------------------------
function MoveSheet({ opened, taskId, onClose }) {
  const store = useStore();
  const toast = useToast();
  const task = taskId && store.task(taskId);
  if (!task) return <AppSheet opened={false} onClose={onClose} label="Move to loop" />;

  function move(loop) {
    const before = task.loop_id;
    store.moveToLoop(task.id, loop.id);
    back();
    toast(`Moved to ${loop.name}`, () => store.moveToLoop(task.id, before));
  }

  return (
    <AppSheet opened={opened} onClose={onClose} label="Move to loop" className="tall">
      <SheetBar title="Move to loop" done="Cancel" />
      <div className="sheet-scroll">
        {store.loops().length ? (
          <List strong inset>
            {DISTANCES.map((d) => {
              const loops = store.loops(d);
              if (!loops.length) return null;
              return [
                <ListItem key={d} groupTitle title={DISTANCE_NAME[d]} />,
                ...loops.map((l) => <ListItem key={l.id} link chevron={false} title={l.name} onClick={() => move(l)} />),
              ];
            })}
          </List>
        ) : (
          <Block>No loops yet. Add one in Loops first.</Block>
        )}
      </div>
    </AppSheet>
  );
}

