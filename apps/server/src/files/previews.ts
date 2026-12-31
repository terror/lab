import { schema } from '@lab/db';
import { documentTypes } from '@lab/protocol/schemas';
import { eq } from 'drizzle-orm';
import { join } from 'node:path';

import { db } from '../core/db';
import { takeTurns } from '../core/turns';

const THUMBNAIL_SIDE = 512;

const TIMEOUT = 20_000;

const RETRY_MS = 10 * 60_000;

const table = schema.upload;

export const officeTypes: readonly string[] = [
  documentTypes.docx,
  documentTypes.pptx,
  documentTypes.xlsx,
];

const script = import.meta.path.endsWith('.ts')
  ? join(import.meta.dir, 'office-page.ts')
  : join(import.meta.dir, 'files/office-page.js');

type Signal = Bun.Subprocess['signalCode'];

const ZIP_SIGNATURE = 'PK\u0003\u0004';

const inTurn = takeTurns(1);

const failures = new Map<string, { at: number; signal: Signal }>();

export function extractedName(name: string) {
  return /\.(docx|pdf|pptx|xlsx)$/i.test(name) ? `${name}.txt` : name;
}

export async function isZip(file: File) {
  return (await file.slice(0, 4).text()) === ZIP_SIGNATURE;
}

function missed(signal: Signal) {
  if (signal) {
    throw new Error(`Drawing a page ended with ${signal}`);
  }

  return undefined;
}

async function draw(
  key: string,
  content: Uint8Array,
  type: string,
  page: number
) {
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

    if (code === 0) {
      return picture;
    }

    failures.set(key, { at: Date.now(), signal: child.signalCode });

    return missed(child.signalCode);
  });
}

export async function uploadPage(id: string, page: number) {
  const key = `${id}/${page}`;

  const failure = failures.get(key);

  if (failure && Date.now() - failure.at < RETRY_MS) {
    return missed(failure.signal);
  }

  const [upload] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(eq(table.id, id));

  if (!upload || !officeTypes.includes(upload.mimeType)) {
    return undefined;
  }

  return draw(key, upload.content, upload.mimeType, page);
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
