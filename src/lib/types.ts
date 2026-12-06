export type Unit = 'kg' | 'bw' | 'other';
export type Coll = 'exercises' | 'workouts' | 'sessions';

export interface Exercise { id: string; name: string; unit: Unit; label: string; archived?: true; updatedAt?: number }
export interface RoutineItem { exId: string; sets: number; reps: number }
/** A saved routine. Stored under the `workouts` collection for backward compatibility. */
export interface Routine { id: string; name: string; items: RoutineItem[]; updatedAt?: number }
export interface SetRec { reps: number | null; weight: number | null }
export interface Entry { exId: string; sets: SetRec[] }
export interface Session {
  id: string; workoutId: string | null; name: string; date: string; created?: number; entries: Entry[]; updatedAt?: number;
  /** Optional link to an activity recorded by a watch/health service (an id string). Absent unless linked. */
  garminId?: string;
  /** Activity ids the user unlinked from this workout: they are never auto-linked to it again (max 20, newest last). */
  garminSkip?: string[];
}
export interface Db { v: 1; exercises: Exercise[]; workouts: Routine[]; sessions: Session[] }
export type AnyRecord = Exercise | Routine | Session;
export type RecordOf<C extends Coll> = C extends 'exercises' ? Exercise : C extends 'workouts' ? Routine : Session;

/** In-progress logging state (strings, because they come from inputs). `done` is never saved. */
export interface DraftSet { reps: string; weight: string; done: boolean }
export interface DraftEntry { exId: string; sets: DraftSet[] }
export interface DraftSession {
  id: string | null; workoutId: string | null; name: string; date: string; created?: number; entries: DraftEntry[];
  garminId?: string;
  garminSkip?: string[];
}
