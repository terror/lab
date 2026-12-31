import { beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { connect, connectedServer, disconnect, onServerChange } from './server';

const allowed = new Set<string>();

let answer = true;

beforeEach(() => {
  fakeBrowser.reset();
  allowed.clear();
  answer = true;

  Object.assign(fakeBrowser.permissions, {
    onRemoved: {
      addListener: () => undefined,
      removeListener: () => undefined,
    },
    remove: async ({ origins: [origin = ''] = [] }) => allowed.delete(origin),
    contains: async ({ origins: [origin = ''] = [] }) => allowed.has(origin),
    request: async ({ origins: [origin = ''] = [] }) => {
      if (answer) {
        allowed.add(origin);
      }

      return answer;
    },
  });
});

function serve(respond: () => Response | Promise<Response>) {
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => respond(), { preconnect: () => undefined })
  );
}

test('connects to a Lab until it is disconnected or loses its permission', async () => {
  serve(() => Response.json({ passwords: true }));

  await connect('localhost:3000');

  expect(await connectedServer()).toBe('http://localhost:3000');
  expect([...allowed]).toEqual(['http://localhost/*']);

  allowed.clear();

  expect(await connectedServer()).toBeUndefined();

  const changed = mock();

  onServerChange(changed);

  await connect('localhost:3000');

  expect(changed).toHaveBeenCalledTimes(1);

  await disconnect();

  expect(await connectedServer()).toBeUndefined();
  expect([...allowed]).toEqual([]);
});

test('says why it can’t connect', async () => {
  serve(() => Response.json({ foo: 'bar' }));

  await expect(connect('foo.example')).rejects.toThrow(
    'There’s no Lab at https://foo.example'
  );

  serve(() => Promise.reject(new Error('foo')));

  await expect(connect('foo.example')).rejects.toThrow(
    'Couldn’t reach https://foo.example. Check the address and your connection.'
  );

  expect([...allowed]).toEqual([]);

  answer = false;

  await expect(connect('foo.example')).rejects.toThrow(
    'Lab can’t open here until you allow it. Try again.'
  );

  expect(await connectedServer()).toBeUndefined();
});
