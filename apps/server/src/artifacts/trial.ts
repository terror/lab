import type { ConversationId } from '@earendil-works/pi-durable';
import type { AppTrial, TryApp } from '@lab/harness';

import { isWatched } from '../chats/event-streams';
import { onAbort } from '../http/live-stream';

const TRIAL_MS = 5000;

type Report = Omit<AppTrial, 'tries'>;

const waiting = new Map<string, (report: Report) => void>();

const failures = new Map<string, number>();

function trialKey(
  conversationId: ConversationId,
  artifactId: string,
  version: number
) {
  return `${conversationId}/${artifactId}/${version}`;
}

export function reportTrial(
  conversationId: ConversationId,
  artifactId: string,
  version: number,
  report: Report
) {
  waiting.get(trialKey(conversationId, artifactId, version))?.(report);
}

export const tryApp: TryApp = async (
  { artifactId, conversationId, version },
  signal
) => {
  if (!isWatched(conversationId)) {
    return undefined;
  }

  const key = trialKey(conversationId, artifactId, version);

  const report = await new Promise<Report | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), TRIAL_MS);

    waiting.set(key, (arrived) => {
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

  const app = `${conversationId}/${artifactId}`;
  const failed = report.blank || report.errors.length > 0;
  const tries = failed ? (failures.get(app) ?? 0) + 1 : 0;

  if (failed) {
    failures.set(app, tries);
  } else {
    failures.delete(app);
  }

  return { ...report, tries };
};
