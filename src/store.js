// Orbit data layer. The screens only talk to this file, never to Supabase,
// so the backend (or AI sorting) can be swapped later without touching the UI.
//
// - Supabase is the source of truth, protected by Row Level Security.
// - A copy lives in this device's localStorage so screens open instantly.
// - Changes show immediately and are saved in the background. If a save
//   fails, the change is undone and onError is called.
// - Never logs loop, task or anchor content. Events are only a type name.

export const DISTANCES = ['now', 'soon', 'resting'];
export const COLORS = {
  coral: '#F2553D',
  orange: '#FFB067',
  blue: '#8BA4F0',
  lime: '#C8F03C',
  pink: '#FF8FB8',
};

// Dates are plain local days, "YYYY-MM-DD".
export function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export const today = () => dayKey(new Date());

const SEED = [
  { name: 'Building Meja', distance: 'now', color: 'coral', tasks: ['Reply to everyone who signed up', 'Pick testers'] },
  { name: 'Keeping the house going', distance: 'now', color: 'orange', tasks: ['Book the plumber', 'Measure the hallway wall'] },
  { name: 'Bathroom renovation', distance: 'soon', color: 'pink', tasks: ['Choose tiles'] },
  { name: 'That duck essay idea', distance: 'soon', color: 'blue', tasks: ['Write the first paragraph'] },
  { name: 'Getting back to running', distance: 'resting', color: 'lime', tasks: [] },
];

const TASK_FIELDS = 'id, loop_id, title, done_at, planned_for, deadline, created_at';

