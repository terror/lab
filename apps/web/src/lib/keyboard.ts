import { isFree } from './feel/swipe';

const SMALLEST_KEYBOARD = 120;

const PUT_AWAY = 24;

const PEEK = 64;

const STILL_MS = 100;

const SLIDE = { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const TEXT_FIELDS =
  'textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';

const began = { x: 0, y: 0 };

const byTouch = () => window.matchMedia('(pointer: coarse)').matches;

export function openWithoutKeyboard(event: Event) {
  if (byTouch() && event.currentTarget instanceof HTMLElement) {
    event.preventDefault();
    event.currentTarget.focus();
  }
}

function hasText(target: EventTarget | null) {
  return (
    (target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement) &&
    target === document.activeElement &&
    target.value !== ''
  );
}

function holdPage(event: TouchEvent) {
  const { cancelable, target, touches } = event;
  const [touch] = touches;

  if (!touch || touches.length > 1 || !cancelable || hasText(target)) {
    return;
  }

  const down = touch.clientY - began.y;

  if (
    Math.abs(down) > Math.abs(touch.clientX - began.x) &&
    isFree(target, document.documentElement, down > 0 ? 'down' : 'up')
  ) {
    event.preventDefault();
  }
}

function show(height: number | undefined) {
  const root = document.documentElement;

  if (height === undefined) {
    delete root.dataset.keyboard;
    root.style.removeProperty('--visible-height');
    document.removeEventListener('touchmove', holdPage);

    return;
  }

  root.dataset.keyboard = 'open';
  root.style.setProperty('--visible-height', `${height}px`);
  document.addEventListener('touchmove', holdPage, { passive: false });
}

function pinned(list: HTMLElement) {
  if (list.scrollTop === 0) {
    return list.scrollHeight > list.clientHeight;
  }

  const anchor = list.querySelector('[data-scroll-anchor="true"]');

  if (!anchor?.parentElement) {
    return false;
  }

  const { paddingTop } = getComputedStyle(anchor.parentElement);

  const peek =
    anchor.getBoundingClientRect().top - list.getBoundingClientRect().top;

  return Math.abs(peek - parseFloat(paddingTop) - PEEK) < 1;
}

function lists() {
  return [...document.querySelectorAll<HTMLElement>('[data-keeps-end]')];
}

function fit(height: number | undefined) {
  const following = lists()
    .filter((list) => !pinned(list))
    .map((list) => ({ end: list.scrollTop + list.clientHeight, list }));

  show(height);

  for (const { end, list } of following) {
    list.scrollTop = end - list.clientHeight;
  }
}

function play(element: Element, frames: PropertyIndexedKeyframes) {
  return element.animate(frames, { ...SLIDE, fill: 'both' });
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

    const still = lists()
      .filter(pinned)
      .map((list) => ({ from: list.clientHeight, list }));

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

    const clipped = still.map(({ from, list }) => ({
      by: Math.abs(from - list.clientHeight),
      list,
    }));

    if (opening) {
      fit(previous);
    }

    const slides = [
      ...moved.map(({ by, part }) =>
        play(part, {
          transform: opening
            ? ['none', `translateY(${by}px)`]
            : [`translateY(${-by}px)`, 'none'],
        })
      ),
      ...clipped.map(({ by, list }) => {
        const covered = `inset(0 0 ${by}px)`;

        return play(list, {
          clipPath: opening ? ['inset(0)', covered] : [covered, 'inset(0)'],
        });
      }),
    ];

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
  document.addEventListener(
    'touchstart',
    ({ touches: [touch] }) => {
      if (touch) {
        Object.assign(began, { x: touch.clientX, y: touch.clientY });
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

      const down = touch.clientY - began.y;

      if (down > PUT_AWAY && down > Math.abs(touch.clientX - began.x)) {
        activeElement.blur();
      }
    },
    { passive: true }
  );
}

function putBackWhenStill(moved: () => boolean) {
  let dragged = false;
  let touching = false;
  let still: ReturnType<typeof setTimeout> | undefined;

  const putBack = () => {
    if (moved()) {
      window.scrollTo(0, 0);
    }
  };

  const wait = () => {
    clearTimeout(still);

    still = setTimeout(() => {
      if (!touching) {
        dragged = false;
        putBack();
      }
    }, STILL_MS);
  };

  document.addEventListener(
    'touchmove',
    () => {
      dragged = true;
      touching = true;
    },
    { passive: true }
  );

  for (const type of ['touchend', 'touchcancel'] as const) {
    document.addEventListener(type, ({ touches }) => {
      touching = touches.length > 0;
      wait();
    });
  }

  return () => (dragged ? wait() : putBack());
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

  viewport.addEventListener(
    'scroll',
    putBackWhenStill(() => covered() && viewport.offsetTop > 0)
  );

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
