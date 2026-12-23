type DesktopEvents = {
  'lab:command': CustomEvent<string>;
  'lab:signed-in': CustomEvent<string>;
};

declare global {
  interface Window {
    labDesktop?: true;
  }

  interface WindowEventMap extends DesktopEvents {}
}

export function inDesktopApp() {
  return window.labDesktop === true;
}

export function onDesktop(
  type: keyof DesktopEvents,
  listener: (detail: string) => void
) {
  const handle = ({ detail }: CustomEvent<string>) => listener(detail);

  window.addEventListener(type, handle);

  return () => window.removeEventListener(type, handle);
}
