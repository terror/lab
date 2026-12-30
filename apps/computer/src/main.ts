import { openComputers } from './app';

const token = process.env.LAB_COMPUTER_TOKEN;

if (!token) {
  throw new Error('Set LAB_COMPUTER_TOKEN');
}

const computers = openComputers({
  root: '/home',
  separate: process.getuid?.() === 0,
  token,
});

Bun.serve({
  fetch: computers.fetch,
  hostname: '0.0.0.0',
  idleTimeout: 0,
  port: 8000,
});
