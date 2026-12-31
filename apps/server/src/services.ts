import type { HiddenTools } from '@lab/harness';
import type { ToolName } from '@lab/protocol/details';

import { report } from './core/report';
import { FIRST_WORKSPACE, workspaceOf } from './core/workspaces';
import { imagesAvailable } from './images/service';
import { placesAvailable } from './places/service';
import { searchAvailable } from './web/service';

type Service = {
  available: (workspaceId: number) => Promise<boolean>;
  tools: readonly ToolName[];
};

const services: readonly Service[] = [
  { available: imagesAvailable, tools: ['image_generate'] },
  {
    available: placesAvailable,
    tools: ['directions', 'location_ask', 'map_show', 'place_search'],
  },
  { available: searchAvailable, tools: ['web_search'] },
];

async function unavailable(workspaceId: number) {
  const hidden = await Promise.all(
    services.map(async ({ available, tools }) =>
      (await available(workspaceId)) ? [] : tools
    )
  );

  return new Set<string>(hidden.flat());
}

export async function readServiceKeys() {
  await unavailable(FIRST_WORKSPACE);
}

export const hiddenTools: HiddenTools = async (conversationId, whenUnsure) => {
  try {
    return await unavailable(await workspaceOf(conversationId));
  } catch (error) {
    if (whenUnsure === 'throw') {
      throw error;
    }

    report(error);

    return new Set();
  }
};
