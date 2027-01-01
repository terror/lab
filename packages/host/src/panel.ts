import { isExtension, panelFilesSchema } from '@lab/protocol/extension';

import type { Shell } from './host';

type PanelWindow = Pick<
  Window,
  'addEventListener' | 'location' | 'parent' | 'removeEventListener'
>;

export function panelShell(target: PanelWindow): Shell | undefined {
  const [origin] = target.location.ancestorOrigins ?? [];

  if (origin === undefined || !isExtension(origin)) {
    return undefined;
  }

  return {
    abilities: ['apps.open', 'page.find', 'worker.install'],
    calls: {
      'place.show': (place) =>
        Promise.resolve(target.parent.postMessage(place, origin)),
    },
    events: {
      'files.added': (listener) => {
        const handle = ({ data, origin: from, source }: MessageEvent) => {
          const ours = from === origin && source === target.parent;

          if (ours && panelFilesSchema.safeParse(data).success) {
            listener(data);
          }
        };

        target.addEventListener('message', handle);

        return () => target.removeEventListener('message', handle);
      },
    },
  };
}
