import type { PanelFiles } from '@lab/protocol/extension';
import { useEffect, useEffectEvent, useState, useTransition } from 'react';

import { useReadsPages } from './access';
import { type Capture, onCapture } from './capture';
import {
  Blocked,
  allowPages,
  readOpenPage,
  readsPages,
  takeScreenshot,
} from './page';
import { readCapture } from './read-capture';

type Problem = { address: string; allow?: () => void; text: string };

export function useAdding(
  address: string,
  onAdd: ((added: PanelFiles) => void) | undefined
) {
  const allowed = useReadsPages();

  const [problem, setProblem] = useState<Problem>();
  const [reading, startReading] = useTransition();

  const add = (
    read: Promise<PanelFiles>,
    refused?: (reason: unknown) => Promise<Problem | undefined>
  ) => {
    startReading(async () => {
      try {
        onAdd?.(await read);
        setProblem(undefined);
      } catch (error) {
        setProblem(
          (await refused?.(error)) ?? {
            address,
            text: error instanceof Error ? error.message : String(error),
          }
        );
      }
    });
  };

  const addCapture = useEffectEvent((capture: Capture) => {
    add(readCapture(capture), async (reason) =>
      reason instanceof Blocked && !(await readsPages())
        ? {
            address,
            allow: () => add(allowPages().then(() => readCapture(capture))),
            text: 'Lab needs your permission to open this.',
          }
        : undefined
    );
  });

  const ready = onAdd !== undefined;

  useEffect(
    () => (ready ? onCapture((capture) => addCapture(capture)) : undefined),
    [ready]
  );

  return {
    addPage: () => add(readOpenPage(allowed)),
    addScreenshot: () => add(takeScreenshot(allowed)),
    problem: problem?.address === address ? problem : undefined,
    reading,
  };
}
