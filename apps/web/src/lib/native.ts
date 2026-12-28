type NativeEvents = {
  'lab:command': CustomEvent<string>;
  'lab:computer': CustomEvent<string>;
  'lab:download': CustomEvent<string>;
  'lab:notification': CustomEvent<string>;
  'lab:permission': CustomEvent<string>;
  'lab:signed-in': CustomEvent<string>;
};

declare global {
  interface Navigator {
    standalone?: boolean;
  }

  interface Window {
    labDesktop?: {
      invoke: (
        command: string,
        args?: Record<string, unknown>
      ) => Promise<unknown>;
    };
  }

  interface WindowEventMap extends NativeEvents {}
}

export function inDesktopApp() {
  return window.labDesktop !== undefined;
}

export function inHomeScreenApp() {
  return navigator.standalone === true && navigator.maxTouchPoints > 0;
}

export function onNative(
  type: keyof NativeEvents,
  listener: (detail: string) => void
) {
  const handle = ({ detail }: CustomEvent<string>) => listener(detail);

  window.addEventListener(type, handle);

  return () => window.removeEventListener(type, handle);
}
