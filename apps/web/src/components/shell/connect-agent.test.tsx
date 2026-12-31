import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { ConnectAgent } from './connect-agent';

vi.mock('@/lib/data/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ email: 'foo@bar.com' }),
}));

afterEach(() => {
  window.location.hash = '';
});

async function renderRequest(answer: () => Response) {
  const fetch = stubFetch(({ pathname }) =>
    pathname === consent
      ? answer()
      : Response.json({ agents: [], client_name: 'baz' })
  );

  const { screen } = await renderWithQuery(
    <ConnectAgent request='client_id=foo' />
  );

  await expect
    .element(screen.getByRole('heading', { name: 'Connect baz to Lab?' }))
    .toBeVisible();

  return { fetch, screen };
}

const consent = '/api/auth/oauth2/consent';

function answered(accept: boolean) {
  return [
    'POST',
    consent,
    JSON.stringify({ accept, oauth_query: 'client_id=foo' }),
  ];
}

function allowed(changes: boolean) {
  return [
    'PUT',
    '/api/mcp/agents/foo',
    JSON.stringify({ changes, control: false }),
  ];
}

test.each([
  ['Connect', false, [answered(true), allowed(false)]],
  ['Connect', true, [answered(true), allowed(true)]],
  ['Cancel', true, [answered(false)]],
])('%s sends the answer back to the agent', async (name, changes, requests) => {
  const { fetch, screen } = await renderRequest(() =>
    Response.json({ redirect: true, url: '#foo' })
  );

  if (changes) {
    await screen
      .getByRole('switch', { name: /^Can also make changes/ })
      .click();
  }

  await screen.getByRole('button', { exact: true, name }).click();

  await expect.poll(() => window.location.hash).toBe('#foo');

  expect([...sent(fetch, 'POST'), ...sent(fetch, 'PUT')]).toEqual(requests);
});
