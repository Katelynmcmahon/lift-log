import { useRef, useState } from 'react';
import { useDb } from '../lib/store';
import { replaceAll as replaceAllData } from '../lib/actions';
import { lsGet, EXPORTED_KEY, clearDraft } from '../lib/storage';
import { cleanDb } from '../lib/sanitize';
import { exportData } from '../lib/backup';
import { toast } from '../lib/toast';
import { VERSION_LABEL } from '../lib/version';
import { sync, useSync } from '../sync';

function SyncCard() {
  const s = useSync();
  const [email, setEmail] = useState(''), [pass, setPass] = useState(''), [msg, setMsg] = useState<{ t: string; bad: boolean }>({ t: '', bad: false });
  if (!s.enabled) return (
    <div className="card"><h2>Sync</h2>
      <div className="muted">Cloud sync is turned off in this build, so nothing here is sent anywhere. Your data stays on this device.</div></div>
  );
  if (!s.authReady) return <div className="card"><h2>Sync</h2><div className="muted">Checking sign-in…</div></div>;
  const run = async (busy: string, fn: () => Promise<string | null>, ok?: string) => {
    setMsg({ t: busy, bad: false });
    const err = await fn();
    setMsg(err ? { t: err, bad: true } : { t: ok ?? '', bad: false });
  };
  if (s.signedIn) return (
    <div className="card"><h2>Sync</h2>
      <div className="muted">Signed in as <b>{s.email}</b></div>
      {s.uid && (
        <div className="muted" style={{ marginTop: 6 }}>
          Account ID (needed to connect Garmin): <code id="sy-uid" style={{ userSelect: 'all', wordBreak: 'break-all' }}>{s.uid}</code>{' '}
          <button className="btn sm" onClick={async () => {
            try { await navigator.clipboard.writeText(s.uid!); toast('Account ID copied'); }
            catch { toast('Couldn’t copy – press and hold the ID to select it'); }
          }}>Copy</button>
        </div>
      )}
      <div id="sy-status" style={{ margin: '8px 0' }}>{s.status}</div>
      <div className="row">
        <button className="btn sm" onClick={() => sync.syncNow()}>Sync now</button>
        <button className="btn sm" onClick={async () => { if (confirm('Sign out? Your data stays on this device but stops syncing.')) await sync.signOut(); }}>Sign out</button>
      </div>
    </div>
  );
  return (
    <div className="card"><h2>Sync across devices</h2>
      <p className="muted">Sign in to back up your data to the cloud and use it on your computer too. It still works offline.</p>
      <form onSubmit={e => e.preventDefault()}>
        <label className="f">Email</label>
        <input id="sy-email" type="email" autoComplete="username" inputMode="email" autoCapitalize="off" value={email} onChange={e => setEmail(e.target.value)} />
        <label className="f">Password</label>
        <input id="sy-pass" type="password" autoComplete="current-password" value={pass} onChange={e => setPass(e.target.value)} />
      </form>
      <div id="sy-msg" className="muted" style={{ margin: '8px 0', minHeight: '1.2em', color: msg.bad ? 'var(--danger)' : undefined }}>{msg.t}</div>
      <div className="row">
        <button className="btn primary grow" onClick={() => (!email || !pass) ? setMsg({ t: 'Enter your email and password.', bad: true }) : run('Signing in…', () => sync.signIn(email, pass))}>Sign in</button>
        <button className="btn grow" onClick={() => (!email || !pass) ? setMsg({ t: 'Enter an email and a password (6+ characters).', bad: true }) : run('Creating account…', () => sync.signUp(email, pass))}>Create account</button>
      </div>
      <button className="btn sm" style={{ marginTop: 10 }}
        onClick={() => !email ? setMsg({ t: 'Type your email above first.', bad: true }) : run('Sending…', () => sync.reset(email), 'Password reset email sent – check your inbox.')}>Forgot password?</button>
    </div>
  );
}

export function BackupTab() {
  const db = useDb(), s = useSync(), file = useRef<HTMLInputElement>(null);
  const [, force] = useState(0);
  const last = Number(lsGet(EXPORTED_KEY));
  const onFile = (f: File | undefined) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const res = cleanDb(JSON.parse(String(r.result)));
        if (!res) throw new Error('not a Lift Log file');
        const cloud = s.signedIn ? ' This will also replace your synced cloud data.' : '';
        const skipped = res.dropped ? ` ${res.dropped} unreadable record(s) in the file will be skipped.` : '';
        if (!confirm(`Replace ALL current data with this file (${res.db.sessions.length} workouts logged)?${skipped}${cloud}`)) return;
        replaceAllData(res.db); clearDraft(); toast('Data imported');
      } catch { alert('That file doesn’t look like a Lift Log export.'); }
    };
    r.readAsText(f);
    if (file.current) file.current.value = '';
  };
  return (<>
    <SyncCard />
    <div className="card"><h2>Backup file</h2>
      <p className="muted">Your data is stored on this device{s.signedIn ? ' and synced to your cloud account' : ' only'}. Export a file now and then (save it to Files / iCloud Drive) so you can restore it if you lose or reset the phone.</p>
      <p className="muted">{db.sessions.length} workouts logged · {db.exercises.length} exercises · {db.workouts.length} saved workouts<br />
        Last export: {last ? new Date(last).toLocaleString() : 'never'}</p>
      <button className="btn primary block" onClick={async () => { if (await exportData()) force(n => n + 1); }}>Export data</button>
    </div>
    <div className="card"><h2>Restore</h2>
      <p className="muted">Import a previously exported file. This replaces everything currently in the app{s.signedIn && <>, <b>including your synced cloud data</b></>}.</p>
      <input type="file" id="importfile" ref={file} accept=".json,application/json" style={{ display: 'none' }} onChange={e => onFile(e.target.files?.[0])} />
      <button className="btn block" onClick={() => file.current?.click()}>Import data…</button>
    </div>
    <div className="muted" style={{ textAlign: 'center', marginTop: 8 }}>Lift Log version {VERSION_LABEL}</div>
  </>);
}
