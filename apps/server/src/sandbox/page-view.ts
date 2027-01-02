import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { z } from 'zod';

import type { Computer } from './chat-computer';
import { run } from './commands';
import viewing from './page-browser.cjs' with { type: 'text' };
import setup from './page-view-setup.sh' with { type: 'text' };
import { quoted } from './provider';

const MISSING = 4;

const VIEW_MS = 50_000;

const INSTALL_MS = 240_000;

const viewed = z.object({
  documents: z.array(z.object({ path: z.string(), url: z.string() })),
  frames: z.array(z.object({ text: z.string(), url: z.string() })),
  picture: z.string(),
  title: z.string(),
});

export type ViewedPage = z.infer<typeof viewed>;

function folderFor(url: string) {
  const name = createHash('sha256').update(url).digest('hex').slice(0, 8);

  return posix.join('pages', name);
}

export async function viewPage(
  computer: Computer,
  url: string
): Promise<ViewedPage | undefined> {
  const view = `node -e ${quoted(viewing)} -- ${quoted(url)} ${quoted(folderFor(url))}`;

  const { exitCode, output } = await run(
    computer,
    `${setup}
${view}
code=$?
if [ "$code" = ${MISSING} ]; then
  lab_install_browser >/dev/null 2>&1 || exit ${MISSING}
  ${view}
  code=$?
fi
exit "$code"`,
    { timeoutMs: 2 * VIEW_MS + INSTALL_MS }
  );

  const found = /^page=([\w+/=]+)$/m.exec(output)?.[1];

  if (exitCode !== 0 || !found) {
    return undefined;
  }

  return viewed.parse(JSON.parse(Buffer.from(found, 'base64').toString()));
}
