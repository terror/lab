import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, raw } from '../../test/client';

test('the api is described with openapi', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/openapi.json');

  const anonymous = await raw(new Headers(), '/openapi.json');

  expect({
    anonymous: anonymous.status,
    memory:
      body.paths['/api/w/{workspace}/memory'].post.requestBody.content[
        'application/json'
      ].schema,
    tags: body.tags.map(({ name }: { name: string }) => name),
    title: body.info.title,
  }).toEqual({
    anonymous: 401,
    memory: {
      properties: {
        chatId: {
          exclusiveMinimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          type: 'integer',
        },
        details: { maxLength: 10_000, type: 'string' },
        projectId: {
          exclusiveMinimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          type: 'integer',
        },
        text: { maxLength: 500, minLength: 1, type: 'string' },
      },
      required: ['text'],
      type: 'object',
    },
    tags: [
      'Capabilities',
      'Changelog',
      'Computer',
      'Connectors',
      'Conversations',
      'Dictation',
      'Documents',
      'Find',
      'Health',
      'Library',
      'Mcp',
      'Memory',
      'Milestones',
      'Models',
      'People',
      'Preferences',
      'Presence',
      'Profile',
      'Projects',
      'Providers',
      'Push',
      'Schedules',
      'Search',
      'Sign-in',
      'Skills',
      'Trash',
      'Uploads',
      'Usage',
      'Version',
      'Workspace',
      'Workspaces',
    ],
    title: 'Lab API',
  });
});
