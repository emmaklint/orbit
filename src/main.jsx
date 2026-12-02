// Orbit startup: load config, log in (email + 6-digit code), then the app.
// On localhost it skips login and uses test data kept in this browser;
// add ?login to the URL to use your real account.
// Deliberately no console logging of emails, codes, loop or task content.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { App as KonstaApp, Page, Navbar, List, ListInput, Block, Button, Tabbar, TabbarLink, Fab, Glass } from 'konsta/react';
import './styles.css';
import { createStore } from './store.js';
import { createDevClient } from './dev-db.js';
import { StoreContext, ToastProvider, ActionsProvider, useToast, Icon } from './ui.jsx';
import { SheetsProvider, useSheets } from './sheets.jsx';
import { Stack } from './stack.jsx';
import { stashLayers, restoreLayers } from './nav.js';
import { LoopsPage, LoopPage, InboxPage } from './loops.jsx';
import { TodayPage } from './today.jsx';
import { SettingsPage } from './settings.jsx';

const PENDING_EMAIL_KEY = 'meja.pendingEmail';
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const TEST_MODE = LOCAL && !new URLSearchParams(location.search).has('login');
// iOS look on iPhone (and everywhere else), Material on Android.
// ?theme=ios or ?theme=material forces one, for checking both.
const THEME = new URLSearchParams(location.search).get('theme') || (/android/i.test(navigator.userAgent) ? 'material' : 'ios');

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
function Login({ supabase, setupError, onSignedIn }) {
  const [email, setEmail] = useState(localStorage.getItem(PENDING_EMAIL_KEY) || '');
  const [step, setStep] = useState(localStorage.getItem(PENDING_EMAIL_KEY) ? 'code' : 'email');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(setupError ? 'Setup problem: ' + setupError : '');
  const [busy, setBusy] = useState(false);

  async function sendCode(e) {
    e.preventDefault();
    const address = email.trim();
    if (!address || !supabase) return;
    setBusy(true);
    setMsg('Sending…');
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) return setMsg(error.message);
    localStorage.setItem(PENDING_EMAIL_KEY, address);
    setStep('code');
    setMsg('');
  }

  async function verify(e) {
    e.preventDefault();
    const token = code.replace(/\D/g, '');
    if (!token) return;
    setBusy(true);
    setMsg('Checking…');
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    setBusy(false);
    if (error) return setMsg(error.message);
    localStorage.removeItem(PENDING_EMAIL_KEY);
    // One event, no content. A failed log never blocks login.
    supabase.from('events').insert({ event_type: 'signed_in' }).then(() => {}, () => {});
    onSignedIn(data.session);
  }

  return (
    <Page>
      <Navbar title="Orbit" />
      {step === 'email' ? (
        <form onSubmit={sendCode}>
          <List strong inset>
            <ListInput label="Email" type="email" autoComplete="email" inputMode="email" autoCapitalize="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </List>
          <Block>
            <Button type="submit" rounded large disabled={busy}>
              Send code
            </Button>
          </Block>
        </form>
      ) : (
        <form onSubmit={verify}>
          <List strong inset>
            <ListInput label={`Code sent to ${email}`} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={10} required value={code} onChange={(e) => setCode(e.target.value)} />
          </List>
          <Block className="flex flex-col gap-3">
            <Button type="submit" rounded large disabled={busy}>
              Log in
            </Button>
            <Button
              type="button"
              rounded
              outline
              onClick={() => {
                localStorage.removeItem(PENDING_EMAIL_KEY);
                setStep('email');
                setMsg('');
              }}
            >
              Use another email
            </Button>
          </Block>
        </form>
      )}
      <Block>
        <p role="status" aria-live="polite">
          {msg}
        </p>
      </Block>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// The app: Today and Loops tabs, and a round capture button.
// ---------------------------------------------------------------------------
function Main({ supabase, session }) {
  const sheets = useSheets();
  const [tab, setTab] = useState('today');
  const todayRef = useRef(null);
  const stashed = useRef({});

  function select(name) {
    if (name === tab) {
      // Tapping the current tab again resets it.
      if (name === 'today') todayRef.current?.reset();
      else document.querySelector('.stack:not([hidden]) .stack-page:last-of-type .k-page')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    stashed.current[tab] = stashLayers(tab);
    restoreLayers(stashed.current[name] || []);
    setTab(name);
  }

  // In test mode this wipes the test data (see dev-db.js).
  async function logOut() {
    if (!TEST_MODE) localStorage.removeItem('orbit.cache.' + session.user.id);
    await supabase.auth.signOut();
    location.reload();
  }

  return (
    <>
      <Stack owner="today" active={tab === 'today'} root={<TodayPage ref={todayRef} />} render={() => null} />
      <Stack
        owner="loops"
        active={tab === 'loops'}
        root={<LoopsPage />}
        render={(p) =>
          p.kind === 'loop' ? (
            <LoopPage id={p.id} />
          ) : p.kind === 'inbox' ? (
            <InboxPage />
          ) : p.kind === 'settings' ? (
            <SettingsPage supabase={supabase} email={session.user.email} testMode={TEST_MODE} onLogOut={logOut} />
          ) : null
        }
      />
      {THEME === 'ios' ? (
        // iOS 26: tabs in a floating glass pill, capture as its own circle beside it.
        <nav className="bottom-bar ios-bar" aria-label="Main">
          <Glass className="ios-tab-pill">
            {[['today', 'Today', Icon.today], ['loops', 'Loops', Icon.loops]].map(([name, label, icon]) => (
              <button
                key={name}
                type="button"
                className={'ios-tab' + (tab === name ? ' active' : '')}
                aria-current={tab === name ? 'page' : undefined}
                onClick={() => select(name)}
              >
                <span className="ios-tab-icon">{icon}</span>
                <span className="ios-tab-label">{label}</span>
              </button>
            ))}
          </Glass>
          <Glass component="button" type="button" className="ios-capture" aria-label="Capture" onClick={sheets.capture}>
            {Icon.plus}
          </Glass>
        </nav>
      ) : (
        // Android: Material navigation bar, capture as a FAB above it.
        <div className="bottom-bar">
          <Tabbar labels icons className="bottom-tabbar">
            <TabbarLink active={tab === 'today'} onClick={() => select('today')} icon={Icon.today} label="Today" aria-current={tab === 'today' ? 'page' : undefined} />
            <TabbarLink active={tab === 'loops'} onClick={() => select('loops')} icon={Icon.loops} label="Loops" aria-current={tab === 'loops' ? 'page' : undefined} />
          </Tabbar>
          <Fab className="capture-fab" icon={Icon.plus} aria-label="Capture" onClick={sheets.capture} />
        </div>
      )}
    </>
  );
}

function Root() {
  const [boot, setBoot] = useState(null); // { supabase, session, error }

  useEffect(() => {
    (async () => {
      if (TEST_MODE) {
        document.title = 'Orbit (test data)';
        const supabase = createDevClient();
        return setBoot({ supabase, session: { user: { id: 'local-test', email: 'Test data on this computer. Not your account.' } } });
      }
      try {
        const res = await fetch('/api/config');
        const cfg = await res.json();
        if (!res.ok) throw new Error(cfg.error || 'Could not load config');
        const supabase = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage, detectSessionInUrl: false },
        });
        const { data } = await supabase.auth.getSession();
        supabase.auth.onAuthStateChange((event) => {
          if (event === 'SIGNED_OUT') location.reload();
        });
        setBoot({ supabase, session: data.session });
      } catch (err) {
        setBoot({ error: err.message || String(err) });
      }
    })();
  }, []);

  const store = useMemo(() => (boot?.session ? createStore(boot.supabase, boot.session.user.id) : null), [boot]);

  useEffect(() => {
    if (!store) return;
    if (TEST_MODE) window.orbitStore = store; // for poking at test data from the console
    store.refresh();
    const onVisible = () => document.visibilityState === 'visible' && store.refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [store]);

  if (!boot) return null;
  if (!store) return <Login supabase={boot.supabase} setupError={boot.error} onSignedIn={(session) => setBoot({ ...boot, session })} />;

  return (
    <StoreContext.Provider value={store}>
      <ToastProvider>
        <ErrorToasts store={store} />
        <ActionsProvider>
          <SheetsProvider>
            <Main supabase={boot.supabase} session={boot.session} />
          </SheetsProvider>
        </ActionsProvider>
      </ToastProvider>
    </StoreContext.Provider>
  );
}

function ErrorToasts({ store }) {
  const toast = useToast();
  useEffect(() => {
    store.setErrorHandler((err, kind) => toast(kind === 'load' ? 'Couldn’t sync. Showing this device’s copy.' : 'Couldn’t save. Check your connection.'));
  }, [store, toast]);
  return null;
}

createRoot(document.getElementById('root')).render(
  <KonstaApp theme={THEME} safeAreas>
    <Root />
  </KonstaApp>
);
