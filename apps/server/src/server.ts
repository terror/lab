import { sealOAuthTokens } from './account/auth';
import { seatEveryone } from './account/memberships';
import { setupLink } from './account/passwords';
import app from './app';
import { startConnectors } from './connectors/connections';
import { warnOfHalfClients } from './connectors/services';
import { resealSecrets } from './core/credentials';
import { harness } from './core/harness';
import { initSentry } from './core/instrument';
import { report } from './core/report';
import { env } from './env';
import { jobs } from './jobs';
import { restoreLocal } from './models/models';
import { backfillAll, startPipelines } from './pipelines';
import { exitOnFailure, listen, openLabHarness, shutDown } from './runtime';
import { startGateway } from './sandbox/active-provider';

const CONNECTORS_MS = 5_000;

initSentry();
warnOfHalfClients();

await seatEveryone().catch(report);

await openLabHarness();

await restoreLocal().catch(report);

void exitOnFailure(harness().closed, (code) => process.exit(code));

startPipelines();
await startGateway().catch(report);

const stopConnectors = await startConnectors(CONNECTORS_MS);

harness().resume();

const stops = [stopConnectors, ...jobs.map((start) => start())];

if (import.meta.main) {
  const server = listen(env.LAB_HOST, app.fetch);

  console.log(`Started server: ${server.url.href}`);

  const setup = await setupLink();

  if (setup) {
    console.log(`Open this link to set up Lab: ${setup}`);
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void shutDown(server, stops)
        .catch(report)
        .finally(() => process.exit());
    });
  }
}

backfillAll();
void resealSecrets().catch(report);
void sealOAuthTokens().catch(report);
