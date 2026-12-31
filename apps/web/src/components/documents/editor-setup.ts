import { configureFontCdn } from '@betteroffice/fonts';

configureFontCdn({ baseUrl: false, remote: 'off' });

export const autosave = { idleMs: 2_000, maxMs: 30_000 };
