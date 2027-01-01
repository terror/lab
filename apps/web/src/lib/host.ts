import { browserShell, createHost, desktopShell, panelShell } from '@lab/host';

export const host = createHost(
  () => desktopShell(window) ?? panelShell(window) ?? browserShell
);
