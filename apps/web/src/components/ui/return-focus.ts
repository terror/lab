import * as React from 'react';

type Handlers = {
  onBlur?: React.FocusEventHandler<HTMLDivElement>;
  onCloseAutoFocus?: (event: Event) => void;
  onOpenAutoFocus?: (event: Event) => void;
};

export function useReturnFocus({
  onBlur,
  onCloseAutoFocus,
  onOpenAutoFocus,
}: Handlers) {
  const opener = React.useRef<Element>(null);

  return {
    onBlur: (event: React.FocusEvent<HTMLDivElement>) => {
      onBlur?.(event);

      if (event.relatedTarget && !opener.current?.isConnected) {
        opener.current = event.relatedTarget;
      }
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);

      const target = opener.current;

      if (
        event.defaultPrevented ||
        document.activeElement !== document.body ||
        !(target instanceof HTMLElement) ||
        target === document.body ||
        !target.isConnected
      ) {
        return;
      }

      event.preventDefault();
      target.focus();
    },
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement;
      onOpenAutoFocus?.(event);
    },
  };
}
