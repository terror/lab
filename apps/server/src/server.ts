import { sealOAuthTokens } from './account/auth';
import { admitEveryone } from './account/memberships';
import { setupLink } from './account/passwords';
import app from './app';
import { startBackups } from './backups/service';
import { startConnectors } from './connectors/connections';
import { warnOfHalfClients } from './connectors/services';
import { resealSecrets } from './core/credentials';
import { harness } from './core/harness';
import { initSentry } from './core/instrument';
import { report } from './core/report';
import { env } from './env';
import { restoreLocal } from './models/models';
import { startRemovals } from './people/removal';
import { backfillAll, startPipelines } from './pipelines';
import { startNotifier } from './push/notifier';
import { exitOnFailure, listen, openLabHarness, shutDown } from './runtime';
import { startGateway } from './sandbox/active-provider';
import { startScheduler } from './schedules/scheduler';

const CONNECTORS_MS = 5_000;

initSentry();
warnOfHalfClients();

await admitEveryone().catch(report);

await openLabHarness();

await restoreLocal().catch(report);

void exitOnFailure(harness().closed, (code) => process.exit(code));

startPipelines();
await startGateway().catch(report);

const stopConnectors = await startConnectors(CONNECTORS_MS);

harness().resume();

const jobs = [
  stopConnectors,
  startBackups(),
  startNotifier(),
  startScheduler(),
  startRemovals(),
];

if (import.meta.main) {
  const server = listen(env.LAB_HOST, app.fetch);

  console.log(`Started server: ${server.url.href}`);

  const setup = await setupLink();

  if (setup) {
    console.log(`Open this link to set up Lab: ${setup}`);
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void shutDown(server, jobs)
        .catch(report)
        .finally(() => process.exit());
    });
  }
}

backfillAll();
void resealSecrets().catch(report);
void sealOAuthTokens().catch(report);
