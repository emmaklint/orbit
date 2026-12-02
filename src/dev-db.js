// Local test mode: a stand-in for the Supabase client that keeps everything in
// this browser's localStorage. Used only on localhost (see app.js), so you can
// work on the UI without logging in. Never touches the real database.
//
// Supports just what store.js and ai-keys.js use:
//   from(t).select().order(), .insert(rows), .update(fields).eq(k, v), .delete().eq(k, v)

const KEY = 'orbit.devdb';
const TABLES = ['loops', 'tasks', 'anchors', 'events', 'mcp_tokens'];

function load() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const t of TABLES) db[t] ||= [];
    return db;
  } catch {
    return Object.fromEntries(TABLES.map((t) => [t, []]));
  }
}

export function createDevClient() {
  const db = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));

  function from(table) {
    let op = 'select';
    let payload;
    let filter;
    const query = {
      select: () => query,
      order: () => query,
      insert(rows) {
        op = 'insert';
        payload = [].concat(rows);
        return query;
      },
      update(fields) {
        op = 'update';
        payload = fields;
        return query;
      },
      delete() {
        op = 'delete';
        return query;
      },
      eq(k, v) {
        filter = [k, v];
        return query;
      },
      then(resolve, reject) {
        const rows = db[table] || (db[table] = []);
        const match = (r) => filter && r[filter[0]] === filter[1];
        if (op === 'insert') rows.push(...payload.map((r) => ({ ...r })));
        if (op === 'update') rows.filter(match).forEach((r) => Object.assign(r, payload));
        if (op === 'delete') db[table] = rows.filter((r) => !match(r));
        if (op !== 'select') save();
        const data = op === 'select' ? structuredClone(db[table]) : null;
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return query;
  }

  return {
    from,
    rpc: async () => ({ data: null, error: { message: 'Not available in local test mode' } }),
    auth: {
      // "Log out" in test mode wipes the test data and starts fresh.
      async signOut() {
        localStorage.removeItem(KEY);
        return { error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
  };
}
