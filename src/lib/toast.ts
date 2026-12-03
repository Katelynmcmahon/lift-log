import { useSyncExternalStore } from 'react';

let current: { id: number; msg: string } | null = null, n = 0, timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
export function toast(msg: string) {
  current = { id: ++n, msg }; emit();
  clearTimeout(timer);
  timer = setTimeout(() => { current = null; emit(); }, 2200);
}
export const useToast = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => current);
