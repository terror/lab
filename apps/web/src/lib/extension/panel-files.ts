import type { PanelFiles } from '@lab/protocol/extension';

type Receive = (added: PanelFiles) => void;

let receivers: readonly Receive[] = [];

let waiting: readonly PanelFiles[] = [];

function deliver() {
  const receive = receivers.at(-1);

  if (receive) {
    const added = waiting;

    waiting = [];

    added.forEach(receive);
  }
}

export function addPanelFiles(added: PanelFiles) {
  waiting = [...waiting, added];

  deliver();
}

export function panelFilesWait() {
  return waiting.length > 0;
}

export function receivePanelFiles(receive: Receive) {
  receivers = [...receivers, receive];

  deliver();

  return () => {
    receivers = receivers.filter((other) => other !== receive);
  };
}
