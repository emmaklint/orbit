// Settings page (from the icon on Loops): notifications, AI keys, account.

import { useEffect, useState } from 'react';
import { Page, Navbar, NavbarBackLink, List, ListItem, Block, BlockTitle, Button } from 'konsta/react';
import { useStack } from './stack.jsx';

// ---------------------------------------------------------------------------
// Notifications (web push test)
// ---------------------------------------------------------------------------
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function Notifications() {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  let hint = '';
  if (isIOS && !isStandalone) hint = 'On iPhone, notifications only work from the home screen app. Tap Share, then Add to Home Screen, then open Orbit from your home screen.';
  else if (!pushSupported) hint = 'This browser can’t show notifications.';
  else if (Notification.permission === 'denied') hint = 'Notifications are blocked. Turn them on in your phone’s settings for Orbit.';

  async function enable() {
    setBusy(true);
    try {
      // First thing in the tap: ask for permission (iOS needs it tied to the tap).
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setStatus('Notifications are off. Turn them on in your phone’s settings, then try again.');
      setStatus('Sending a test notification…');
      const keyRes = await fetch('/api/test-push');
      if (!keyRes.ok) throw new Error('Could not load the push key');
      const { publicKey } = await keyRes.json();
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
      const res = await fetch('/api/test-push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Server error ' + res.status);
      setStatus('Sent. It should arrive in a few seconds.');
    } catch (err) {
      setStatus('Something went wrong: ' + (err?.message || err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <BlockTitle>Notifications</BlockTitle>
      <Block strong inset>
        {hint && <p className="mb-3">{hint}</p>}
        <Button rounded onClick={enable} disabled={busy || !pushSupported || (isIOS && !isStandalone)}>
          Turn on notifications
        </Button>
        <p role="status" aria-live="polite" className="mt-3 empty:hidden">
          {status}
        </p>
      </Block>
    </>
  );
}

// ---------------------------------------------------------------------------
// AI keys: let Claude, ChatGPT and other AI apps use Orbit through /api/mcp.
// A new key is shown once. Only its hash is stored.
// ---------------------------------------------------------------------------
function AiKeys({ supabase, testMode }) {
  const mcpUrl = location.origin + '/api/mcp';
  const [keys, setKeys] = useState([]);
  const [fresh, setFresh] = useState(null);
  const [msg, setMsg] = useState('');

  async function load() {
    const { data, error } = await supabase.from('mcp_tokens').select('id, name, created_at, last_used_at').order('created_at');
    if (error) return setMsg('Couldn’t load your AI keys.');
    setKeys(data || []);
  }
  useEffect(() => {
    load();
  }, []);

  async function create() {
    const name = prompt('Name this key, so you know which app uses it:', 'Claude');
    if (name === null) return;
    setMsg('Creating…');
    const { data, error } = await supabase.rpc('create_mcp_token', { p_name: name.trim() || 'AI key' });
    if (error) return setMsg(error.message || 'Couldn’t create a key.');
    setMsg('');
    setFresh(data);
    load();
  }

  // Removing a key can't be undone (only its hash is stored), so this one asks.
  async function remove(k) {
    if (!confirm(`Remove “${k.name}”? Any AI app using it will stop working.`)) return;
    const { error } = await supabase.from('mcp_tokens').delete().eq('id', k.id);
    if (error) return setMsg('Couldn’t remove that key.');
    setMsg('');
    load();
  }

  const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const command = fresh && `claude mcp add --transport http orbit ${mcpUrl} --header "Authorization: Bearer ${fresh}"`;

  return (
    <>
      <BlockTitle>AI assistants</BlockTitle>
      <Block>Let Claude, ChatGPT or another AI app add tasks and loops for you. Each app gets its own key, and you can remove it any time.</Block>
      {fresh && (
        <List strong inset>
          <ListItem title="Copy your key now. You won’t see it again." />
          {[
            ['Server URL', mcpUrl],
            ['Key', fresh],
            ['Claude Code', command],
          ].map(([label, value]) => (
            <ListItem
              key={label}
              header={label}
              title={<span className="font-mono text-sm break-all select-text">{value}</span>}
              after={
                <Button small inline outline rounded onClick={() => navigator.clipboard.writeText(value)}>
                  Copy
                </Button>
              }
            />
          ))}
          <ListItem link chevron={false} title="Done" onClick={() => setFresh(null)} />
        </List>
      )}
      {keys.length > 0 && (
        <List strong inset>
          {keys.map((k) => (
            <ListItem
              key={k.id}
              title={k.name}
              footer={k.last_used_at ? 'Last used ' + day(k.last_used_at) : 'Not used yet'}
              after={
                <Button small inline outline rounded className="text-red-600" onClick={() => remove(k)}>
                  Remove
                </Button>
              }
            />
          ))}
        </List>
      )}
      <Block>
        <Button rounded outline onClick={create} disabled={testMode}>
          Create AI key
        </Button>
        {testMode && <p className="mt-2">Not available with test data.</p>}
        <p role="status" aria-live="polite" className="mt-2 empty:hidden">
          {msg}
        </p>
      </Block>
    </>
  );
}

export function SettingsPage({ supabase, email, testMode, onLogOut }) {
  const stack = useStack();
  return (
    <Page>
      <Navbar left={<NavbarBackLink onClick={stack.back} text="Loops" />} title="Settings" />
      <Notifications />
      <AiKeys supabase={supabase} testMode={testMode} />
      <BlockTitle>Account</BlockTitle>
      <Block strong inset>
        <p className="mb-3">{email}</p>
        <Button rounded outline onClick={onLogOut}>
          {testMode ? 'Reset test data' : 'Log out'}
        </Button>
      </Block>
      <div className="h-32" />
    </Page>
  );
}
