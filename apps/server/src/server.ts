import app from './app';
import { sealOAuthTokens } from './auth';
import { startConnectors } from './connections';
import { resealSecrets } from './credentials';
import { env } from './env';
import { initSentry } from './instrument';
import { backfillAll, startPipelines } from './pipelines';
import { closeLabHarness, openLabHarness } from './runtime';
import { startScheduler } from './scheduler';

initSentry();

await openLabHarness();

startPipelines();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void closeLabHarness()
      .catch(console.error)
      .finally(() => process.exit());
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
