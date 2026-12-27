import { sealOAuthTokens } from './account/auth';
import app from './app';
import { startConnectors } from './connectors/connections';
import { harness } from './core/harness';
import { initSentry } from './core/instrument';
import { report } from './core/report';
import { closeLabHarness, exitOnFailure, openLabHarness } from './core/runtime';
import { env } from './env';
import { resealSecrets } from './models/credentials';
import { startRemovals } from './people/removal';
import { backfillAll, startPipelines } from './pipelines/pipelines';
import { startNotifier } from './push/notifier';
import { startScheduler } from './schedules/scheduler';

const CONNECTORS_MS = 5_000;

initSentry();

await openLabHarness();

void exitOnFailure(harness().closed, (code) => process.exit(code));

startPipelines();

await startConnectors(CONNECTORS_MS).catch(report);

harness().resume();

const stopNotifier = startNotifier();

const stopScheduler = startScheduler();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void Promise.all([stopNotifier(), stopScheduler()])
      .then(closeLabHarness)
      .catch(report)
      .finally(() => process.exit());
  });
}

backfillAll();
startRemovals();
void resealSecrets().catch(report);
void sealOAuthTokens().catch(report);

export default {
  hostname: env.LAB_HOST,
  fetch: app.fetch,
};
