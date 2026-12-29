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
