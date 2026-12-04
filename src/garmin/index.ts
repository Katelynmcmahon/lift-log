import { connectGarmin } from './store';
import { sync } from '../sync';
import { lsGet, lsSet, lsDel, GARMIN_KEY } from '../lib/storage';

export { useGarmin } from './store';
connectGarmin(sync, { load: lsGet, save: lsSet, del: lsDel, key: GARMIN_KEY });
