import { signInAdmin } from './auth';
import { call } from './client';
import { serveMcp } from './mcp';

const servers: { stop: () => void }[] = [];

export function track<T extends { stop: () => void }>(server: T) {
  servers.push(server);

  return server;
}

export function mcp() {
  return track(serveMcp()).url;
}

export async function approveConnector(asked: URL) {
  const { headers } = await fetch(asked, { redirect: 'manual' });

  const { pathname, search } = new URL(headers.get('location') ?? asked);

  return `${pathname.replace('/api', '')}${search}`;
}

export async function clearConnectors() {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'GET', '/connectors');

  for (const { id } of body.connectors) {
    await call(headers, 'DELETE', `/connectors/${id}`);
  }

  for (const server of servers.splice(0)) {
    server.stop();
  }
}
