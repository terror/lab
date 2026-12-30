import { report } from './report';

export function takeTurns(limit: number) {
  const waiting = new Array<() => void>();

  let free = limit;

  return async <T>(task: () => Promise<T>) => {
    if (free > 0) {
      free -= 1;
    } else {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }

    try {
      return await task();
    } finally {
      const next = waiting.shift();

      if (next) {
        next();
      } else {
        free += 1;
      }
    }
  };
}

const lines = new Map<string, Promise<unknown>>();

export async function inOrder<T>(key: string, task: () => Promise<T>) {
  const next = (lines.get(key) ?? Promise.resolve()).then(task, task);

  lines.set(key, next);

  try {
    return await next;
  } finally {
    if (lines.get(key) === next) {
      lines.delete(key);
    }
  }
}

export function serial() {
  let pending = Promise.resolve();

  return {
    flush: () => pending,
    run: (task: () => Promise<void>) => {
      pending = pending.then(() => task().catch(report));
    },
  };
}

export function every(
  ms: number,
  task: () => Promise<void>,
  { immediately = false } = {}
) {
  let current: Promise<void> | undefined;

  const run = () => {
    current ??= task()
      .catch(report)
      .finally(() => {
        current = undefined;
      });
  };

  const timer = setInterval(run, ms);

  if (immediately) {
    run();
  }

  return async () => {
    clearInterval(timer);

    await current;
  };
}
