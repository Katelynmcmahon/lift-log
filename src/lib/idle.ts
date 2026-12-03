/* "Busy" = the user is in the middle of something (an open form). Used so an app update never reloads under them. */
import { useEffect } from 'react';
let busy = 0;
export const isBusy = () => busy > 0;
export function useBusy(active: boolean) {
  useEffect(() => { if (!active) return; busy++; return () => { busy--; }; }, [active]);
}
