import { canAutoLink } from './useAutoLink';

const live = { enabled: true, signedIn: true, ready: true };
const real = { loaded: true, error: '', synthetic: false };

describe('canAutoLink: when the app may write links', () => {
  it('live: signed in + cloud data pulled + real activities', () => expect(canAutoLink(live, real)).toBe(true));
  it('live: not before this device has pulled your workouts (stale local data)', () => expect(canAutoLink({ ...live, ready: false }, real)).toBe(false));
  it('live: not when signed out', () => expect(canAutoLink({ ...live, signedIn: false, ready: false }, real)).toBe(false));
  it('live: never on sample data', () => expect(canAutoLink(live, { ...real, synthetic: true })).toBe(false));
  it('not before the activities have loaded, and not while there is an error', () => {
    expect(canAutoLink(live, { ...real, loaded: false })).toBe(false);
    expect(canAutoLink(live, { ...real, error: 'x' })).toBe(false);
  });
  it('preview/dev (no cloud): only with the built-in sample activities', () => {
    const off = { enabled: false, signedIn: false, ready: false };
    expect(canAutoLink(off, { ...real, synthetic: true })).toBe(true);
    expect(canAutoLink(off, real)).toBe(false);
  });
});
