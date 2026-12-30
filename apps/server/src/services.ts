import type { Extension } from '@earendil-works/pi-durable';
import { installExtension } from '@lab/harness';
import type { ToolName } from '@lab/protocol/details';

import { registry } from './core/registry';
import { extensions } from './extensions';
import { imagesAvailable } from './images/service';
import { placesAvailable } from './places/service';
import { webAvailable } from './web/service';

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
  { available: webAvailable, tools: ['web_fetch', 'web_search'] },
];

const names = new Set<string>(services.flatMap(({ tools }) => tools));

const dependent = new Set(
  extensions
    .filter((extension) => extension.tools?.some(({ name }) => names.has(name)))
    .map(({ name }) => name)
);

export async function readyExtensions(): Promise<Extension[]> {
  const missing = await Promise.all(
    services.map(async ({ available, tools }) =>
      (await available()) ? [] : tools
    )
  );

  const hidden = new Set<string>(missing.flat());

  return extensions.map((extension) =>
    dependent.has(extension.name)
      ? {
          ...extension,
          tools: extension.tools?.filter(({ name }) => !hidden.has(name)),
        }
      : extension
  );
}

export async function refreshTools() {
  const ready = await readyExtensions();

  for (const extension of ready.filter(({ name }) => dependent.has(name))) {
    installExtension(registry, extension);
  }
}
