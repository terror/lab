const SMALLEST_KEYBOARD = 120;

export function watchKeyboard() {
  const viewport = window.visualViewport;
  const root = document.documentElement;

  if (!viewport) {
    return;
  }

  const covered = () =>
    viewport.scale < 1.01 &&
    root.clientHeight - viewport.height > SMALLEST_KEYBOARD;

  viewport.addEventListener('resize', () => {
    if (!covered()) {
      delete root.dataset.keyboard;
      root.style.removeProperty('--visible-height');

      return;
    }

    root.dataset.keyboard = 'open';
    root.style.setProperty('--visible-height', `${viewport.height}px`);
    document.activeElement?.scrollIntoView({ block: 'nearest' });
    window.scrollTo(0, 0);
  });

  viewport.addEventListener('scroll', () => {
    if (covered() && viewport.offsetTop > 0) {
      window.scrollTo(0, 0);
    }
  });

  document.addEventListener('visibilitychange', () => {
    const { activeElement } = document;

    if (
      document.visibilityState === 'hidden' &&
      window.matchMedia('(pointer: coarse)').matches &&
      activeElement instanceof HTMLElement
    ) {
      activeElement.blur();
    }
  });
}
