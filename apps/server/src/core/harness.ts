import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Harness } from '@earendil-works/pi-durable';

const installed: { harness?: Harness } = {};

export function harness() {
  if (!installed.harness) {
    throw new Error('The harness is not open yet.');
  }

  return installed.harness;
}

export async function harnessClosed() {
  try {
    await harness().commit(() => undefined, BACKGROUND_CONTEXT);

    return false;
  } catch {
    return true;
  }
}

export function installHarness(opened: Harness) {
  installed.harness = opened;
}
