// Orbit app startup: login (email + 6-digit code), then Capture, Loops and Today.
// Deliberately no console logging of emails, codes, loop or task content.

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { createStore } from './store.js';
import { captureView, loopsView, todayView, tabBar } from './screens.js';
import { aiKeysSection } from './ai-keys.js';

const $ = (id) => document.getElementById(id);
const PENDING_EMAIL_KEY = 'meja.pendingEmail';

// ---------------------------------------------------------------------------
// Keyboard: iOS home-screen apps don't shrink the page for the keyboard, so we
// measure it and expose it as --kb, which lifts the add bar above it.
// ---------------------------------------------------------------------------
const vv = window.visualViewport;
function trackKeyboard() {
  if (!vv) return;
  const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  document.documentElement.style.setProperty('--kb', kb + 'px');
  document.documentElement.classList.toggle('kb-open', kb > 80);
}
vv?.addEventListener('resize', trackKeyboard);
vv?.addEventListener('scroll', trackKeyboard);
// iOS can pan the page while the keyboard is up; put it back afterwards.
document.addEventListener('focusout', () => setTimeout(() => window.scrollTo(0, 0), 50));

// ---------------------------------------------------------------------------
// Toast for save errors
// ---------------------------------------------------------------------------
let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => (el.hidden = true), 250);
  }, 3000);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
let supabase;

async function start() {
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    if (!res.ok) throw new Error(cfg.error || 'Could not load config');
    supabase = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        // Stay logged in: session in this app's storage, refreshed automatically.
        persistSession: true,
        autoRefreshToken: true,
        storage: window.localStorage,
        detectSessionInUrl: false,
      },
    });
  } catch (err) {
    showLogin('email');
    say('Setup problem: ' + (err.message || err), 'error');
    return;
  }

  const { data } = await supabase.auth.getSession();
  if (data.session) return startApp(data.session);

  const pending = localStorage.getItem(PENDING_EMAIL_KEY);
  showLogin(pending ? 'code' : 'email', pending);
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
function say(text, kind) {
  const msg = $('login-msg');
  msg.textContent = text || '';
  msg.className = 'login-msg ' + (kind || '');
}

function showLogin(step, email) {
  $('login').hidden = false;
  $('app').hidden = true;
  $('form-email').hidden = step !== 'email';
  $('form-code').hidden = step !== 'code';
  if (step === 'code') {
    $('code-email').textContent = email;
    $('code').value = '';
    say('');
  }
}

$('form-email').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim();
  if (!email) return;
  const btn = $('form-email').querySelector('button');
  btn.disabled = true;
  say('Sending…');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  btn.disabled = false;
  if (error) return say(error.message, 'error');
  localStorage.setItem(PENDING_EMAIL_KEY, email);
  showLogin('code', email);
  $('code').focus();
});

$('form-code').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = localStorage.getItem(PENDING_EMAIL_KEY);
  const token = $('code').value.replace(/\D/g, '');
  if (!email || !token) return;
  const btn = $('form-code').querySelector('button[type=submit]');
  btn.disabled = true;
  say('Checking…');
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  btn.disabled = false;
  if (error) return say(error.message, 'error');
  localStorage.removeItem(PENDING_EMAIL_KEY);
  say('');
  // One event, no content. A failed log never blocks login.
  supabase.from('events').insert({ event_type: 'signed_in' }).then(() => {}, () => {});
  startApp(data.session);
});

$('code-back').addEventListener('click', () => {
  localStorage.removeItem(PENDING_EMAIL_KEY);
  say('');
  showLogin('email');
});

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
function startApp(session) {
  $('login').hidden = true;
  $('app').hidden = false;

  const store = createStore(supabase, session.user.id);
  store.setErrorHandler((err, kind) => toast(kind === 'load' ? 'Couldn’t sync. Showing this device’s copy.' : 'Couldn’t save. Check your connection.'));

  const footer = $('loops-footer');
  footer.hidden = false;
  aiKeysSection(supabase, $('ai-keys'));
  $('who').textContent = session.user.email || '';
  $('log-out').addEventListener('click', async () => {
    store.clearCache();
    await supabase.auth.signOut();
    location.reload();
  });

  const views = {};
  const renderAll = () => {
    Object.values(views).forEach((v) => v.render());
    tabs.setBadge('capture', store.inboxCount());
  };
  views.capture = captureView({ store, rerender: renderAll });
  views.loops = loopsView({ store, rerender: renderAll, footer });
  views.today = todayView({ store, rerender: renderAll });

  let current = null;
  function show(name) {
    if (current === name) {
      // Tapping the current tab again scrolls it to the top, like iOS.
      views[name].el.querySelector('.scroller').scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document.activeElement?.blur?.();
    current = name;
    for (const v of Object.values(views)) {
      const on = v.name === name;
      v.el.classList.toggle('active', on);
      v.el.inert = !on;
    }
    tabs.select(name);
  }

  const tabs = tabBar({ onSelect: show });
  const viewsEl = $('views');
  Object.values(views).forEach((v) => viewsEl.append(v.el));
  $('app').append(tabs.el);

  store.subscribe(renderAll);
  renderAll();
  show('today');

  store.refresh();
  // Pick up changes from other devices when the app comes back to the front.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') store.refresh();
  });

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') location.reload();
  });
}

start();
