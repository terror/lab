import type { Details } from '@lab/host';

export type Command = Details['menu.picked'];

const listeners = new Set<(command: Command) => void>();

export function sendCommand(command: Command) {
  listeners.forEach((listener) => listener(command));
}

export function onCommand(listener: (command: Command) => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
