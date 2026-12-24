import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../test/auth';
import { call, chat, toolDetails } from '../test/client';
import { script, toolCall } from '../test/models';

test('tools trim the text they save and reject blank text', async () => {
  const headers = await signIn();

  const { project } = (
    await call(headers, 'POST', '/projects', { name: 'foo' })
  ).body;

  const [memory] = (await call(headers, 'POST', '/memory', { text: 'foo' }))
    .body.memories;

  const saves = (value: string) => [
    toolCall('chat_rename', { title: value }),
    toolCall('plan_update', { steps: [{ status: 'done', text: value }] }),
    toolCall('project_create', { name: value }),
    toolCall('project_update', { id: project.id, name: value }),
    toolCall('memory_update', { id: memory.id, text: value }),
    toolCall('remember', { text: value }),
  ];

  const skill = { description: 'foo', instructions: 'foo', name: ' ' };

  script(
    ...saves(' '),
    toolCall('skill_create', skill),
    toolCall('skill_update', { id: 'foo', ...skill }),
    fauxAssistantMessage('foo')
  );

  const blank = await chat(headers, { content: 'foo' });

  script(...saves(' bar '), fauxAssistantMessage('foo'));

  const padded = await chat(headers, { content: 'foo' });

  const [, { id }] = (await call(headers, 'GET', '/memory')).body.memories;

  const created = (await call(headers, 'GET', '/projects')).body.projects.find(
    ({ id: other }: { id: number }) => other !== project.id
  );

  expect({
    blank: await toolDetails(headers, blank),
    padded: await toolDetails(headers, padded),
  }).toEqual({
    blank: Array.from({ length: 8 }, () => ({
      error: expect.objectContaining({ kind: 'invalid' }),
    })),
    padded: [
      { chat: { id: padded, pinned: false, title: 'bar' } },
      { steps: [{ status: 'done', text: 'bar' }] },
      { project: { id: created.id, instructions: '', name: 'bar' } },
      { project: { id: project.id, instructions: '', name: 'bar' } },
      { id: memory.id, text: 'bar' },
      { id, text: 'bar' },
    ],
  });
});
