const SMALLEST_KEYBOARD = 120;

const PUT_AWAY = 24;

function watchPutAway() {
  const from = { x: 0, y: 0 };

  document.addEventListener(
    'touchstart',
    ({ touches: [touch] }) => {
      if (touch) {
        Object.assign(from, { x: touch.clientX, y: touch.clientY });
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    ({ target, touches: [touch] }) => {
      const { activeElement } = document;

      if (
        !touch ||
        document.documentElement.dataset.keyboard !== 'open' ||
        !(activeElement instanceof HTMLElement) ||
        (target instanceof Node && activeElement.contains(target))
      ) {
        return;
      }

      const down = touch.clientY - from.y;

      if (down > PUT_AWAY && down > Math.abs(touch.clientX - from.x)) {
        activeElement.blur();
      }
    },
    { passive: true }
  );
}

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

  watchPutAway();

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
