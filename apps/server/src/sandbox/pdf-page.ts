import { posix } from 'node:path';

import { type Where, computerFor } from './chat-computer';
import { run } from './commands';
import { MAX_SAVE_BYTES, readFile } from './files';
import setup from './pdf-page-setup.sh' with { type: 'text' };
import drawing from './pdf-page.py' with { type: 'text' };
import { quoted } from './provider';

const pageFailures = new Map([
  [3, 'the computer has no Python'],
  [4, 'PyMuPDF could not be installed'],
  [5, 'the PDF needs a password'],
]);

export async function renderPage(
  where: Where,
  {
    page,
    path,
    signal,
  }: { page: number; path: string; signal: AbortSignal | undefined }
): Promise<{ content: Uint8Array; pages: number } | { reason: string }> {
  const computer = await computerFor(where);

  if (computer.mac) {
    return { reason: "PDF pages can't be drawn on the user's Mac" };
  }

  const target = `/tmp/lab-${crypto.randomUUID()}.png`;

  try {
    const { exitCode, output } = await run(
      computer,
      `${setup}
python3 -c ${quoted(drawing)} ${quoted(posix.normalize(path))} ${page} ${quoted(target)}`,
      { signal }
    );

    if (exitCode !== 0) {
      return {
        reason: pageFailures.get(exitCode) ?? 'the PDF could not be opened',
      };
    }

    const pages = Number(/^pages=(\d+)$/m.exec(output)?.[1]);

    if (page > pages) {
      return { reason: `the last page is ${pages}` };
    }

    const content = await readFile(computer, target, MAX_SAVE_BYTES);

    if (!content) {
      return { reason: 'the PDF could not be opened' };
    }

    return { content, pages };
  } finally {
    await computer.provider.remove(computer.name, target);
  }
}
