import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { setActivitiesForTest } from '../garmin/activities';
import { vi } from 'vitest';
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
// Vitest runs with sync off, so the activities store would otherwise load ~95 sample activities into every History test.
beforeEach(() => setActivitiesForTest(null));
