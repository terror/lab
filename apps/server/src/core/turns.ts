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
