// Loops tab: the loops list, a loop's page, and the inbox page.

import { useState } from 'react';
import { Page, Navbar, NavbarBackLink, Link, List, ListItem, ListInput, Block, Segmented, SegmentedButton, Checkbox } from 'konsta/react';
import { DISTANCES, today } from './store.js';
import { useStore, useToast, SwipeRow, InlineText, Icon } from './ui.jsx';
import { useStack, usePageKey } from './stack.jsx';
import { useSheets } from './sheets.jsx';

export const DISTANCE_NAME = { now: 'Close', soon: 'Soon', resting: 'Resting' };

// ---------------------------------------------------------------------------
// One task row: circle to complete, text to edit, info for details,
// swipe (or long press) for actions.
// ---------------------------------------------------------------------------
export function TaskRow({ task, actions, check = true }) {
  const store = useStore();
  const toast = useToast();
  const sheets = useSheets();
  const details = { label: 'Details', onClick: () => sheets.details(task.id) };

  function toggle() {
    const done = !task.done_at;
    store.setDone(task.id, done);
    toast(done ? 'Done' : 'Not done', () => store.setDone(task.id, !done));
  }
  function rename(title) {
    const before = task.title;
    store.renameTask(task.id, title);
    toast('Renamed', () => store.renameTask(task.id, before));
  }

  return (
    <SwipeRow actions={actions} menuTitle={task.title} menuExtras={[details]}>
      <ListItem
        component="div"
        media={
          check && (
            <Checkbox checked={!!task.done_at} onChange={toggle} className="check-target">
              <span className="sr-only">{task.title}</span>
            </Checkbox>
          )
        }
        title={<InlineText value={task.title} onSave={rename} label="Task" className={task.done_at ? 'line-through opacity-60' : ''} />}
        after={
          <button type="button" className="icon-btn" aria-label={`Details for ${task.title}`} onClick={details.onClick}>
            {Icon.info}
          </button>
        }
      />
    </SwipeRow>
  );
}

// "New task" as the last row: type, press return, the next empty row is ready.
export function NewTaskRow({ onAdd, id }) {
  const [text, setText] = useState('');
  return (
    <ListInput
      inputId={id}
      type="text"
      placeholder="New task"
      value={text}
      enterKeyHint="enter"
      maxLength={500}
      media={<span className="text-primary">{Icon.plus}</span>}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        const title = text.trim();
        if (!title) return;
        onAdd(title);
        setText('');
      }}
      onBlur={() => {
        // Leaving the row with text in it keeps the task, like Reminders.
        const title = text.trim();
        if (title) {
          onAdd(title);
          setText('');
        }
      }}
    />
  );
}

function deleteAction(store, toast, task) {
  return {
    label: 'Delete',
    destructive: true,
    onClick: () => {
      const copy = store.removeTask(task.id);
      toast('Deleted', () => store.restoreTask(copy));
    },
  };
}

// ---------------------------------------------------------------------------
// Loops list
// ---------------------------------------------------------------------------
// Swipe a loop to move it one step closer or further out.
function moveActions(store, toast, loop) {
  const i = DISTANCES.indexOf(loop.distance);
  const move = (to) => () => {
    store.setDistance(loop.id, to);
    toast(`Moved to ${DISTANCE_NAME[to].toLowerCase()}`, () => store.setDistance(loop.id, loop.distance));
  };
  const actions = [];
  if (i > 0) actions.push({ label: 'Closer', onClick: move(DISTANCES[i - 1]) });
  if (i < DISTANCES.length - 1) actions.push({ label: 'Further', onClick: move(DISTANCES[i + 1]) });
  return actions;
}

