import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { JsonValue } from '@earendil-works/chord/json';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { expect, test } from 'bun:test';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { signIn } from '../../test/auth';
import { create } from '../../test/client';
import { action } from './action';
import { agentTool } from './agent-tool';

async function remembering(forgotten?: string) {
  const memos = new Map<string, JsonValue>();

  return {
    conversationId: await create(await signIn()),
    memo: async (name: string, ...given: [JsonValue, unknown] | [unknown]) => {
      if (given.length === 1) {
        return memos.get(name);
      }

      const [value] = given;

      if (name !== forgotten) {
        memos.set(name, value);
      }

      return value;
    },
  } as unknown as ToolExecutionApi;
}

function removal(kept: Set<string>, gone?: string) {
  const keys: string[] = [];

  const find = (id: string) => {
    if (!kept.has(id)) {
      throw new HTTPException(404, { message: 'Nothing has that id' });
    }

    return { id, text: `${id} text` };
  };

  const definition = action({
    effect: 'remove',
    name: 'forget',
    input: z.object({ id: z.string().trim().min(1, 'Pass an id').max(3) }),
    run: async ({ key }, { id }) => {
      keys.push(key);

      const found = find(id);

      kept.delete(id);

      return found;
    },
    say: ({ text }) => `Forgot ${text}`,
  });

  const tool = agentTool(definition, {
    before: async (_by, { id }) => ({
      approval: { request: { action: 'foo', summary: [] }, when: 'outside' },
      done: find(id),
    }),
    declined: 'bar',
    gone,
    note: 'baz',
  });

  return { keys, tool };
}

test('an action cut off by a restart is done once and still says so', async () => {
  const { keys, tool } = removal(new Set(['foo']));

  const api = await remembering('result');

  const attempt = () => tool.execute({ id: 'foo' }, api, BACKGROUND_CONTEXT);

  const done = {
    details: { id: 'foo', text: 'foo text' },
    output: [{ text: 'Forgot foo text', type: 'text' as const }],
  };

  expect([await attempt(), await attempt(), new Set(keys).size]).toEqual([
    done,
    done,
    1,
  ]);
});

test('an action that finished before a restart still says so', async () => {
  const { keys, tool } = removal(new Set(['foo']));

  const api = await remembering();

  const attempt = () => tool.execute({ id: 'foo' }, api, BACKGROUND_CONTEXT);

  const first = await attempt();

  expect(await attempt()).toEqual(first);
  expect(keys).toHaveLength(1);
});

test('only the refusal that means it is gone counts as done', async () => {
  const { tool } = removal(new Set(['foo']), 'bar');

  const api = await remembering('result');

  await tool.execute({ id: 'foo' }, api, BACKGROUND_CONTEXT);

  expect(
    await tool.execute({ id: 'foo' }, api, BACKGROUND_CONTEXT)
  ).toMatchObject({ output: [{ text: 'Nothing has that id' }] });
});

test('an argument an action no longer takes is refused', async () => {
  const { keys, tool } = removal(new Set(['foo']));

  const result = await tool.execute(
    { id: 'foo', project: true },
    await remembering(),
    BACKGROUND_CONTEXT
  );

  expect([keys, 'output' in result && result.output]).toEqual([
    [],
    [{ text: 'Unrecognized key: "project"', type: 'text' }],
  ]);
});

test('spaces around what an agent passes don’t count towards its length', () => {
  const { tool } = removal(new Set());

  const passed = ['foo  ', 'foo ba', ' '].map((id) =>
    tool.prepareArguments?.({ id })
  );

  expect(passed).toEqual([{ id: 'foo' }, { id: 'foo ba' }, { id: '' }]);
});

test('an agent reads why an action was refused', async () => {
  const { tool } = removal(new Set(['foo']));

  const outputs = [];

  for (const id of [' ', 'bar', ' foo ']) {
    const result = await tool.execute(
      { id },
      await remembering(),
      BACKGROUND_CONTEXT
    );

    outputs.push('output' in result && result.output);
  }

  expect(outputs).toEqual([
    [{ text: 'Pass an id', type: 'text' }],
    [{ text: 'Nothing has that id', type: 'text' }],
    [{ text: 'Forgot foo text', type: 'text' }],
  ]);
});
