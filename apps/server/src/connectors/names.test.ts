import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { clearConnectors, mcp } from '../../test/connectors';
import { db } from '../core/db';
import { registry } from '../core/registry';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { refreshConnector } from './connections';

afterEach(clearConnectors);

test('connectors whose names look alike as tool names stay apart', async () => {
  const headers = await signInAdmin();

  const { id: ownerId } = (await call(headers, 'GET', '/auth/get-session')).body
    .user;

  const url = mcp();

  const [oldest] = await db
    .insert(schema.connector)
    .values({ name: '日本', ownerId, url, workspaceId: FIRST_WORKSPACE })
    .returning();

  await refreshConnector(oldest!);

  const add = async (name: string) => {
    const { body, status } = await call(headers, 'POST', '/connectors', {
      name,
      url,
    });

    return status === 201 ? body.connectors.at(-1).id : body.error;
  };

  const tools = () =>
    registry
      .snapshot()
      .extension(`connectors-${ownerId}`)
      ?.tools?.flatMap(({ name }) => (name.endsWith('__read') ? [name] : []))
      .toSorted();

  const [foo, bar, baz] = [
    await add('東京'),
    await add('Connector'),
    await add('東京 Bar'),
  ];

  const qux = await add('大阪 Bar');

  const added = tools();

  const refused = [await add('東京'), await add('connector!')];

  await call(headers, 'DELETE', `/connectors/${oldest?.id}`);
  await call(headers, 'DELETE', `/connectors/${baz}`);
  await call(headers, 'PATCH', `/connectors/${foo}`, { name: '京都' });
  await call(headers, 'PATCH', `/connectors/${bar}`, { name: 'Foo' });

  expect({ added, kept: tools(), refused }).toEqual({
    added: [
      'mcp__connector__read',
      `mcp__connector_${foo}__read`,
      `mcp__connector_${bar}__read`,
      'mcp__bar__read',
      `mcp__bar_${qux}__read`,
    ].toSorted(),
    kept: [
      `mcp__connector_${foo}__read`,
      'mcp__foo__read',
      `mcp__bar_${qux}__read`,
    ].toSorted(),
    refused: [
      'A connector with that name already exists',
      'A connector with that name already exists',
    ],
  });
});
