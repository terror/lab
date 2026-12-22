import { sealOAuthTokens } from './account/auth';
import app from './app';
import { startConnectors } from './connectors/connections';
import { initSentry } from './core/instrument';
import { closeLabHarness, openLabHarness } from './core/runtime';
import { env } from './env';
import { resealSecrets } from './models/credentials';
import { startRemovals } from './people/removal';
import { backfillAll, startPipelines } from './pipelines/pipelines';
import { startScheduler } from './schedules/scheduler';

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
startRemovals();
void resealSecrets().catch(console.error);
void sealOAuthTokens().catch(console.error);
void startConnectors().catch(console.error);

export default {
  hostname: env.LAB_HOST,
  fetch: app.fetch,
};
