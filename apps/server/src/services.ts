import type { Extension } from '@earendil-works/pi-durable';
import { installExtension } from '@lab/harness';
import type { ToolName } from '@lab/protocol/details';

import { registry } from './core/registry';
import { inOrder } from './core/turns';
import { extensions } from './extensions';
import { imagesAvailable } from './images/service';
import { placesAvailable } from './places/service';
import { searchAvailable } from './web/service';

type Service = {
  available: () => Promise<boolean>;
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

const names = new Set<string>(services.flatMap(({ tools }) => tools));

const dependent = extensions.filter(({ tools }) =>
  tools?.some(({ name }) => names.has(name))
);

async function ready(candidates: readonly Extension[]): Promise<Extension[]> {
  const missing = await Promise.all(
    services.map(async ({ available, tools }) =>
      (await available()) ? [] : tools
    )
  );

  const hidden = new Set<string>(missing.flat());

  return candidates.map((extension) => ({
    ...extension,
    tools: extension.tools?.filter(({ name }) => !hidden.has(name)),
  }));
}

export function readyExtensions() {
  return ready(extensions);
}

export function refreshTools() {
  return inOrder('tools', async () => {
    for (const extension of await ready(dependent)) {
      installExtension(registry, extension);
    }
  });
}
