import { type PhoneMessage, sharedSchema } from '@lab/client/phone';
import type { RouterHistory } from '@tanstack/react-router';
import { useEffect, useEffectEvent } from 'react';

type NativeEvents = {
  'lab:command': CustomEvent<string>;
  'lab:computer': CustomEvent<string>;
  'lab:download': CustomEvent<string>;
  'lab:notification': CustomEvent<string>;
  'lab:permission': CustomEvent<string>;
  'lab:position': CustomEvent<string>;
  'lab:shared': CustomEvent<string>;
  'lab:signed-in': CustomEvent<string>;
};

declare global {
  interface Navigator {
    standalone?: boolean;
  }

  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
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

export function inPhoneApp() {
  return window.ReactNativeWebView !== undefined;
}

export function inHomeScreenApp() {
  return navigator.standalone === true && navigator.maxTouchPoints > 0;
}

export function sharesDownloads() {
  return inPhoneApp() || inHomeScreenApp();
}

export function tellPhone(message: PhoneMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

export function usePhoneTitle(title: string) {
  useEffect(() => tellPhone({ title, type: 'title' }), [title]);
}

function samePage(from: string, to: string) {
  if (from === '/') {
    return to === '/' || to.startsWith('/c/');
  }

  return from === to && to !== '/settings';
}

export function openPagesOnPhone(router: {
  history: RouterHistory;
  load: () => Promise<void>;
}) {
  return router.history.block({
    blockerFn: ({ action, currentLocation, nextLocation }) => {
      if (
        action !== 'PUSH' ||
        samePage(currentLocation.pathname, nextLocation.pathname)
      ) {
        return false;
      }

      tellPhone({ path: nextLocation.href, type: 'open' });

      void router.load();

      return true;
    },
    enableBeforeUnload: false,
  });
}

export function onNative(
  type: keyof NativeEvents,
  listener: (detail: string) => void
) {
  const handle = ({ detail }: CustomEvent<string>) => listener(detail);

  window.addEventListener(type, handle);

  return () => window.removeEventListener(type, handle);
}

export function usePhoneShare(
  ready: boolean,
  receive: (files: File[], text: string) => void
) {
  const onShared = useEffectEvent((detail: string) => {
    const { files, text } = sharedSchema.parse(JSON.parse(detail));

    receive(
      files.map(
        ({ data, mimeType, name }) =>
          new File(
            [Uint8Array.from(atob(data), (char) => char.charCodeAt(0))],
            name,
            { type: mimeType }
          )
      ),
      text
    );
  });

  useEffect(() => {
    if (!ready) {
      return undefined;
    }

    const stop = onNative('lab:shared', (detail) => onShared(detail));

    tellPhone({ type: 'composing' });

    return stop;
  }, [ready]);
}
