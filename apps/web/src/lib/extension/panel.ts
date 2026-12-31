import {
  type LabPlace,
  type PanelFiles,
  isExtension,
  panelFilesSchema,
} from '@lab/protocol/extension';

function panelOrigin() {
  const [parent] = window.location.ancestorOrigins ?? [];

  return parent !== undefined && isExtension(parent) ? parent : undefined;
}

export function inPanel() {
  return panelOrigin() !== undefined;
}

export function onPanelFiles(listener: (added: PanelFiles) => void) {
  const onMessage = ({ data, origin, source }: MessageEvent<unknown>) => {
    if (origin !== panelOrigin() || source !== window.parent) {
      return;
    }

    const { data: added } = panelFilesSchema.safeParse(data);

    if (added) {
      listener(added);
    }
  };

  window.addEventListener('message', onMessage);

  return () => window.removeEventListener('message', onMessage);
}

export function tellPanel(place: LabPlace) {
  const origin = panelOrigin();

  if (origin !== undefined) {
    window.parent.postMessage(place, origin);
  }
}
