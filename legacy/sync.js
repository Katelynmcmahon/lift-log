/* Lift Log cloud sync (Firebase Auth + Firestore).
   Local-first: the app's localStorage copy is always what you use; this file mirrors it to
   users/{uid}/{exercises|workouts|sessions}/{id} when signed in and pulls changes from other devices.
   Firebase config values are public identifiers, not secrets. Access is protected by sign-in + Firestore rules. */
(function () {
  'use strict';
  const firebaseConfig = {
    apiKey: "AIzaSyCjPNba4jCz0B9OMZjGCAq54rAWuTxTnvQ",
    authDomain: "gym-data-7bd1b.firebaseapp.com",
    projectId: "gym-data-7bd1b",
    storageBucket: "gym-data-7bd1b.firebasestorage.app",
    messagingSenderId: "970361889761",
    appId: "1:970361889761:web:720bf31db32e0f8eb2a8a0"
  };
  const COLLS = ['exercises', 'workouts', 'sessions'];
  const PUSHED_KEY = 'liftlog.pushed.v1';
  const F = window.FB;
  if (!F) { window.Sync = null; return; }          // bundle failed to load: app still works locally

  const app = F.initializeApp(firebaseConfig);
  const auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
  const fs = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

  let user = null, authReady = false, unsubs = [], ready = {}, lastError = '', pushTimer = null;
  const inflight = {};
  let pushed = loadPushed();

  /* ---- what the server is known to have (signature per record) ---- */
  function emptyMaps() { return { exercises: {}, workouts: {}, sessions: {} }; }
  function loadPushed() {
    try { const p = JSON.parse(lsGet(PUSHED_KEY)); if (p && p.m) return p; } catch (e) {}
    return { uid: null, m: emptyMaps() };
  }
  function savePushed() { lsSet(PUSHED_KEY, JSON.stringify(pushed)); }

  function stable(v) {            // key-order independent; ignores top-level updatedAt
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object')
      return '{' + Object.keys(v).filter(k => k !== 'updatedAt' && v[k] !== undefined).sort()
        .map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function diff() {
    const up = [], del = [];
    for (const c of COLLS) {
      const ids = new Set(db[c].map(r => r.id));
      for (const r of db[c]) if (pushed.m[c][r.id] !== stable(r)) up.push([c, r]);
      for (const id in pushed.m[c]) if (!ids.has(id)) del.push([c, id]);
    }
    return { up, del };
  }

  /* ---- push local changes up ---- */
  function changed() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 300); setStatus(); }
  function push() {
    if (!user) return;
    const uid = user.uid, { up, del } = diff();
    for (const [c, r] of up) {
      const sig = stable(r), k = c + '/' + r.id;
      if (inflight[k] === sig) continue;
      inflight[k] = sig;
      r.updatedAt = Date.now();
      persistLocal();
      F.setDoc(F.doc(fs, 'users', uid, c, r.id), JSON.parse(JSON.stringify(r)))
        .then(() => { pushed.m[c][r.id] = sig; delete inflight[k]; lastError = ''; savePushed(); setStatus(); })
        .catch(e => { delete inflight[k]; fail(e); });
    }
    for (const [c, id] of del) {
      const k = 'del:' + c + '/' + id;
      if (inflight[k]) continue;
      inflight[k] = 1;
      F.deleteDoc(F.doc(fs, 'users', uid, c, id))
        .then(() => { delete pushed.m[c][id]; delete inflight[k]; lastError = ''; savePushed(); setStatus(); })
        .catch(e => { delete inflight[k]; fail(e); });
    }
    setStatus();
  }

  /* ---- pull remote changes down ---- */
  function applySnap(c, snap) {
    let touched = false;
    snap.docChanges().forEach(ch => {
      if (ch.doc.metadata.hasPendingWrites) return;            // echo of our own local write
      const id = ch.doc.id, arr = db[c], i = arr.findIndex(r => r.id === id);
      if (ch.type === 'removed') {
        if (i >= 0) { arr.splice(i, 1); touched = true; }
        delete pushed.m[c][id]; return;
      }
      const remote = cleanRecord(c, ch.doc.data(), id);        // validate: ignore malformed remote docs
      if (!remote) return;
      if (i >= 0) {
        const local = arr[i], dirty = pushed.m[c][id] !== stable(local);
        if (dirty && (local.updatedAt == null || local.updatedAt >= (remote.updatedAt || 0))) return;   // local edit is newer
        arr[i] = remote;
      } else {
        if (pushed.m[c][id] !== undefined) return;              // deleted here, delete not yet confirmed
        arr.push(remote);
      }
      pushed.m[c][id] = stable(remote); touched = true;
    });
    ready[c] = true;
    if (touched) { persistLocal(); refresh(); }
    savePushed(); setStatus();
    if (COLLS.every(x => ready[x])) push();                      // upload anything local-only after the first pull
  }
  function refresh() {
    if (view === null) render();
    else if (view.name === 'exercise' && !(xv && xv.editing)) render();
  }

  function start() {
    stop();
    if (pushed.uid !== user.uid) { pushed = { uid: user.uid, m: emptyMaps() }; savePushed(); }
    ready = {};
    for (const c of COLLS)
      unsubs.push(F.onSnapshot(F.collection(fs, 'users', user.uid, c), s => applySnap(c, s), e => fail(e)));
  }
  function stop() { unsubs.forEach(u => u()); unsubs = []; ready = {}; }

  /* ---- status + errors ---- */
  function fail(e) {
    const code = (e && e.code) || '';
    lastError = code.includes('permission-denied') ? 'Cloud access denied – the Firestore security rules haven’t been set up yet.'
      : code.includes('unavailable') || code.includes('network') ? '' : 'Sync problem: ' + (e && e.message || code);
    setStatus();
  }
  function pending() { const d = diff(); return d.up.length + d.del.length; }
  function statusText() {
    if (!user) return '';
    if (lastError) return lastError;
    if (navigator.onLine === false) return pending() ? 'Offline – ' + pending() + ' change(s) will sync when you’re back online' : 'Offline';
    if (!COLLS.every(x => ready[x])) return 'Connecting…';
    const n = pending();
    return n ? 'Syncing ' + n + ' change(s)…' : '✓ All changes synced';
  }
  function setStatus() { const el = document.getElementById('sy-status'); if (el) el.textContent = statusText(); }

  const ERR = {
    'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.', 'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/email-already-in-use': 'An account with that email already exists – use Sign in.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/network-request-failed': 'No connection – try again when you’re online.',
    'auth/too-many-requests': 'Too many attempts – wait a bit and try again.',
    'auth/operation-not-allowed': 'Email/password sign-in isn’t enabled in Firebase.',
    'auth/unauthorized-domain': 'This site isn’t in Firebase’s authorized domains.'
  };
  function msg(t, bad) { const el = document.getElementById('sy-msg'); if (el) { el.textContent = t; el.style.color = bad ? 'var(--danger)' : 'var(--muted)'; } }
  function creds() {
    return [(document.getElementById('sy-email') || {}).value || '', (document.getElementById('sy-pass') || {}).value || ''];
  }
  async function run(fn, busy) {
    msg(busy || 'Working…');
    try { await fn(); msg(''); }
    catch (e) { msg(ERR[e.code] || ('Error: ' + (e.message || e.code)), true); }
  }

  actions.sy_signin = () => { const [e, p] = creds(); if (!e || !p) return msg('Enter your email and password.', true); run(() => F.signInWithEmailAndPassword(auth, e.trim(), p), 'Signing in…'); };
  actions.sy_signup = () => { const [e, p] = creds(); if (!e || !p) return msg('Enter an email and a password (6+ characters).', true); run(() => F.createUserWithEmailAndPassword(auth, e.trim(), p), 'Creating account…'); };
  actions.sy_reset = () => {
    const [e] = creds(); if (!e) return msg('Type your email above first.', true);
    run(async () => { await F.sendPasswordResetEmail(auth, e.trim()); msg('Password reset email sent – check your inbox.'); }, 'Sending…');
  };
  actions.sy_signout = async () => {
    if (!confirm('Sign out? Your data stays on this device but stops syncing.')) return;
    stop(); await F.signOut(auth);
  };
  actions.sy_syncnow = () => { lastError = ''; start(); setStatus(); };

  F.onAuthStateChanged(auth, u => {
    user = u; authReady = true; lastError = '';
    if (u) start(); else stop();
    render();
  });
  window.addEventListener('online', () => { if (user) { setStatus(); push(); } });
  window.addEventListener('offline', setStatus);

  /* ---- UI pieces used by the main app ---- */
  function card() {
    if (!authReady) return '<div class="card"><h2>Sync</h2><div class="muted">Checking sign-in…</div></div>';
    if (user) return `<div class="card"><h2>Sync</h2>
      <div class="muted">Signed in as <b>${esc(user.email)}</b></div>
      <div id="sy-status" style="margin:8px 0">${esc(statusText())}</div>
      <div class="row"><button class="btn sm" data-act="sy_syncnow">Sync now</button><button class="btn sm" data-act="sy_signout">Sign out</button></div></div>`;
    return `<div class="card"><h2>Sync across devices</h2>
      <p class="muted">Sign in to back up your data to the cloud and use it on your computer too. It still works offline.</p>
      <form onsubmit="return false">
      <label class="f">Email</label><input id="sy-email" type="email" autocomplete="username" inputmode="email" autocapitalize="off">
      <label class="f">Password</label><input id="sy-pass" type="password" autocomplete="current-password"></form>
      <div id="sy-msg" class="muted" style="margin:8px 0;min-height:1.2em"></div>
      <div class="row"><button class="btn primary grow" data-act="sy_signin">Sign in</button><button class="btn grow" data-act="sy_signup">Create account</button></div>
      <button class="btn sm" style="margin-top:10px" data-act="sy_reset">Forgot password?</button></div>`;
  }
  function banner() {
    if (!authReady || user) return '';
    return `<div class="banner">Not syncing yet – your data is only on this device.
      <div class="row"><button class="btn sm" data-act="tabto" data-t="backup">Set up sync</button></div></div>`;
  }
  window.Sync = { changed, card, banner, isSignedIn: () => !!user };
})();