export function LoopsPage() {
  const store = useStore();
  const stack = useStack();
  const toast = useToast();
  const inboxCount = store.inbox().length;
  const any = store.loops().length > 0;

  function newLoop() {
    // Render the page now and focus its name field in this same tap.
    stack.push({ kind: 'loop', id: null }, { sync: true });
    document.getElementById('loop-name')?.focus();
  }

  return (
    <Page>
      <Navbar
        title="Loops"
        right={
          <Link iconOnly onClick={() => stack.push({ kind: 'settings' })} aria-label="Settings">
            {Icon.settings}
          </Link>
        }
      />
      <List strong inset>
        <ListItem link title="Inbox" media={Icon.inbox} after={inboxCount || ''} onClick={() => stack.push({ kind: 'inbox' })} />
      </List>
      {!any && <Block>Add your first loop below.</Block>}
      <List strong inset>
        {DISTANCES.map((d) => {
          const loops = store.loops(d);
          if (!loops.length) return null;
          return [
            <ListItem key={d} groupTitle title={DISTANCE_NAME[d]} />,
            ...loops.map((l) => (
              <SwipeRow key={l.id} actions={moveActions(store, toast, l)} menuTitle={l.name}>
                <ListItem component="div" link title={l.name} after={store.openCount(l.id) || ''} onClick={() => stack.push({ kind: 'loop', id: l.id })} />
              </SwipeRow>
            )),
          ];
        })}
        <ListItem link chevron={false} title="New loop" media={<span className="text-primary">{Icon.plus}</span>} onClick={newLoop} />
      </List>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// A loop's page. With id null it's a new loop: nothing is saved until it has
// a name.
// ---------------------------------------------------------------------------
export function LoopPage({ id }) {
  const store = useStore();
  const stack = useStack();
  const pageKey = usePageKey();
  const toast = useToast();
  const [draftDistance, setDraftDistance] = useState('now');
  const loop = id ? store.loop(id) : null;

  if (id && !loop) {
    return (
      <Page>
        <Navbar left={<NavbarBackLink onClick={stack.back} text="Loops" />} />
        <Block>This loop is gone.</Block>
      </Page>
    );
  }

  const distance = loop ? loop.distance : draftDistance;
  const tasks = loop ? store.openTasks(loop.id) : [];

  function rename(name) {
    if (!loop) {
      const newId = store.addLoop(name, draftDistance);
      stack.replace(pageKey, { kind: 'loop', id: newId });
      return;
    }
    const before = loop.name;
    store.renameLoop(loop.id, name);
    toast('Renamed', () => store.renameLoop(loop.id, before));
  }

  function setDistance(d) {
    if (!loop) return setDraftDistance(d);
    const before = loop.distance;
    if (before === d) return;
    store.setDistance(loop.id, d);
    toast(`Moved to ${DISTANCE_NAME[d].toLowerCase()}`, () => store.setDistance(loop.id, before));
  }

  return (
    <Page>
      <Navbar
        left={<NavbarBackLink onClick={stack.back} text="Loops" />}
        title={<InlineText id="loop-name" value={loop?.name || ''} placeholder="Loop name" label="Loop name" startEditing={!loop} onSave={rename} />}
      />
      <Block>
        <Segmented strong role="radiogroup" aria-label="Distance">
          {DISTANCES.map((d) => (
            <SegmentedButton key={d} strong active={distance === d} role="radio" aria-checked={distance === d} onClick={() => setDistance(d)}>
              {DISTANCE_NAME[d]}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>
      {loop ? (
        <>
          {!tasks.length && <Block>No tasks yet. Type one below.</Block>}
          <List strong inset>
            {tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                actions={[
                  {
                    label: 'Today',
                    onClick: () => {
                      const before = t.planned_for;
                      store.plan(t.id, today());
                      toast('Planned for today', () => store.plan(t.id, before));
                    },
                  },
                  deleteAction(store, toast, t),
                ]}
              />
            ))}
            <NewTaskRow id={'new-task-' + loop.id} onAdd={(title) => store.addTask(loop.id, title)} />
          </List>
        </>
      ) : (
        <Block>Name it first, then add tasks.</Block>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Inbox: everything from capture, newest first.
// ---------------------------------------------------------------------------
export function InboxPage() {
  const store = useStore();
  const stack = useStack();
  const toast = useToast();
  const sheets = useSheets();
  const items = store.inbox();
  return (
    <Page>
      <Navbar left={<NavbarBackLink onClick={stack.back} text="Loops" />} title="Inbox" />
      {items.length ? (
        <List strong inset>
          {items.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              check={false}
              actions={[{ label: 'Move to loop', secondary: true, onClick: () => sheets.moveToLoop(t.id) }, deleteAction(store, toast, t)]}
            />
          ))}
        </List>
      ) : (
        <Block>Nothing here. Tap + to capture a thought.</Block>
      )}
    </Page>
  );
}

