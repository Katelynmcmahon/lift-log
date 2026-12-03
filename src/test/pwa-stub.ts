// Stand-in for the generated service-worker registration module (tests have no service worker).
import { useState } from 'react';
export function useRegisterSW() {
  const need = useState(false), offline = useState(false);
  return { needRefresh: need, offlineReady: offline, updateServiceWorker: async () => {} };
}
