import { createSync, type Backend, type RemoteChange, type SyncIO, type SyncUser } from './sync';
import type { Coll, Db, Exercise } from '../lib/types';

/* A fake Firestore shared by several simulated devices. */
class Server {
  docs = new Map<string, Map<string, unknown>>();
  listeners = new Set<{ key: string; cb: (c: RemoteChange[]) => void; owner: FakeBackend }>();
  col(key: string) { if (!this.docs.has(key)) this.docs.set(key, new Map()); return this.docs.get(key)!; }
  put(coll: Coll, id: string, data: object) { this.col(`u1/${coll}`).set(id, JSON.parse(JSON.stringify(data))); }
  ids(coll: Coll) { return [...this.col(`u1/${coll}`).keys()].sort(); }
  get(coll: Coll, id: string) { return this.col(`u1/${coll}`).get(id) as Record<string, unknown> | undefined; }
}
class FakeBackend implements Backend {
  offline = false; authCb: (u: SyncUser | null) => void = () => {};
  constructor(private s: Server) {}
  onAuth(cb: (u: SyncUser | null) => void) { this.authCb = cb; cb(null); }
  async signIn(email: string) { this.authCb({ uid: 'u1', email }); }
  async signUp(email: string) { this.authCb({ uid: 'u1', email }); }
  async signOut() { this.authCb(null); }
  async resetPassword() {}
  garminActListens: string[] = [];
  listenGarminActivities(uid: string, cb: (c: Array<{ id: string; data?: unknown }>) => void) { this.garminActListens.push(uid); cb([]); return () => {}; }
  garminListens: string[] = [];
  listenGarmin(uid: string, cb: (c: Array<{ id: string; data?: unknown }>) => void) { this.garminListens.push(uid); cb([]); return () => {}; }
  listen(uid: string, coll: Coll, cb: (c: RemoteChange[]) => void) {
    const l = { key: `${uid}/${coll}`, cb, owner: this };
    this.s.listeners.add(l);
    queueMicrotask(() => cb([...this.s.col(l.key)].map(([id, data]) => ({ type: 'added' as const, id, data, pendingWrites: false }))));
    return () => { this.s.listeners.delete(l); };
  }
  private fan(key: string, ch: Omit<RemoteChange, 'pendingWrites'>) {
    for (const l of this.s.listeners) if (l.key === key) l.cb([{ ...ch, pendingWrites: l.owner === this }]);
  }
  async write(uid: string, coll: Coll, id: string, data: object) {
    if (this.offline) throw { code: 'unavailable' };
    const key = `${uid}/${coll}`, existed = this.s.col(key).has(id), copy = JSON.parse(JSON.stringify(data));
    this.s.col(key).set(id, copy);
    this.fan(key, { type: existed ? 'modified' : 'added', id, data: copy });
  }
  async remove(uid: string, coll: Coll, id: string) {
    if (this.offline) throw { code: 'unavailable' };
    const key = `${uid}/${coll}`;
    this.s.col(key).delete(id);
    this.fan(key, { type: 'removed', id });
  }
}

const ex = (id: string, name: string): Exercise => ({ id, name, unit: 'kg', label: '' });
const dbWith = (...exercises: Exercise[]): Db => ({ v: 1, exercises, workouts: [], sessions: [] });
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0)); };

function device(server: Server, initial: Db) {
  let db = initial;
  const store: Record<string, string> = {};
  const io: SyncIO = { getDb: () => db, applyRemote: n => { db = n; }, persist: () => {}, load: k => store[k] ?? null, save: (k, v) => { store[k] = v; }, pushedKey: 'pushed' };
  const backend = new FakeBackend(server);
  const engine = createSync(backend, io);
  return {
    engine, backend, db: () => db,
    edit(next: Db) { db = next; engine.changed(); },
    async signIn() { await engine.signIn('me@example.com', 'pw'); await settle(); engine.flush(); await settle(); }
  };
}

