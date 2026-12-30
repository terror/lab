import { chmodSync, rmSync } from 'node:fs';

import { openComputers } from './app';
import { openRelay } from './relay';

const SOCKETS = '/run/computer';

const RELAY_PORT = 3128;

const unix = `${SOCKETS}/server.sock`;

chmodSync(SOCKETS, 0o700);
rmSync(unix, { force: true });

const computers = openComputers({
  root: '/home',
  separate: process.getuid?.() === 0,
});

openRelay(`${SOCKETS}/gateway.sock`).listen(RELAY_PORT, '127.0.0.1');

Bun.serve({ fetch: computers.fetch, idleTimeout: 0, unix });
