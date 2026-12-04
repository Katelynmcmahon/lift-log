import { render, screen, fireEvent, act } from '@testing-library/react';
import { vi } from 'vitest';
import App from '../App';
import { reloadFromStorage, getDb, commit } from '../lib/store';
import { KEY, DRAFT_KEY } from '../lib/storage';
import type { Db, Session, SetRec } from '../lib/types';

export { screen, fireEvent, act, getDb, commit, KEY, DRAFT_KEY };

/** Render the whole app on top of a seeded localStorage. */
export function renderApp(data?: unknown, opts: { confirm?: boolean } = {}) {
  localStorage.clear();
  if (data) localStorage.setItem(KEY, JSON.stringify(data));
  reloadFromStorage();
  const confirms: string[] = [];
  vi.spyOn(window, 'confirm').mockImplementation(m => { confirms.push(String(m)); return opts.confirm !== false; });
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  window.scrollTo = vi.fn() as never;
  return { ...render(<App />), confirms };
}

export const click = (name: string | RegExp, i = 0) => fireEvent.click(screen.getAllByRole('button', { name })[i]);
export const tab = (name: 'Workouts' | 'History' | 'Exercises' | 'Health' | 'Sync') => fireEvent.click(screen.getByRole('button', { name }));
export const pick = (exId: string) => fireEvent.change(screen.getByLabelText('Add exercise'), { target: { value: exId } });
export const startEmptyWorkout = () => click('Start workout');
export const ticks = () => screen.queryAllByRole('button', { name: /Mark set \d+ done/ });
export const tickedCount = () => ticks().filter(t => t.getAttribute('aria-pressed') === 'true').length;
export const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
export const quietConsole = () => vi.spyOn(console, 'error').mockImplementation(() => {});

export const kg = (w: number): SetRec => ({ reps: 5, weight: w });
export const S = (id: string, date: string, exId: string, sets: SetRec[], created?: number): Session =>
  ({ id, workoutId: null, name: id, date, created: created ?? Date.parse(date), entries: [{ exId, sets }] });
export const mkDb = (sessions: Session[], extra: Partial<Db> = {}): Db => ({
  v: 1, workouts: [], sessions,
  exercises: [
    { id: 'bench', name: 'Bench', unit: 'kg', label: '' },
    { id: 'pull', name: 'Pullup', unit: 'bw', label: '' },
    { id: 'plate', name: 'Plates', unit: 'other', label: 'plates' }
  ],
  ...extra
});
