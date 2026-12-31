import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId, Harness } from '@earendil-works/pi-durable';

const installed: { harness?: Harness } = {};

export function harness() {
  if (!installed.harness) {
    throw new Error('The harness is not open yet.');
  }

  return installed.harness;
}

async function abortChat(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);
}

export async function abortChats(
  ids: readonly ConversationId[],
  { except }: { except?: ConversationId } = {}
) {
  const failures = new Array<unknown>();

  for (const id of ids) {
    if (id !== except) {
      await abortChat(id).catch((error: unknown) => failures.push(error));
    }
  }

  if (failures.length > 0) {
    throw new AggregateError(failures, 'Some chats couldn’t be stopped');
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
