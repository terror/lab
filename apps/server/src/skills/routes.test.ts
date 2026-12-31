import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { Skill } from '@lab/harness';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answered,
  call,
  create,
  ran,
  saying,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { table } from '../http/table';
import { skills } from './tools';

function fields({ description, instructions, name }: Skill) {
  return { description, instructions, name };
}

async function listed(headers: Headers) {
  const { body } = await call(headers, 'GET', '/skills');

  return (body.skills as Skill[]).map(fields);
}

test('skills can be managed from settings', async () => {
  const headers = await signIn();

  const created = await call(headers, 'POST', '/skills', {
    description: 'foo',
    instructions: 'bar',
    name: 'baz',
  });

  const [{ id }] = created.body.skills;

  const duplicate = await call(headers, 'POST', '/skills', {
    description: 'foo',
    instructions: 'bar',
    name: 'BAZ',
  });

  await call(headers, 'PATCH', `/skills/${id}`, { instructions: 'qux' });

  const updated = await listed(headers);

  await call(headers, 'DELETE', `/skills/${id}`);

  expect({
    after: await listed(headers),
    created: created.status,
    duplicate,
    missing: (await call(headers, 'DELETE', `/skills/${id}`)).status,
    updated,
  }).toEqual({
    after: [],
    created: 201,
    duplicate: {
      body: { error: 'A skill with that name already exists' },
      status: 409,
    },
    missing: 404,
    updated: [{ description: 'foo', instructions: 'qux', name: 'baz' }],
  });
});

test('the agent creates, reads, updates, and deletes skills', async () => {
  const headers = await signIn();

  script(
    toolCall(
      'skill_create',
      { description: 'foo', instructions: 'bar', name: 'baz' },
      'foo'
    ),
    fauxAssistantMessage('foo')
  );

  const created = await answered(headers, [['foo', 'approved']]);

  const [{ id }] = (await call(headers, 'GET', '/skills')).body.skills;

  script(
    toolCall('skill_read', { id }),
    toolCall('skill_update', { id, instructions: 'qux' }, 'bar'),
    toolCall('skill_delete', { id }),
    toolCall('skill_read', { id }),
    fauxAssistantMessage('foo')
  );

  const changed = await answered(headers, [['bar', 'approved']]);

  const details = [
    ...(await toolDetails(headers, created)),
    ...(await toolDetails(headers, changed)),
  ].map((detail) => detail && fields(detail as Skill));

  expect({
    details,
    outputs: await toolOutputs(headers, changed),
    skills: await listed(headers),
  }).toEqual({
    details: [
      { description: 'foo', instructions: 'bar', name: 'baz' },
      { description: 'foo', instructions: 'bar', name: 'baz' },
      { description: 'foo', instructions: 'qux', name: 'baz' },
      { description: 'foo', instructions: 'qux', name: 'baz' },
      { description: undefined, instructions: undefined, name: undefined },
    ],
    outputs: [
      '# baz\n\nbar',
      `Updated the skill [${id}] baz.\n\nYour list of saved skills now shows this version.`,
      `Deleted the skill [${id}] baz.`,
      'Skill not found',
    ],
    skills: [],
  });
});

test('the agent saves or changes a skill only once the user approves', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/skills', {
    description: 'foo',
    instructions: 'bar',
    name: 'baz',
  });

  const [{ id }] = body.skills;

  script(
    toolCall(
      'skill_create',
      { description: 'foo', instructions: 'bar', name: 'qux' },
      'foo'
    ),
    toolCall('skill_update', { id, instructions: 'qux' }, 'bar'),
    fauxAssistantMessage('foo')
  );

  const denied = await answered(headers, [
    ['foo', 'denied'],
    ['bar', 'denied'],
  ]);

  expect({
    details: await toolDetails(headers, denied),
    outputs: await toolOutputs(headers, denied),
    skills: await listed(headers),
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Save the “qux” skill',
          decision: 'denied',
          summary: ['foo', 'bar'],
        },
      },
      {
        approval: {
          action: 'Change the “baz” skill',
          decision: 'denied',
          summary: ['Instructions: qux'],
        },
      },
    ],
    outputs: [
      'The user declined to save this skill.',
      'The user declined to change this skill.',
    ],
    skills: [{ description: 'foo', instructions: 'bar', name: 'baz' }],
  });
});

test('tools that change or delete what is saved are only offered to the model', async () => {
  const headers = await signIn();

  expect(
    await ran(
      headers,
      'const names = new Set(ALL_TOOLS.map(({ name }) => name)); return ["forget", "project_update", "schedule_delete", "skill_create", "skill_delete", "skill_read", "skill_update"].filter((name) => names.has(name));'
    )
  ).toEqual([
    expect.stringMatching(
      /^Script completed\nWall time \d+\.\d seconds\nOutput:\n\["skill_read"\]$/
    ),
  ]);
});

test('saved skills are listed in the prompt', async () => {
  const [section] = skills.sections ?? [];

  const conversationId = await create(await signIn());

  const render = (saved: unknown[]) =>
    section?.render(
      {
        conversationId,
        read: { snapshot: async () => ({ skills: saved }) },
      } as unknown as Parameters<NonNullable<typeof section>['render']>[0],
      BACKGROUND_CONTEXT
    );

  expect(
    await render([{ description: 'foo', id: 'bar', name: 'baz' }])
  ).toEqual(
    'Skills are reusable instructions the user has saved. When a request matches a skill, read it with skill_read and follow its instructions. Create, update, or delete skills with skill_create, skill_update, and skill_delete when the user asks.\nSaved skills, with their ids:\n- [bar] baz: foo'
  );
});

test('commands say what happened to skills', async () => {
  const headers = await signIn();

  const say = saying(headers);

  const created = await say('skill_create', 'POST', '/skills', {
    description: 'bar',
    instructions: 'baz',
    name: 'foo',
  });

  const { body } = await call(headers, 'GET', '/skills');

  const { id } = body.skills[0];

  const path = `/skills/${id}`;

  expect([
    created,
    await say('skill_list', 'GET', '/skills'),
    await say('skill_describe', 'PATCH', path, { description: 'qux' }),
    await say('skill_edit', 'PATCH', path, { instructions: 'quux' }),
    await say('skill_rename', 'PATCH', path, { name: 'corge' }),
    await say('skill_list', 'GET', '/skills'),
    await say('skill_delete', 'DELETE', path),
    await say('skill_list', 'GET', '/skills'),
  ]).toEqual([
    'Created the skill',
    table(['Skill', 'Name', 'When Lab uses it'], [[id, 'foo', 'bar']], ''),
    'Changed the skill',
    'Changed the skill',
    'Renamed the skill',
    table(['Skill', 'Name', 'When Lab uses it'], [[id, 'corge', 'qux']], ''),
    'Deleted the skill',
    'No skills yet',
  ]);
});
