import type { ConversationId } from '@earendil-works/pi-durable';
import type { AppTrial, TryApp } from '@lab/harness';

import { isWatched } from '../chats/event-streams';
import { appKey } from '../core/records';
import { onAbort } from '../http/live-stream';

const TRIAL_MS = 5000;

const TEST_MS = 20_000;

type Report = Omit<AppTrial, 'tries'>;

const waiting = new Map<string, (report: Report) => void>();

const failures = new Map<string, number>();

function trialKey(
  conversationId: ConversationId,
  artifactId: string,
  version: number
) {
  return `${appKey({ artifactId, conversationId })}/${version}`;
}

export function reportTrial(
  conversationId: ConversationId,
  artifactId: string,
  version: number,
  report: Report
) {
  waiting.get(trialKey(conversationId, artifactId, version))?.(report);
}

function hasFailed({ blank, errors }: Report) {
  return blank || errors.length > 0;
}

export const tryApp: TryApp = async (
  { artifactId, conversationId, testing, version },
  signal
) => {
  if (!isWatched(conversationId)) {
    return undefined;
  }

  const key = trialKey(conversationId, artifactId, version);

  const report = await new Promise<Report | undefined>((resolve) => {
    let shown: Report | undefined;

    const timer = setTimeout(
      () => resolve(shown),
      testing ? TEST_MS : TRIAL_MS
    );

    waiting.set(key, (arrived) => {
      if (testing && !arrived.tested && !hasFailed(arrived)) {
        shown = arrived;
        return;
      }

      clearTimeout(timer);
      resolve(arrived);
    });

    if (signal) {
      onAbort(signal, () => {
        clearTimeout(timer);
        resolve(undefined);
      });
    }
  });

  waiting.delete(key);

  if (!report) {
    return undefined;
  }

  const app = appKey({ artifactId, conversationId });
  const failed = hasFailed(report);
  const tries = failed ? (failures.get(app) ?? 0) + 1 : 0;

  if (failed) {
    failures.set(app, tries);
  } else {
    failures.delete(app);
  }

  return { ...report, tries };
};
