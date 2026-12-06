import { connectGarmin } from './store';
import { connectActivities } from './activities';
import { sync } from '../sync';
import { lsGet, lsSet, lsDel, GARMIN_KEY, GARMIN_ACT_KEY } from '../lib/storage';

export { useGarmin } from './store';
export { useGarminActivities } from './activities';
connectGarmin(sync, { load: lsGet, save: lsSet, del: lsDel, key: GARMIN_KEY });
connectActivities(sync, { load: lsGet, save: lsSet, del: lsDel, key: GARMIN_ACT_KEY });
export { contextItems } from './context';
