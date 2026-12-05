import { readFileSync } from 'node:fs';
import { buildActivities, fixtureActivities, fixtureSessions, hostileActivityDocs, syntheticActivities, SYN_DIGIT_ID, FIXTURE_BASE } from './synthetic';
import { cleanActivity, cleanActivitiesMonth } from './validate';
import { matchActivities } from './match';

describe('synthetic activity fixtures', () => {
  it('are deterministic and the count is stable', () => {
    expect(fixtureActivities()).toEqual(fixtureActivities());
    expect(fixtureActivities()).toHaveLength(95);
  });
  it('every id is obviously fake (syn-…) except the single digit-format id', () => {
    const ids = fixtureActivities().map(a => a.id);
    expect(ids.filter(i => !i.startsWith('syn-'))).toEqual([SYN_DIGIT_ID]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('use generic types only (no hobby-revealing real types in public fixtures)', () => {
    const types = new Set(fixtureActivities().map(a => a.type));
    expect(types.has('tennis_v2')).toBe(false); expect(types.has('breathwork')).toBe(false);
    expect([...types].sort((a, b) => String(a).localeCompare(String(b)))).toEqual([null, 'running', 'strength_training', 'trail_running_v2', 'weird thing']);
  });
  it('every fixture passes the validator unchanged', () => {
    for (const a of fixtureActivities()) expect(cleanActivity(a)).toEqual(a);
    expect(fixtureActivities().filter(a => a.start === null).length).toBeGreaterThan(0);
    expect(fixtureActivities().some(a => a.type === 'strength_training' && a.distanceM === 0)).toBe(true);
  });
  it('the source files contain no 11-digit numbers other than the allowed fake id', () => {
    for (const f of ['synthetic.ts', 'activitySynthetic.test.ts', 'match.test.ts', 'historyRows.test.ts', 'activityValidate.test.ts']) {
      const hits = (readFileSync(new URL('./' + f, import.meta.url), 'utf8').match(/\d{11,}/g) ?? []).filter(x => x !== SYN_DIGIT_ID && x !== '99999000001');
      expect(hits).toEqual([]);
    }
  });
  it('preview samples are relative to "now" and flagged synthetic', () => {
    const d = syntheticActivities(new Date(2030, 0, 10));
    expect(d.synthetic).toBe(true); expect(d.loaded).toBe(true);
    expect(d.activities[0].date).toBe('2030-01-10');
    expect(buildActivities(new Date(2031, 5, 1))[0].date).toBe('2031-06-01');
  });
  it('the session fixtures hit every matching case', () => {
    const r = matchActivities(fixtureSessions(), fixtureActivities());
    const kind = (id: string) => r.activities.get(id)?.kind;
    expect(kind('syn-e3')).toBe('single');
    expect([kind('syn-e4'), kind('syn-e5')]).toEqual(['ambiguous', 'ambiguous']);
    expect(kind('syn-e7')).toBe('single');                                    // matched by date to a hand-logged run session
    expect(r.activities.get('syn-e8')).toMatchObject({ kind: 'linked', dateMismatch: true });
    expect(kind('syn-e0')).toBe('placeholder');
    expect(kind('syn-e6')).toBe('other');
    expect(kind('syn-e9')).toBe('other');
    expect(fixtureSessions().every(s => s.id.startsWith('syn-') && s.entries.length === 0)).toBe(true);
  });
  it('fixed fixture base date is stable', () => { expect(FIXTURE_BASE.getFullYear()).toBe(2026); });
});

describe('hostile documents', () => {
  it('only the expected survivors come out and nothing pollutes prototypes', () => {
    const docs = hostileActivityDocs();
    const out = cleanActivitiesMonth('2026-11', docs['2026-11'])!;
    expect(out.map(a => a.id)).toEqual(['syn-ok', '__proto__', 'syn-img']);
    expect(out[2].type).toBe('<img src=x onerror=alert(1)>');                  // kept as inert text; label.ts reduces it
    for (const [id, d] of Object.entries(docs)) if (id !== '2026-11') expect(cleanActivitiesMonth(id, d)).toBeNull();
    expect(({} as Record<string, unknown>).id).toBeUndefined();
  });
});
