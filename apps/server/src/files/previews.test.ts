import { schema } from '@lab/db';
import { documentTypes } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { raw, upload } from '../../test/client';
import { workbook } from '../../test/office';
import { db } from '../core/db';

async function stored(headers: Headers, content: Uint8Array<ArrayBuffer>) {
  const { body } = await upload(
    headers,
    new File([content], 'foo.xlsx', { type: documentTypes.xlsx })
  );

  return body.id;
}

test('Office files are drawn one page at a time', async () => {
  const headers = await signIn();

  const id = await stored(headers, workbook);
  const broken = await stored(headers, workbook.slice(0, 100));

  async function drawn(path: string) {
    const response = await raw(headers, `/uploads/${path}`);

    if (!response.ok) {
      return response.status;
    }

    return new Bun.Image(await response.bytes()).metadata();
  }

  const picture = { format: 'png' as const, height: 30, width: 96 };

  expect([
    await drawn(`${id}/thumbnail`),
    await drawn(`${id}/pages/1`),
    await drawn(`${id}/pages/2`),
    await drawn(`${broken}/thumbnail`),
  ]).toEqual([picture, picture, 404, 404]);

  const [row] = await db
    .select({ thumbnail: schema.upload.thumbnail })
    .from(schema.upload)
    .where(eq(schema.upload.id, id));

  expect(row?.thumbnail).not.toBeNull();
});
