// Meja Orbit, slice 2: email code login + a plain list of loops.
// Talks to Supabase straight from the browser with the public anon key.
// Every read/write is limited to the signed-in user by Row Level Security.
// Deliberately no console logging of emails, codes or loop names.

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';

const $ = (id) => document.getElementById(id);
const views = { loading: $('view-loading'), email: $('view-email'), code: $('view-code'), loops: $('view-loops') };
const msg = $('auth-msg');

// Remembers which email we sent a code to, so if iOS reloads the home-screen
// app while you're in Mail copying the code, you land back on the code step.
const PENDING_EMAIL_KEY = 'meja.pendingEmail';

function show(name) {
  for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
}

function say(text, kind) {
  msg.textContent = text || '';
  msg.className = kind || '';
}

function errorText(err) {
  return (err && err.message) || 'Something went wrong';
}

let supabase;

async function start() {
  show('loading');
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    if (!res.ok) throw new Error(cfg.error || 'Could not load config');

    supabase = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        // Keeps you signed in: the session lives in this app's local storage and
        // the access token is refreshed automatically before it expires.
        persistSession: true,
        autoRefreshToken: true,
        storage: window.localStorage,
        detectSessionInUrl: false,
      },
    });
  } catch (err) {
    show('email');
    say('Setup problem: ' + errorText(err), 'error');
    return;
  }

  supabase.auth.onAuthStateChange((event, session) => {
    // Defer so we never call Supabase from inside its own callback.
    setTimeout(() => {
      if (session) showLoops(session);
      else if (event === 'SIGNED_OUT') showEmailStep();
    }, 0);
  });

  const { data } = await supabase.auth.getSession();
  if (data.session) return showLoops(data.session);

  const pending = localStorage.getItem(PENDING_EMAIL_KEY);
  if (pending) showCodeStep(pending);
  else showEmailStep();
}

// ---- Step 1: email -------------------------------------------------------

function showEmailStep() {
  show('email');
}

views.email.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim();
  if (!email) return;
  const btn = e.submitter || views.email.querySelector('button');
  btn.disabled = true;
  say('Sending code…');
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  btn.disabled = false;
  if (error) return say(errorText(error), 'error');
  localStorage.setItem(PENDING_EMAIL_KEY, email);
  showCodeStep(email);
});

// ---- Step 2: code --------------------------------------------------------

function showCodeStep(email) {
  $('code-email').textContent = email;
  $('code').value = '';
  show('code');
  say('Check your email for the code.');
  $('code').focus();
}

views.code.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = localStorage.getItem(PENDING_EMAIL_KEY);
  const token = $('code').value.replace(/\D/g, '');
  if (!email || !token) return;
  const btn = e.submitter || views.code.querySelector('button');
  btn.disabled = true;
  say('Checking…');
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  btn.disabled = false;
  if (error) return say(errorText(error), 'error');

  localStorage.removeItem(PENDING_EMAIL_KEY);
  say('');
  // One event, no content. Fire and forget: a failed log must never block login.
  supabase.from('events').insert({ event_type: 'signed_in' }).then(() => {}, () => {});
  showLoops(data.session);
});

$('code-back').addEventListener('click', () => {
  localStorage.removeItem(PENDING_EMAIL_KEY);
  say('');
  showEmailStep();
});

// ---- Signed in: loops ----------------------------------------------------

let loopsShownFor = null;

async function showLoops(session) {
  say('');
  show('loops');
  $('who').textContent = session.user.email || '';
  if (loopsShownFor === session.user.id) return;
  loopsShownFor = session.user.id;
  await loadLoops();
}

async function loadLoops() {
  const list = $('loops');
  const { data, error } = await supabase
    .from('loops')
    .select('id, name, distance, created_at')
    .order('created_at', { ascending: false });
  if (error) {
    list.innerHTML = '';
    $('loops-msg').textContent = 'Could not load loops: ' + errorText(error);
    return;
  }
  $('loops-msg').textContent = data.length ? '' : 'No loops yet.';
  list.replaceChildren(
    ...data.map((loop) => {
      const li = document.createElement('li');
      li.textContent = loop.name + ' · ' + loop.distance; // textContent, never innerHTML
      return li;
    })
  );
}

$('loop-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('loop-name').value.trim();
  const distance = $('loop-distance').value;
  if (!name) return;
  const btn = e.submitter || $('loop-form').querySelector('button');
  btn.disabled = true;
  const { error } = await supabase.from('loops').insert({ name, distance });
  btn.disabled = false;
  if (error) {
    $('loops-msg').textContent = 'Could not save: ' + errorText(error);
    return;
  }
  $('loop-name').value = '';
  await loadLoops();
});

$('refresh').addEventListener('click', loadLoops);

$('sign-out').addEventListener('click', async () => {
  loopsShownFor = null;
  await supabase.auth.signOut();
  showEmailStep();
});

start();
