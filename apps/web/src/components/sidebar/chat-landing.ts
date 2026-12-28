type Landing = {
  closed: boolean;
  id: number;
  left: boolean;
  origin: HTMLElement;
  project: number | null;
  settled: boolean;
  target?: HTMLElement;
};

let landing: Landing | undefined;

export function land(id: number, origin: HTMLElement, project: number | null) {
  landing = {
    closed: false,
    id,
    left: false,
    origin,
    project,
    settled: false,
  };
}

function projectRow(id: number | null) {
  return document.querySelector<HTMLElement>(`[data-project-row="${id}"]`);
}

function settle() {
  if (!landing?.closed || !landing.left) {
    return false;
  }

  const target =
    landing.target ?? (landing.settled ? projectRow(landing.project) : null);

  if (!target && !landing.settled) {
    return false;
  }

  target?.focus();
  landing = undefined;

  return true;
}

export function landed(id: number) {
  setTimeout(() => {
    if (landing?.id === id) {
      landing.settled = true;
      settle();
    }
  });
}

export function arrive(id: number, target: HTMLElement | null | undefined) {
  if (target && landing?.id === id && landing.origin !== target) {
    landing.target = target;
    settle();
  }
}

export function leave(origin: HTMLElement | null | undefined) {
  if (landing && landing.origin === origin) {
    landing.left = true;
    settle();
  }
}

export function close(event: Event, id: number) {
  const current = landing;

  if (!current || current.id !== id || current.closed) {
    return;
  }

  current.closed = true;

  if (settle()) {
    event.preventDefault();
  }

  const abort = new AbortController();

  const forget = () => {
    abort.abort();

    if (landing === current) {
      landing = undefined;
    }
  };

  for (const type of ['keydown', 'pointerdown']) {
    document.addEventListener(type, forget, {
      capture: true,
      signal: abort.signal,
    });
  }
}
