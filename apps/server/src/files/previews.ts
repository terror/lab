import { schema } from '@lab/db';
import { documentTypes } from '@lab/protocol/schemas';
import { eq } from 'drizzle-orm';
import { join } from 'node:path';

import { db } from '../core/db';
import { takeTurns } from '../core/turns';

const THUMBNAIL_SIDE = 512;

const TIMEOUT = 20_000;

const table = schema.upload;

export const officeTypes: readonly string[] = [
  documentTypes.docx,
  documentTypes.pptx,
  documentTypes.xlsx,
];

const script = import.meta.path.endsWith('.ts')
  ? join(import.meta.dir, 'office-page.ts')
  : join(import.meta.dir, 'files/office-page.js');

const ZIP_SIGNATURE = 'PK\u0003\u0004';

const inTurn = takeTurns(1);

export async function isZip(file: File) {
  return (await file.slice(0, 4).text()) === ZIP_SIGNATURE;
}

async function draw(content: Uint8Array, type: string, page: number) {
  return inTurn(async () => {
    const child = Bun.spawn([process.execPath, script, type, String(page)], {
      env: {},
      killSignal: 'SIGKILL',
      stderr: 'ignore',
      stdin: new Uint8Array(content),
      stdout: 'pipe',
      timeout: TIMEOUT,
    });

    const picture = await new Response(child.stdout).bytes();

    const code = await child.exited;

    if (child.signalCode) {
      throw new Error(`Drawing a page ended with ${child.signalCode}`);
    }

    return code === 0 ? picture : undefined;
  });
}

export async function uploadPage(id: string, page: number) {
  const [upload] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(eq(table.id, id));

  if (!upload || !officeTypes.includes(upload.mimeType)) {
    return undefined;
  }

  return draw(upload.content, upload.mimeType, page);
}

export async function uploadThumbnail(id: string) {
  const [upload] = await db
    .select({ thumbnail: table.thumbnail })
    .from(table)
    .where(eq(table.id, id));

  if (upload?.thumbnail) {
    return upload.thumbnail;
  }

  const page = await uploadPage(id, 0);

  if (!page) {
    return undefined;
  }

  const thumbnail = await new Bun.Image(page)
    .resize(THUMBNAIL_SIDE, THUMBNAIL_SIDE, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png()
    .bytes();

  await db.update(table).set({ thumbnail }).where(eq(table.id, id));

  return thumbnail;
}
