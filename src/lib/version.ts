export const APP_VERSION = '2026-12-05.1';
export const CHANNEL = (import.meta.env.VITE_CHANNEL as string | undefined) ?? 'live';
export const IS_PREVIEW = CHANNEL === 'preview';
export const SYNC_ENABLED = (import.meta.env.VITE_SYNC as string | undefined) !== 'off';
export const VERSION_LABEL = `${APP_VERSION} (React${IS_PREVIEW ? ', preview' : ''})`;
