import { SQL } from 'bun';
import { expect, test } from 'bun:test';

import { createDatabase } from '.';

const url = process.env.DATABASE_URL ?? 'postgres://lab:lab@127.0.0.1:5432/lab';

test('queries are planned without compiling them first', async () => {
  const { $client: sql } = createDatabase(url);

  const [setting] = await sql.unsafe('show jit');

  await sql.close();

  expect(setting).toEqual({ jit: 'off' });
});

test('the database’s clock agrees with the server’s in any time zone', async () => {
  const admin = new SQL(url);

  const name = `lab_zone_${process.pid}`;

  const elsewhere = new URL(url);

  elsewhere.pathname = `/${name}`;

  await admin.unsafe(`create database "${name}"`);

  try {
    await admin.unsafe(`alter database "${name}" set timezone to 'Asia/Tokyo'`);

    const { $client: sql } = createDatabase(elsewhere.href);

    const [row] = await sql.unsafe('select now()::timestamp as now');

    await sql.close();

    expect(Math.abs(row.now.getTime() - Date.now())).toBeLessThan(60_000);
  } finally {
    await admin.unsafe(`drop database "${name}" with (force)`);
    await admin.close();
  }
});
