import { browserShell, createHost, desktopShell } from '@lab/host';

/** The window Lab is in. Ask what it can do, never which app it is. */
export const host = createHost(() => desktopShell(window) ?? browserShell);
