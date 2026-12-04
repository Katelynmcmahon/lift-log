/** Garmin data shown in the Health tab. It is copied into Firestore by the exporter and is READ-ONLY here. */
export const METRICS = [
  { key: 'sleep_score', label: 'Sleep score', unit: '' },
  { key: 'resting_hr', label: 'Resting heart rate', unit: 'bpm' },
  { key: 'bb_highest', label: 'Body battery (high)', unit: '' },
  { key: 'bb_lowest', label: 'Body battery (low)', unit: '' },
  { key: 'stress_avg', label: 'Average stress', unit: '' },
  { key: 'steps', label: 'Steps', unit: '' },
  { key: 'calories_total', label: 'Total calories', unit: 'kcal' },
  { key: 'calories_active', label: 'Active calories', unit: 'kcal' },
  { key: 'floors', label: 'Floors climbed', unit: '' },
  { key: 'spo2_avg', label: 'Average SpO₂', unit: '%' },
  { key: 'intensity_moderate', label: 'Moderate intensity', unit: 'min' },
  { key: 'intensity_vigorous', label: 'Vigorous intensity', unit: 'min' },
  { key: 'activity_count', label: 'Activities', unit: '' }
] as const;
export type MetricKey = typeof METRICS[number]['key'];
export const METRIC_KEYS: MetricKey[] = METRICS.map(m => m.key);

export type DayValues = Record<MetricKey, number | null>;
/** Daily values by local date (YYYY-MM-DD). A missing date or a null value means "no data" (never zero). */
export type GarminDays = Record<string, DayValues>;
export interface GarminStatus { lastRun?: string; lastOk?: string; lastError?: string; lastDataDate?: string }
export interface GarminData {
  days: GarminDays;
  status: GarminStatus | null;
  /** true once the first answer (cloud or cache) is in */
  loaded: boolean;
  /** true when this is built-in sample data (preview builds), not your Garmin data */
  synthetic: boolean;
  error: string;
}
