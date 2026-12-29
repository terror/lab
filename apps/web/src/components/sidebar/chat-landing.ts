type Destination =
  | { element: HTMLElement; kind: 'row' }
  | { kind: 'listed' }
  | { kind: 'waiting' };

type Landing = {
  closed: boolean;
  destination: Destination;
  id: number;
  left: boolean;
  origin: HTMLElement;
  project: number | null;
};

let landing: Landing | undefined;

export function land(id: number, origin: HTMLElement, project: number | null) {
  landing = {
    closed: false,
    destination: { kind: 'waiting' },
    id,
    left: false,
    origin,
    project,
  };
}

function projectRow(id: number | null) {
  return document.querySelector<HTMLElement>(`[data-project-row="${id}"]`);
}

function settle() {
  if (!landing?.closed || !landing.left) {
    return false;
  }

  const { destination, project } = landing;

  if (destination.kind === 'waiting') {
    return false;
  }

  const target =
    destination.kind === 'row' ? destination.element : projectRow(project);

  target?.focus();
  landing = undefined;

  return true;
}

export function landed(id: number) {
  setTimeout(() => {
    if (landing?.id === id && landing.destination.kind === 'waiting') {
      landing.destination = { kind: 'listed' };
      settle();
    }
  });
}

export function arrive(id: number, element: HTMLElement | null | undefined) {
  if (element && landing?.id === id && landing.origin !== element) {
    landing.destination = { element, kind: 'row' };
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
