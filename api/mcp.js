// POST /api/mcp: Orbit as an MCP server, so AI apps (Claude, ChatGPT, ...) can
// add sparks, tasks and loops for you.
//
// Auth: the AI app sends an Orbit AI key as "Authorization: Bearer orbit_...".
// Keys are created in the app (Loops -> AI assistants). This server holds no
// secret: it calls the mcp_* database functions with the public anon key and
// passes the AI key along. The database checks the key and only touches that
// user's data (see supabase/migrations/..._mcp_keys_and_tools.sql).
//
// Stateless: every request gets a fresh server, nothing is kept in memory.
// Never logs keys, loop names or task titles.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { looksSecret } from './config.js';

const INSTRUCTIONS = `Orbit is a calm planner built around loops.

- A loop is an ongoing thing in someone's life or work ("Bathroom renovation", "Getting back to running"). Each loop has a distance: "now" (active), "soon" (coming up) or "resting" (parked on purpose, not failed).
- Tasks are concrete next steps inside a loop.
- A spark is a quick captured thought that isn't in a loop yet. It waits in Capture until it's sorted.

How to help:
- When something comes up and it's unclear where it belongs, add it as a spark. Sorting can happen later.
- Use list_loops before adding tasks or moving things, so you use real loop ids.
- Don't create new loops or move loops between now/soon/resting unless the person asked for it or agreed.
- Keep task titles short and in the person's own words.`;

const DISTANCE = z.enum(['now', 'soon', 'resting']);
const COLOR = z.enum(['coral', 'orange', 'blue', 'lime', 'pink']);
const TITLE = z.string().trim().min(1).max(500);
const ID = z.string().uuid();

export default async function handler(req, res) {
  // Stateless server: no GET stream, no sessions to delete.
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST' });
  }

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey || looksSecret(anonKey)) {
    return res.status(500).json({ error: 'Orbit server is not set up correctly' });
  }

  const token = (req.headers.authorization || '').match(/^Bearer\s+(orbit_[0-9a-f]{64})\s*$/)?.[1];
  if (!token) {
    return res.status(401).json({ error: 'Send an Orbit AI key as "Authorization: Bearer orbit_...". Create one in Orbit under Loops → AI assistants.' });
  }

  // Call one mcp_* database function. Throws with the database's own message.
  async function rpc(fn, args) {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, ...args }),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(data?.message || `Orbit couldn't do that (${r.status})`);
    return data;
  }

  const server = new McpServer({ name: 'orbit', version: '0.1.0' }, { instructions: INSTRUCTIONS });

  function tool(name, config, fn, toArgs) {
    server.registerTool(name, config, async (input) => {
      try {
        const data = await rpc(fn, toArgs(input || {}));
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: err.message }] };
      }
    });
  }

  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  tool('list_loops', {
    title: 'List loops',
    description: 'List loops with their open tasks, ordered now → soon → resting. Optionally only one distance.',
    inputSchema: { distance: DISTANCE.optional().describe('Only loops at this distance') },
    annotations: read,
  }, 'mcp_list_loops', ({ distance }) => ({ p_distance: distance ?? null }));

  tool('list_sparks', {
    title: 'List sparks',
    description: 'List open sparks: captured thoughts not sorted into a loop yet, newest first.',
    inputSchema: {},
    annotations: read,
  }, 'mcp_list_sparks', () => ({}));

  tool('add_spark', {
    title: 'Add spark',
    description: 'Capture a quick thought or to-do without choosing a loop. Use this when unsure where something belongs.',
    inputSchema: { title: TITLE.describe('The thought, short, in the person\'s words') },
    annotations: write,
  }, 'mcp_add_spark', ({ title }) => ({ p_title: title }));

  tool('add_task', {
    title: 'Add task to a loop',
    description: 'Add a concrete next step to a loop. Get loop ids from list_loops.',
    inputSchema: { loop_id: ID, title: TITLE },
    annotations: write,
  }, 'mcp_add_task', ({ loop_id, title }) => ({ p_loop_id: loop_id, p_title: title }));

  tool('add_loop', {
    title: 'Add loop',
    description: 'Create a new loop. Only when the person asked for it. Distance defaults to "soon"; colour is picked automatically if left out.',
    inputSchema: { name: TITLE, distance: DISTANCE.optional(), color: COLOR.optional() },
    annotations: write,
  }, 'mcp_add_loop', ({ name, distance, color }) => ({ p_name: name, p_distance: distance ?? 'soon', p_color: color ?? null }));

  tool('complete_task', {
    title: 'Complete task',
    description: 'Mark a task or spark as done. Pass done: false to reopen it.',
    inputSchema: { task_id: ID, done: z.boolean().optional() },
    annotations: { ...write, idempotentHint: true },
  }, 'mcp_set_task_done', ({ task_id, done }) => ({ p_task_id: task_id, p_done: done ?? true }));

  tool('move_task', {
    title: 'Move task',
    description: 'Move a task or spark into a loop (this is how sparks get sorted). Pass loop_id: null to send it back to sparks.',
    inputSchema: { task_id: ID, loop_id: ID.nullable() },
    annotations: { ...write, idempotentHint: true },
  }, 'mcp_move_task', ({ task_id, loop_id }) => ({ p_task_id: task_id, p_loop_id: loop_id }));

  tool('set_loop_distance', {
    title: 'Set loop distance',
    description: 'Move a loop to now, soon or resting. Only when the person asked for it or agreed.',
    inputSchema: { loop_id: ID, distance: DISTANCE },
    annotations: { ...write, idempotentHint: true },
  }, 'mcp_set_loop_distance', ({ loop_id, distance }) => ({ p_loop_id: loop_id, p_distance: distance }));

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