describe('sync engine with a fake Firestore', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('first sign-in uploads local-only records', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench')));
    await a.signIn();
    expect(server.ids('exercises')).toEqual(['e1']);
    expect(a.engine.getSnapshot().status).toBe('✓ All changes synced');
  });

  it('a second device receives the first device’s data', async () => {
    const server = new Server();
    await device(server, dbWith(ex('e1', 'Bench'))).signIn();
    const b = device(server, dbWith());
    await b.signIn();
    expect(b.db().exercises.map(e => e.name)).toEqual(['Bench']);
  });

  it('first sign-in on a device with its own data merges both sets', async () => {
    const server = new Server();
    await device(server, dbWith(ex('e1', 'Bench'))).signIn();
    const b = device(server, dbWith(ex('e2', 'Row')));
    await b.signIn();
    expect(b.db().exercises.map(e => e.id).sort()).toEqual(['e1', 'e2']);
    expect(server.ids('exercises')).toEqual(['e1', 'e2']);
  });

  it('an edit and a delete on one device reach the other', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench'), ex('e2', 'Row')));
    await a.signIn();
    const b = device(server, dbWith());
    await b.signIn();
    a.edit(dbWith({ ...ex('e1', 'Bench press') }));          // renamed e1, deleted e2
    a.engine.flush(); await settle();
    expect(b.db().exercises.map(e => e.name)).toEqual(['Bench press']);
    expect(server.ids('exercises')).toEqual(['e1']);
  });

  it('malformed remote documents are ignored, good ones still arrive', async () => {
    const server = new Server();
    server.put('sessions', 'zz', { date: 5, entries: null });
    server.put('sessions', 'bad id!', { date: '2026-01-01', entries: [] });
    server.put('exercises', 'e1', ex('e1', 'Bench'));
    const b = device(server, dbWith());
    await b.signIn();
    expect(b.db().sessions).toEqual([]);
    expect(b.db().exercises.map(e => e.id)).toEqual(['e1']);
  });

  it('a remote session with no entries array is repaired, not crashed on', async () => {
    const server = new Server();
    server.put('sessions', 's1', { id: 's1', name: 'x', date: '2026-11-01' });
    const b = device(server, dbWith());
    await b.signIn();
    expect(b.db().sessions[0].entries).toEqual([]);
  });

  it('offline edits stay pending, then upload when back online', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench')));
    await a.signIn();
    a.backend.offline = true;
    a.edit(dbWith(ex('e1', 'Bench'), ex('e2', 'Row')));
    a.engine.flush(); await settle();
    expect(server.ids('exercises')).toEqual(['e1']);
    expect(a.engine.getSnapshot().status).toMatch(/Syncing 1 change/);
    a.backend.offline = false;
    a.engine.flush(); await settle();
    expect(server.ids('exercises')).toEqual(['e1', 'e2']);
    expect(a.engine.getSnapshot().status).toBe('✓ All changes synced');
  });

  it('conflict: the more recently edited version wins', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const server = new Server();
    vi.setSystemTime(1_000);
    const a = device(server, dbWith(ex('e1', 'Bench')));
    await a.signIn();
    const b = device(server, dbWith());
    await b.signIn();
    // b edits while offline (at t=2000); a edits and syncs later (t=3000) -> a wins
    b.backend.offline = true;
    vi.setSystemTime(2_000); b.edit(dbWith(ex('e1', 'Bench B'))); b.engine.flush(); await settle();
    vi.setSystemTime(3_000); a.edit(dbWith(ex('e1', 'Bench A'))); a.engine.flush(); await settle();
    expect(b.db().exercises[0].name).toBe('Bench A');
  });

  it('conflict: a newer local edit is not overwritten by an older remote one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const server = new Server();
    vi.setSystemTime(1_000);
    const a = device(server, dbWith(ex('e1', 'Bench')));
    await a.signIn();
    const b = device(server, dbWith());
    await b.signIn();
    b.backend.offline = true;
    vi.setSystemTime(2_000); a.edit(dbWith(ex('e1', 'Bench A'))); a.engine.flush(); await settle();
    vi.setSystemTime(3_000); b.edit(dbWith(ex('e1', 'Bench B'))); b.engine.flush(); await settle();
    expect(b.db().exercises[0].name).toBe('Bench B');
    b.backend.offline = false; b.engine.flush(); await settle();
    expect(server.get('exercises', 'e1')!.name).toBe('Bench B');
  });

  it('the Garmin listener is read-only, needs a signed-in user, and never touches the synced collections', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench')));
    const got: unknown[] = [];
    expect(a.engine.listenGarmin(c => got.push(c), () => {})).toBeNull();      // signed out
    await a.signIn();
    const off = a.engine.listenGarmin(c => got.push(c), () => {});
    expect(off).toBeTypeOf('function'); expect(a.backend.garminListens).toEqual(['u1']); expect(got).toEqual([[]]);
    expect(server.ids('exercises')).toEqual(['e1']);
    expect('writeGarmin' in a.backend).toBe(false);
  });

  it('the Garmin activities listener is read-only, needs a signed-in user and never touches the synced collections', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench')));
    const writes: string[] = [];
    const bk = a.backend as unknown as { write: (...x: unknown[]) => Promise<void>; remove: (...x: unknown[]) => Promise<void> };
    const w = bk.write.bind(a.backend), rm = bk.remove.bind(a.backend);
    bk.write = (u, c, id, d) => { writes.push(`write ${String(c)}`); return w(u, c, id, d); };
    bk.remove = (u, c, id) => { writes.push(`remove ${String(c)}`); return rm(u, c, id); };
    expect(a.engine.listenGarminActivities(() => {}, () => {})).toBeNull();     // signed out
    await a.signIn();
    const before = writes.length;
    const got: unknown[] = [];
    const off = a.engine.listenGarminActivities(c => got.push(c), () => {});
    expect(off).toBeTypeOf('function'); expect(a.backend.garminActListens).toEqual(['u1']); expect(got).toEqual([[]]);
    expect(writes.slice(before)).toEqual([]);                                  // listening wrote or removed nothing
    expect(writes.every(x => /exercises|workouts|sessions/.test(x))).toBe(true);
    expect('writeGarminActivities' in a.backend).toBe(false);
  });

  it('sign out stops syncing; signed-out state is reported', async () => {
    const server = new Server();
    const a = device(server, dbWith(ex('e1', 'Bench')));
    await a.signIn();
    expect(a.engine.getSnapshot()).toMatchObject({ signedIn: true, email: 'me@example.com', uid: 'u1' });
    await a.engine.signOut(); await settle();
    expect(a.engine.getSnapshot()).toMatchObject({ signedIn: false, status: '', uid: null });
  });

  it('with no backend (preview builds) nothing is ever sent and the app is told sync is off', () => {
    const e = createSync(null, { getDb: () => dbWith(), applyRemote() {}, persist() {}, load: () => null, save() {}, pushedKey: 'p' });
    expect(e.getSnapshot().enabled).toBe(false);
    expect(() => e.changed()).not.toThrow();
  });

  it('sign-in errors come back as friendly messages', async () => {
    const b = new FakeBackend(new Server());
    b.signIn = async () => { throw { code: 'auth/invalid-credential' }; };
    const e = createSync(b, { getDb: () => dbWith(), applyRemote() {}, persist() {}, load: () => null, save() {}, pushedKey: 'p' });
    expect(await e.signIn('a@b.c', 'x')).toBe('Wrong email or password.');
  });
});

