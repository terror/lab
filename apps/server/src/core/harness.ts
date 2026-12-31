import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId, Harness } from '@earendil-works/pi-durable';

const installed: { harness?: Harness } = {};

export function harness() {
  if (!installed.harness) {
    throw new Error('The harness is not open yet.');
  }

  return installed.harness;
}

export async function abortChats(
  ids: readonly ConversationId[],
  { except }: { except?: ConversationId } = {}
) {
  for (const id of ids) {
    if (id !== except) {
      const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

      await conversation?.abort(BACKGROUND_CONTEXT);
    }
  }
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
