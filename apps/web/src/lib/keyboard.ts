const SMALLEST_KEYBOARD = 120;

const PUT_AWAY = 24;

const SLIDE = { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const TEXT_FIELDS =
  'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';

const byTouch = () => window.matchMedia('(pointer: coarse)').matches;

function show(height: number | undefined) {
  const root = document.documentElement;

  if (height === undefined) {
    delete root.dataset.keyboard;
    root.style.removeProperty('--visible-height');

    return;
  }

  root.dataset.keyboard = 'open';
  root.style.setProperty('--visible-height', `${height}px`);
}

function fit(height: number | undefined) {
  const lists = [
    ...document.querySelectorAll<HTMLElement>('[data-keeps-end]'),
  ].map((list) => ({ end: list.scrollTop + list.clientHeight, list }));

  show(height);

  for (const { end, list } of lists) {
    list.scrollTop = end - list.clientHeight;
  }
}

function keyboardSlide() {
  let shown: number | undefined;
  let land: (() => void) | undefined;

  return (height: number | undefined) => {
    if (height === shown) {
      return false;
    }

    land?.();

    const previous = shown;
    const opening = previous === undefined;

    const parts = [
      ...document.querySelectorAll<HTMLElement>('[data-lifts]'),
    ].map((part) => ({ from: part.getBoundingClientRect().top, part }));

    fit(height);
    shown = height;

    const moved = parts
      .map(({ from, part }) => ({
        by: part.getBoundingClientRect().top - from,
        part,
      }))
      .filter(({ by }) => Math.abs(by) >= 1);

    if (
      moved.length === 0 ||
      document.activeElement?.closest('[role="dialog"]') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }

    if (opening) {
      fit(previous);
    }

    const slides = moved.map(({ by, part }) =>
      part.animate(
        opening
          ? { transform: ['none', `translateY(${by}px)`] }
          : { transform: [`translateY(${-by}px)`, 'none'] },
        { ...SLIDE, fill: 'both' }
      )
    );

    land = () => {
      land = undefined;

      for (const slide of slides) {
        slide.cancel();
      }

      if (opening) {
        fit(height);
      }
    };

    slides[0]?.addEventListener('finish', () => land?.());

    return true;
  };
}

function watchFocus({
  onLeave,
  onReturn,
}: {
  onLeave: () => void;
  onReturn: () => void;
}) {
  document.addEventListener('focusout', ({ relatedTarget }) => {
    if (byTouch() && !relatedTarget) {
      onLeave();
    }
  });

  document.addEventListener('focusin', ({ target }) => {
    if (
      !byTouch() ||
      !(target instanceof HTMLElement) ||
      !target.matches(TEXT_FIELDS)
    ) {
      return;
    }

    onReturn();

    if (document.documentElement.dataset.keyboard === 'open') {
      return;
    }

    target.style.opacity = '0';

    requestAnimationFrame(() =>
      requestAnimationFrame(() => target.style.removeProperty('opacity'))
    );
  });
}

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

  const tallest = new Map<number, number>();

  const fullHeight = () => {
    const { clientHeight, clientWidth } = root;

    if (!byTouch()) {
      return clientHeight;
    }

    const height = Math.max(tallest.get(clientWidth) ?? 0, clientHeight);

    tallest.set(clientWidth, height);

    return height;
  };

  const covered = () =>
    viewport.scale < 1.01 && fullHeight() - viewport.height > SMALLEST_KEYBOARD;

  const slide = keyboardSlide();

  fullHeight();

  const follow = () => {
    if (!covered()) {
      slide(undefined);

      return;
    }

    if (!slide(viewport.height)) {
      document.activeElement?.scrollIntoView({ block: 'nearest' });
    }

    window.scrollTo(0, 0);
  };

  viewport.addEventListener('resize', follow);

  viewport.addEventListener('scroll', () => {
    if (covered() && viewport.offsetTop > 0) {
      window.scrollTo(0, 0);
    }
  });

  watchPutAway();
  watchFocus({ onLeave: () => slide(undefined), onReturn: follow });

  document.addEventListener('visibilitychange', () => {
    const { activeElement } = document;

    if (
      document.visibilityState === 'hidden' &&
      byTouch() &&
      activeElement instanceof HTMLElement
    ) {
      activeElement.blur();
    }
  });
}
