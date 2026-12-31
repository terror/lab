import { type LabPlace, isExtension } from '@lab/protocol/extension';

function panelOrigin() {
  const [parent] = window.location.ancestorOrigins ?? [];

  return parent !== undefined && isExtension(parent) ? parent : undefined;
}

export function inPanel() {
  return panelOrigin() !== undefined;
}

export function tellPanel(place: LabPlace) {
  const origin = panelOrigin();

  if (origin !== undefined) {
    window.parent.postMessage(place, origin);
  }
}
