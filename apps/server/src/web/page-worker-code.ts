import { fileURLToPath } from 'node:url';

export function pageWorkerCode() {
  const { stderr, stdout, success } = Bun.spawnSync([
    process.execPath,
    'build',
    fileURLToPath(new URL('./page-worker.ts', import.meta.url)),
    '--minify',
    '--target=bun',
  ]);

  if (!success) {
    throw new Error(stderr.toString());
  }

  return stdout.toString();
}
