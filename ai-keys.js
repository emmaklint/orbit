// "AI assistants" section on the Loops screen: create, copy and remove the AI
// keys that let Claude, ChatGPT and other AI apps use Orbit through /api/mcp.
// A new key is shown once, right after it's made. Never logs keys.

export function aiKeysSection(supabase, el) {
  const mcpUrl = location.origin + '/api/mcp';
  let fresh = null; // the key just created, shown until the user leaves the screen

  el.innerHTML = `
    <h3>AI assistants</h3>
    <p class="ai-hint">Let Claude, ChatGPT or another AI app add sparks, tasks and loops for you. Each app gets its own key, and you can remove it any time.</p>
    <div class="ai-fresh" hidden></div>
    <ul class="ai-list"></ul>
    <button type="button" class="btn small ai-create">Create AI key</button>
    <p class="ai-msg" role="status" aria-live="polite"></p>
  `;
  const list = el.querySelector('.ai-list');
  const freshEl = el.querySelector('.ai-fresh');
  const createBtn = el.querySelector('.ai-create');
  const msg = el.querySelector('.ai-msg');
  const say = (text, kind) => {
    msg.textContent = text || '';
    msg.className = 'ai-msg ' + (kind || '');
  };

  async function load() {
    const { data, error } = await supabase
      .from('mcp_tokens')
      .select('id, name, created_at, last_used_at')
      .order('created_at');
    if (error) return say('Couldn’t load your AI keys.', 'error');
    list.replaceChildren(...data.map(row));
  }

  function row(k) {
    const li = document.createElement('li');
    li.className = 'ai-key';
    const text = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'ai-key-name';
    name.textContent = k.name;
    const meta = document.createElement('div');
    meta.className = 'ai-key-meta';
    meta.textContent = k.last_used_at ? 'Last used ' + day(k.last_used_at) : 'Not used yet';
    text.append(name, meta);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn secondary small danger';
    remove.textContent = 'Remove';
    remove.addEventListener('click', async () => {
      if (!confirm(`Remove “${k.name}”? Any AI app using it will stop working.`)) return;
      remove.disabled = true;
      const { error } = await supabase.from('mcp_tokens').delete().eq('id', k.id);
      if (error) {
        remove.disabled = false;
        return say('Couldn’t remove that key.', 'error');
      }
      say('');
      load();
    });
    li.append(text, remove);
    return li;
  }

  createBtn.addEventListener('click', async () => {
    const name = prompt('Name this key, so you know which app uses it:', 'Claude');
    if (name === null) return;
    createBtn.disabled = true;
    say('Creating…');
    const { data, error } = await supabase.rpc('create_mcp_token', { p_name: name.trim() || 'AI key' });
    createBtn.disabled = false;
    if (error) return say(error.message || 'Couldn’t create a key.', 'error');
    say('');
    fresh = data;
    showFresh();
    load();
  });

  function showFresh() {
    freshEl.hidden = !fresh;
    if (!fresh) return;
    const command = `claude mcp add --transport http orbit ${mcpUrl} --header "Authorization: Bearer ${fresh}"`;
    freshEl.innerHTML = `
      <p class="ai-fresh-title">Copy your key now. You won’t see it again.</p>
      <label>Server URL</label>
      <div class="ai-copy"><input readonly></div>
      <label>Key</label>
      <div class="ai-copy"><input readonly></div>
      <label>Claude Code</label>
      <div class="ai-copy"><input readonly></div>
      <button type="button" class="btn secondary small ai-done">Done</button>
    `;
    const values = [mcpUrl, fresh, command];
    freshEl.querySelectorAll('.ai-copy').forEach((box, i) => {
      const input = box.querySelector('input');
      input.value = values[i];
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn secondary small';
      copy.textContent = 'Copy';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(values[i]);
          copy.textContent = 'Copied';
        } catch {
          input.select();
        }
        setTimeout(() => (copy.textContent = 'Copy'), 1500);
      });
      box.append(copy);
    });
    freshEl.querySelector('.ai-done').addEventListener('click', () => {
      fresh = null;
      showFresh();
    });
  }

  load();
}

function day(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
