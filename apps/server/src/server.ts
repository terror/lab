import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';

import app from './app';
import { sealOAuthTokens } from './auth';
import { startConnectors } from './connections';
import { resealSecrets } from './credentials';
import { db } from './db';
import { env } from './env';
import { harness } from './harness';
import { initSentry } from './instrument';
import { backfillAll, startPipelines } from './pipelines';
import { openLabHarness } from './runtime';
import { startScheduler } from './scheduler';

initSentry();

await openLabHarness();

startPipelines();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void Promise.allSettled([
      harness().close(BACKGROUND_CONTEXT),
      db.$client.close(),
    ]).finally(() => process.exit());
  });
}

backfillAll();
startScheduler();
void resealSecrets().catch(console.error);
void sealOAuthTokens().catch(console.error);
void startConnectors().catch(console.error);

export default {
  hostname: env.LAB_HOST,
  fetch: app.fetch,
};
