import type { Harness } from '@earendil-works/pi-durable';

const installed: { harness?: Harness } = {};

export function harness() {
  if (!installed.harness) {
    throw new Error('The harness is not open yet.');
  }

  return installed.harness;
}

export function installHarness(opened: Harness) {
  installed.harness = opened;
}
