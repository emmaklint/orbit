// Orbit data layer. The screens only talk to this file, never to Supabase,
// so the backend (or AI sorting) can be swapped later without touching the UI.
//
// - Supabase is the source of truth, protected by Row Level Security.
// - A copy lives in this device's localStorage so screens open instantly.
// - Changes show immediately and are saved in the background. If a save
//   fails, the change is undone and onError is called.
// - Never logs loop or task content.

export const DISTANCES = ['now', 'soon', 'resting'];
export const COLORS = {
  coral: '#F2553D',
  orange: '#FFB067',
  blue: '#8BA4F0',
  lime: '#C8F03C',
  pink: '#FF8FB8',
};

const SEED = [
  { name: 'Building Meja', distance: 'now', color: 'coral', tasks: ['Reply to everyone who signed up', 'Pick testers'] },
  { name: 'Keeping the house going', distance: 'now', color: 'orange', tasks: ['Book the plumber', 'Measure the hallway wall'] },
  { name: 'Bathroom renovation', distance: 'soon', color: 'pink', tasks: [] },
  { name: 'That duck essay idea', distance: 'soon', color: 'blue', tasks: [] },
  { name: 'Getting back to running', distance: 'resting', color: 'lime', tasks: [] },
];

export function createStore(supabase, userId) {
  const cacheKey = 'orbit.cache.' + userId;
  let state = readCache() || { loops: [], tasks: [] };
  const listeners = new Set();
  let onError = () => {};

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

  const byCreated = (a, b) => a.created_at.localeCompare(b.created_at);
  const now = () => new Date().toISOString();

  async function seed() {
    const stamp = Date.now();
    const loops = [];
    const tasks = [];
    SEED.forEach((s, i) => {
      // Stagger timestamps so the seed keeps its order.
      const loop = { id: crypto.randomUUID(), name: s.name, distance: s.distance, color: s.color, created_at: new Date(stamp + i).toISOString() };
      loops.push(loop);
      s.tasks.forEach((title, j) => {
        tasks.push({ id: crypto.randomUUID(), loop_id: loop.id, title, done_at: null, created_at: new Date(stamp + i * 10 + j).toISOString() });
      });
    });
    const a = await supabase.from('loops').insert(loops);
    if (a.error) return onError(a.error, 'save');
    if (tasks.length) {
      const b = await supabase.from('tasks').insert(tasks);
      if (b.error) return onError(b.error, 'save');
    }
    state = { loops, tasks };
    commit();
  }

  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setErrorHandler(fn) {
      onError = fn;
    },

    // Fetch everything from the server and replace the local copy.
    async refresh() {
      const [loops, tasks] = await Promise.all([
        supabase.from('loops').select('id, name, distance, color, created_at').order('created_at'),
        supabase.from('tasks').select('id, loop_id, title, done_at, created_at').order('created_at'),
      ]);
      if (loops.error || tasks.error) return onError(loops.error || tasks.error, 'load');
      if (loops.data.length === 0) return seed();
      state = { loops: loops.data, tasks: tasks.data };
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
    // Open tasks first (oldest first), then done tasks (in the order they were done).
    tasks(loopId) {
      const list = state.tasks.filter((t) => t.loop_id === loopId);
      const open = list.filter((t) => !t.done_at).sort(byCreated);
      const done = list.filter((t) => t.done_at).sort((a, b) => a.done_at.localeCompare(b.done_at));
      return [...open, ...done];
    },
    // Captured items not yet given a loop, newest first (open and done).
    inbox() {
      return state.tasks
        .filter((t) => t.loop_id === null)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    inboxCount() {
      return state.tasks.filter((t) => t.loop_id === null && !t.done_at).length;
    },
    openCount(loopId) {
      return state.tasks.filter((t) => t.loop_id === loopId && !t.done_at).length;
    },
    // Where quick add on Today puts new tasks, for now.
    firstNowLoop() {
      return this.loops('now')[0] || null;
    },

    // ---- writes ----
    addTask(loopId, title) {
      const task = { id: crypto.randomUUID(), loop_id: loopId, title, done_at: null, created_at: now() };
      return mutate(
        () => state.tasks.push(task),
        () => (state.tasks = state.tasks.filter((t) => t.id !== task.id)),
        () => supabase.from('tasks').insert(task)
      );
    },

    capture(title) {
      return this.addTask(null, title);
    },

    moveTask(id, loopId) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task || task.loop_id === loopId) return;
      const before = task.loop_id;
      return mutate(
        () => (task.loop_id = loopId),
        () => (task.loop_id = before),
        () => supabase.from('tasks').update({ loop_id: loopId }).eq('id', id)
      );
    },

    toggleTask(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      const before = task.done_at;
      const after = before ? null : now();
      return mutate(
        () => (task.done_at = after),
        () => (task.done_at = before),
        () => supabase.from('tasks').update({ done_at: after }).eq('id', id)
      );
    },

    setDistance(loopId, distance) {
      const loop = state.loops.find((l) => l.id === loopId);
      if (!loop || !DISTANCES.includes(distance) || loop.distance === distance) return;
      const before = loop.distance;
      return mutate(
        () => (loop.distance = distance),
        () => (loop.distance = before),
        () => supabase.from('loops').update({ distance }).eq('id', loopId)
      );
    },
  };
}
