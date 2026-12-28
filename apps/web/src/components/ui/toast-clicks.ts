export function keepOpenForToasts<
  T extends { preventDefault: () => void; target: EventTarget | null },
>(onInteractOutside?: (event: T) => void) {
  return (event: T) => {
    if (
      event.target instanceof Element &&
      event.target.closest('[data-sonner-toaster]')
    ) {
      event.preventDefault();
    }

    onInteractOutside?.(event);
  };
}
