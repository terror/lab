import { onTestFinished, expect, spyOn, test } from 'bun:test';
import { Hono, type MiddlewareHandler } from 'hono';

import { signInAdmin } from '../../test/auth';
import { call, raw, resetWorkspace } from '../../test/client';
import { join, leaveFirst, person } from '../../test/people';
import * as reports from '../core/report';
import { workspaceRoutes } from '../core/rules';
import { saveWorkspace } from '../models/models';
import * as seats from './access';
import { namedWorkspace, oldAddress, requireMember } from './members';

type Answer = 200 | { body: { error: string }; status: number };

const missing = { body: { error: 'Not found' }, status: 404 };

const signedOut = { body: { error: 'Sign in to use Lab' }, status: 401 };

function refused(reason: keyof typeof seats.refusals) {
  return {
    body: { error: seats.refusals[reason].errorDescription },
    status: 403,
  };
}

test('an address answers only the members of its workspace', async () => {
  const [both, first, second, neither, suspended, removed] = await Promise.all(
    Array.from({ length: 6 }, person)
  );

  await Promise.all([
    join(both!.id),
    join(second!.id),
    join(suspended!.id, { suspendedAt: new Date() }),
    join(removed!.id, { removedAt: new Date() }),
    leaveFirst(second!.id),
    leaveFirst(neither!.id),
  ]);

  const paths = ['', '/w/1', '/w/2', '/w/3'];

  async function answers(headers: Headers, expected: Answer[]) {
    const found = await Promise.all(
      paths.map(async (path) => {
        const answer = await call(headers, 'GET', `${path}/models`);

        return answer.status === 200 ? 200 : answer;
      })
    );

    expect(found).toEqual(expected);
  }

  const uninvited = refused('uninvited');

  await answers(both!.headers, [200, 200, 200, missing]);
  await answers(first!.headers, [200, 200, missing, missing]);
  await answers(second!.headers, [uninvited, missing, 200, missing]);
  await answers(neither!.headers, [uninvited, missing, missing, missing]);
  await answers(suspended!.headers, [200, 200, refused('suspended'), missing]);
  await answers(removed!.headers, [200, 200, refused('removed'), missing]);
  await answers(await signInAdmin(), [200, 200, missing, missing]);
  await answers(
    new Headers(),
    Array.from({ length: 4 }, () => signedOut)
  );
});

test('an address means the workspace it names, and an old one the first', async () => {
  const { headers, id } = await person();

  await join(id);

  const chosen = ['anthropic/claude-haiku-5.5', 'alibaba/qwen3-coder'].map(
    (model) => ({ id: model, provider: 'vercel-ai-gateway' })
  );

  onTestFinished(resetWorkspace);

  await saveWorkspace(1, { defaultModel: chosen[0] });
  await saveWorkspace(2, { defaultModel: chosen[1] });

  const answers = await Promise.all(
    ['/models', '/w/1/models', '/w/2/models'].map((path) =>
      call(headers, 'GET', path)
    )
  );

  expect(answers.map(({ body }) => body.default)).toEqual([
    chosen[0],
    chosen[0],
    chosen[1],
  ]);
});

test('only numbers from 1 name a workspace', async () => {
  const { headers } = await person();

  expect(await call(headers, 'GET', '/w/1/foo')).toEqual(missing);

  for (const id of [
    '',
    '0',
    '01',
    '+1',
    '-1',
    '1.5',
    '1e0',
    '1%2F',
    '%2531',
    '１',
    'x',
    '1000000000',
  ]) {
    expect(await call(headers, 'GET', `/w/${id}/models`)).toEqual(missing);
  }
});

async function sweep(headers: Headers) {
  const found: Record<string, string[]> = {};

  for (const route of Object.keys(workspaceRoutes)) {
    const [method, path = ''] = route.split(' ');

    const response = await raw(
      headers,
      `/w/2${path.replace(/:\w+/g, '1')}`,
      method
    );

    const answered = response.ok || response.status === 400;

    const answer = answered ? 'answered' : await response.text();

    found[answer] = [...(found[answer] ?? []), route];
  }

  return found;
}

test('other workspaces answer only what is converted', async () => {
  const [member, stranger, suspended] = await Promise.all(
    Array.from({ length: 3 }, person)
  );

  await Promise.all([
    join(member!.id, { role: 'admin' }),
    join(suspended!.id, { suspendedAt: new Date() }),
  ]);

  const all = Object.keys(workspaceRoutes);

  const converted = all.filter((route) => workspaceRoutes[route]?.converted);

  expect({
    anonymous: await sweep(new Headers()),
    member: await sweep(member!.headers),
    stranger: await sweep(stranger!.headers),
    suspended: await sweep(suspended!.headers),
  }).toEqual({
    anonymous: { [JSON.stringify(signedOut.body)]: all },
    member: {
      answered: converted,
      [JSON.stringify(missing.body)]: all.filter(
        (route) => !converted.includes(route)
      ),
    },
    stranger: { [JSON.stringify(missing.body)]: all },
    suspended: { [JSON.stringify(refused('suspended').body)]: all },
  });
});

test('a request is for exactly one workspace', async () => {
  const { headers } = await person();

  async function answer(steps: MiddlewareHandler[], expected: string) {
    const app = new Hono();

    app.onError((error, c) => c.text(error.message));

    app.use('/w/:workspace/*', ...steps);

    app.get('/w/:workspace', requireMember, (c) =>
      c.text(String(c.get('seat').workspaceId))
    );

    const response = await app.request('/w/1', { headers });

    expect(await response.text()).toBe(expected);
  }

  const twice = 'This request was already for a workspace';

  await answer([], 'This request has no workspace');
  await answer([oldAddress], '1');
  await answer([namedWorkspace], '1');
  await answer([oldAddress, namedWorkspace], twice);
  await answer([namedWorkspace, oldAddress], twice);
});

test('a seat that can’t be read is an error, not a refusal', async () => {
  const { headers } = await person();

  const reported = spyOn(reports, 'report').mockReturnValue(undefined);

  spyOn(seats, 'seat').mockRejectedValue(new Error('foo'));

  const failed = {
    body: { error: 'Couldn’t finish that. Try again.' },
    status: 500,
  };

  expect([
    await call(headers, 'GET', '/models'),
    await call(headers, 'GET', '/w/1/models'),
    await call(headers, 'GET', '/w/2/models'),
    reported.mock.calls,
  ]).toEqual([
    failed,
    failed,
    failed,
    Array.from({ length: 3 }, () => [new Error('foo')]),
  ]);
});
