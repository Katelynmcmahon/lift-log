import { getDb } from './store';
import { lsSet, EXPORTED_KEY } from './storage';
import { today } from './format';

/** Share (iOS) or download the data as a JSON file. Returns true if a file was exported. */
export async function exportData(): Promise<boolean> {
  const name = `lift-log-${today()}.json`;
  const blob = new Blob([JSON.stringify(getDb(), null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); lsSet(EXPORTED_KEY, String(Date.now())); return true; }
    catch (e) { if (e && (e as { name?: string }).name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  lsSet(EXPORTED_KEY, String(Date.now()));
  return true;
}
