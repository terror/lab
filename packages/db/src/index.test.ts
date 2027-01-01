import { expect, test } from 'bun:test';

import { createDatabase } from '.';

test('queries are planned without compiling them first', async () => {
  const { $client: sql } = createDatabase(
    process.env.DATABASE_URL ?? 'postgres://lab:lab@127.0.0.1:5432/lab'
  );

  const [setting] = await sql.unsafe('show jit');

  await sql.close();

  expect(setting).toEqual({ jit: 'off' });
});