export function createStore(supabase, userId) {
  const cacheKey = 'orbit.cache.' + userId;
  let state = { loops: [], tasks: [], anchors: [], ...(readCache() || {}) };
  const listeners = new Set();
  let onError = () => {};
  let version = 0; // bumps on every change, for React's useSyncExternalStore

  function readCache() {
    try {
      return JSON.parse(localStorage.getItem(cacheKey));
    } catch {
      return null;
    }
  }

  function commit() {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(state));
    } catch {}
    version++;
    for (const fn of listeners) fn();
  }

  // Apply a change locally right away, then save it. Undo it if the save fails.
  async function mutate(apply, revert, request) {
    apply();
    commit();
    const { error } = await request();
    if (error) {
      revert();
      commit();
      onError(error, 'save');
    }
  }

  // Anonymous event: a type name only, never content. Failures are ignored.
  function log(type) {
    supabase.from('events').insert({ event_type: type }).then(() => {}, () => {});
  }

  // Change some fields on one task, remembering the old values for revert.
  function patchTask(id, fields) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const before = Object.fromEntries(Object.keys(fields).map((k) => [k, task[k] ?? null]));
    if (Object.keys(fields).every((k) => before[k] === fields[k])) return;
    return mutate(
      () => Object.assign(task, fields),
      () => Object.assign(task, before),
      () => supabase.from('tasks').update(fields).eq('id', id)
    );
  }

  const byCreated = (a, b) => a.created_at.localeCompare(b.created_at);
  const nowIso = () => new Date().toISOString();

  async function seed() {
    const stamp = Date.now();
    const loops = [];
    const tasks = [];
    SEED.forEach((s, i) => {
      // Stagger timestamps so the seed keeps its order.
      const loop = { id: crypto.randomUUID(), name: s.name, distance: s.distance, color: s.color, created_at: new Date(stamp + i).toISOString() };
      loops.push(loop);
      s.tasks.forEach((title, j) => {
        tasks.push({ id: crypto.randomUUID(), loop_id: loop.id, title, done_at: null, planned_for: null, deadline: null, created_at: new Date(stamp + i * 10 + j).toISOString() });
      });
    });
    const a = await supabase.from('loops').insert(loops);
    if (a.error) return onError(a.error, 'save');
    if (tasks.length) {
      const b = await supabase.from('tasks').insert(tasks);
      if (b.error) return onError(b.error, 'save');
    }
    state = { loops, tasks, anchors: [] };
    commit();
  }

  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    version: () => version,
    setErrorHandler(fn) {
      onError = fn;
    },
    log,

    // Fetch everything from the server and replace the local copy.
    async refresh() {
      const [loops, tasks, anchors] = await Promise.all([
        supabase.from('loops').select('id, name, distance, color, created_at').order('created_at'),
        supabase.from('tasks').select(TASK_FIELDS).order('created_at'),
        supabase.from('anchors').select('id, title, day, at, created_at').order('at'),
      ]);
      if (loops.error || tasks.error || anchors.error) return onError(loops.error || tasks.error || anchors.error, 'load');
      if (loops.data.length === 0) return seed();
      state = { loops: loops.data, tasks: tasks.data, anchors: anchors.data };
      commit();
    },

    clearCache() {
      localStorage.removeItem(cacheKey);
    },

    // ---- reads ----
    loops(distance) {
      const list = [...state.loops].sort(byCreated);
      return distance ? list.filter((l) => l.distance === distance) : list;
    },
    loop(id) {
      return state.loops.find((l) => l.id === id);
    },
    task(id) {
      return state.tasks.find((t) => t.id === id);
    },
    // Open tasks in a loop, oldest first.
    openTasks(loopId) {
      return state.tasks.filter((t) => t.loop_id === loopId && !t.done_at).sort(byCreated);
    },
    // Tasks picked for a day (open and done), in the order they were added.
    plannedFor(day) {
      return state.tasks.filter((t) => t.planned_for === day && t.loop_id !== null).sort(byCreated);
    },
    // Captured items not yet given a loop, newest first.
    inbox() {
      return state.tasks
        .filter((t) => t.loop_id === null && !t.done_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    openCount(loopId) {
      return state.tasks.filter((t) => t.loop_id === loopId && !t.done_at).length;
    },
    anchors(day) {
      return state.anchors.filter((a) => a.day === day).sort((a, b) => a.at.localeCompare(b.at));
    },

    // ---- writes ----
    // New loop. Gets the colour used least so far (colours aren't shown yet).
    addLoop(name, distance = 'now') {
      const used = (c) => state.loops.filter((l) => l.color === c).length;
      const color = Object.keys(COLORS).sort((a, b) => used(a) - used(b))[0];
      const loop = { id: crypto.randomUUID(), name, distance, color, created_at: nowIso() };
      mutate(
        () => state.loops.push(loop),
        () => (state.loops = state.loops.filter((l) => l.id !== loop.id)),
        () => supabase.from('loops').insert(loop)
      );
      log('loop_added');
      return loop.id;
    },

    renameLoop(id, name) {
      const loop = state.loops.find((l) => l.id === id);
      if (!loop || loop.name === name) return;
      const before = loop.name;
      return mutate(
        () => (loop.name = name),
        () => (loop.name = before),
        () => supabase.from('loops').update({ name }).eq('id', id)
      );
    },

    addTask(loopId, title) {
      const task = { id: crypto.randomUUID(), loop_id: loopId, title, done_at: null, planned_for: null, deadline: null, created_at: nowIso() };
      mutate(
        () => state.tasks.push(task),
        () => (state.tasks = state.tasks.filter((t) => t.id !== task.id)),
        () => supabase.from('tasks').insert(task)
      );
      log('task_added');
      return task.id;
    },

    renameTask(id, title) {
      return patchTask(id, { title });
    },

    setDeadline(id, deadline) {
      return patchTask(id, { deadline });
    },

    // Put a deleted task back exactly as it was (undo).
    restoreTask(task) {
      if (state.tasks.some((t) => t.id === task.id)) return;
      return mutate(
        () => state.tasks.push(task),
        () => (state.tasks = state.tasks.filter((t) => t.id !== task.id)),
        () => supabase.from('tasks').insert(task)
      );
    },

    // Capture: always into the inbox (no loop, no day). Returns the new id.
    capture(title) {
      const task = { id: crypto.randomUUID(), loop_id: null, title, done_at: null, planned_for: null, deadline: null, created_at: nowIso() };
      mutate(
        () => state.tasks.push(task),
        () => (state.tasks = state.tasks.filter((t) => t.id !== task.id)),
        () => supabase.from('tasks').insert(task)
      );
      log('captured');
      return task.id;
    },

    // Remove a task completely. Returns a copy, so it can be restored.
    removeTask(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      const copy = { ...task };
      mutate(
        () => (state.tasks = state.tasks.filter((t) => t.id !== id)),
        () => state.tasks.push(task),
        () => supabase.from('tasks').delete().eq('id', id)
      );
      log('task_deleted');
      return copy;
    },

    moveToLoop(id, loopId) {
      const r = patchTask(id, { loop_id: loopId });
      if (r) log('inbox_sorted');
      return r;
    },

    setDone(id, done) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task || !!task.done_at === done) return;
      if (done) log('task_done');
      return patchTask(id, { done_at: done ? nowIso() : null });
    },

    // Pick a task for a day, or take it off (day = null). Only the planned date
    // changes; the deadline never does.
    plan(id, day) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task || task.planned_for === day) return;
      log(day === null ? 'task_unpicked' : task.planned_for ? 'task_moved_day' : 'task_picked');
      return patchTask(id, { planned_for: day });
    },

    setDistance(loopId, distance) {
      const loop = state.loops.find((l) => l.id === loopId);
      if (!loop || !DISTANCES.includes(distance) || loop.distance === distance) return;
      const before = loop.distance;
      log('loop_distance_changed');
      return mutate(
        () => (loop.distance = distance),
        () => (loop.distance = before),
        () => supabase.from('loops').update({ distance }).eq('id', loopId)
      );
    },

    addAnchor(day, at, title) {
      const anchor = { id: crypto.randomUUID(), title, day, at, created_at: nowIso() };
      log('anchor_added');
      mutate(
        () => state.anchors.push(anchor),
        () => (state.anchors = state.anchors.filter((a) => a.id !== anchor.id)),
        () => supabase.from('anchors').insert(anchor)
      );
      return anchor.id;
    },

    removeAnchor(id) {
      const anchor = state.anchors.find((a) => a.id === id);
      if (!anchor) return;
      return mutate(
        () => (state.anchors = state.anchors.filter((a) => a.id !== id)),
        () => state.anchors.push(anchor),
        () => supabase.from('anchors').delete().eq('id', id)
      );
    },

    // Put a removed anchor back (undo).
    restoreAnchor(anchor) {
      return mutate(
        () => state.anchors.push(anchor),
        () => (state.anchors = state.anchors.filter((a) => a.id !== anchor.id)),
        () => supabase.from('anchors').insert(anchor)
      );
    },
    anchor(id) {
      return state.anchors.find((a) => a.id === id);
    },
  };
}
