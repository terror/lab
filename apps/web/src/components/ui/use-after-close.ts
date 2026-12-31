import { useRef } from 'react';

export function useAfterClose() {
  const waiting = useRef<() => void>(undefined);

  return {
    afterClose: (run: () => void) => {
      waiting.current = run;
    },
    onCloseAutoFocus: (event: Event) => {
      const run = waiting.current;

      if (run) {
        waiting.current = undefined;
        event.preventDefault();
        run();
      }
    },
  };
}