describe('garminId through sync', () => {
  const withLink = (): Db => ({
    v: 1, exercises: [], workouts: [],
    sessions: [{ id: 's1', workoutId: null, name: 'Strength', date: '2026-12-01', created: 1, garminId: '25260971215', entries: [] }]
  });

  it('a linked session uploads with its link and reaches a second device intact', async () => {
    const server = new Server();
    await device(server, withLink()).signIn();
    expect(server.get('sessions', 's1')!.garminId).toBe('25260971215');
    const b = device(server, dbWith());
    await b.signIn();
    expect(b.db().sessions[0].garminId).toBe('25260971215');
  });

  it('adding a link to an existing session on one device reaches the other', async () => {
    const server = new Server();
    const plain: Db = { ...withLink(), sessions: [{ ...withLink().sessions[0], garminId: undefined }] };
    delete plain.sessions[0].garminId;
    const a = device(server, plain);
    await a.signIn();
    const b = device(server, dbWith());
    await b.signIn();
    expect('garminId' in b.db().sessions[0]).toBe(false);
    a.edit(withLink()); a.engine.flush(); await settle();
    expect(b.db().sessions[0].garminId).toBe('25260971215');
  });

  it('a malformed link in a remote document is dropped, the session itself still arrives', async () => {
    const server = new Server();
    server.put('sessions', 's1', { id: 's1', name: 'x', date: '2026-12-01', entries: [], garminId: '../../secrets' });
    const b = device(server, dbWith());
    await b.signIn();
    expect(b.db().sessions).toHaveLength(1);
    expect('garminId' in b.db().sessions[0]).toBe(false);
  });
});

