import { expect, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat } from '../../test/client';
import { harness } from './harness';

test('deleting a project stops every chat in it, even after one can’t be stopped', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const projectId = body.project.id;

  const ids = [
    await chat(headers, { content: 'bar', projectId }),
    await chat(headers, { content: 'baz', projectId }),
  ];

  const stopping = spyOn(harness(), 'conversation').mockRejectedValue(
    new Error('qux')
  );

  const { status } = await call(headers, 'DELETE', `/projects/${projectId}`);

  const asked = new Set(stopping.mock.calls.map(([id]) => id));

  stopping.mockRestore();

  expect({ status, stopped: ids.filter((id) => asked.has(id)) }).toEqual({
    status: 204,
    stopped: ids,
  });
});
