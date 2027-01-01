import { browserShell, createHost, desktopShell, panelShell } from '@lab/host';

/** The window Lab is in. Ask what it can do, never which app it is. */
export const host = createHost(
  () => desktopShell(window) ?? panelShell(window) ?? browserShell
);