describe('fields this app version does not know (written by a newer version)', () => {
  it('survive a pull, a local edit and the push back, so an older device cannot erase them', async () => {
    const server = new Server();
    server.put('sessions', 's1', { id: 's1', name: 'x', date: '2026-12-01', entries: [], updatedAt: 1, futureField: { note: 'keep me' } });
    const a = device(server, dbWith());
    await a.signIn();
    expect((a.db().sessions[0] as unknown as Record<string, unknown>).futureField).toEqual({ note: 'keep me' });
    a.edit({ ...a.db(), sessions: [{ ...a.db().sessions[0], name: 'renamed' }] });   // an edit made on the older device
    a.engine.flush(); await settle();
    expect(server.get('sessions', 's1')!.name).toBe('renamed');
    expect(server.get('sessions', 's1')!.futureField).toEqual({ note: 'keep me' });
  });

  it('a dangerous remote field is not kept, and does not pollute prototypes', async () => {
    const server = new Server();
    server.col('u1/sessions').set('s1', JSON.parse('{"id":"s1","name":"x","date":"2026-12-01","entries":[],"__proto__":{"polluted":1}}'));
    const a = device(server, dbWith());
    await a.signIn();
    expect(a.db().sessions).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('Garmin links across devices', () => {
  const sessionWith = (extra: object): Db => ({
    v: 1, exercises: [], workouts: [],
    sessions: [{ id: 's1', workoutId: null, name: 'Push', date: '2026-12-01', created: 1, entries: [], ...extra } as never]
  });

  it('the snapshot says "ready" only after every collection has been pulled', async () => {
    const server = new Server();
    const a = device(server, dbWith());
    expect(a.engine.getSnapshot().ready).toBe(false);
    await a.signIn();
    expect(a.engine.getSnapshot().ready).toBe(true);
  });

  it('an auto-link written on one device reaches the other; the same link written on both is the same record', async () => {
    const server = new Server();
    const a = device(server, sessionWith({})), b = device(server, dbWith());
    await a.signIn(); await b.signIn();
    a.edit(sessionWith({ garminId: '111' })); a.engine.flush(); await settle();
    expect(b.db().sessions[0].garminId).toBe('111');
    b.edit(sessionWith({ garminId: '111' })); b.engine.flush(); await settle();   // device B "auto-links" the same pair
    expect(server.get('sessions', 's1')!.garminId).toBe('111');
    expect(a.db().sessions[0].garminId).toBe('111');
  });

  it('an unlink (link removed + skip note) on one device reaches the other and stays unlinked', async () => {
    const server = new Server();
    const a = device(server, sessionWith({ garminId: '111' })), b = device(server, dbWith());
    await a.signIn(); await b.signIn();
    a.edit(sessionWith({ garminSkip: ['111'] })); a.engine.flush(); await settle();
    expect('garminId' in b.db().sessions[0]).toBe(false);
    expect(b.db().sessions[0].garminSkip).toEqual(['111']);
    expect('garminId' in (server.get('sessions', 's1') as object)).toBe(false);
  });
});
