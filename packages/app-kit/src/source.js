const SOURCE_RETRY_MS = 60_000;

function createSources(call, follow) {
  const watchers = new Map();

  const source = (name, run) => {
    const key = String(name);
    const watching = watchers.get(key) ?? new Set();

    let shown = { at: null, data: null };
    let timer;
    let turn = 0;

    const refresh = async () => {
      clearTimeout(timer);
      turn += 1;

      const current = turn;

      let error = null;
      let wait = SOURCE_RETRY_MS;

      try {
        const reply = await call('source', { name: key });

        error = reply.error;
        wait = reply.wait;

        if (current === turn && reply.value !== null) {
          shown = { at: reply.at, data: JSON.parse(reply.value) };
        }
      } catch (problem) {
        error = problem.message;
      }

      if (current === turn && watching.has(refresh)) {
        timer = setTimeout(() => void refresh(), wait);
        run({ ...shown, error });
      }
    };

    watchers.set(key, watching.add(refresh));
    follow();
    void refresh();

    return () => {
      clearTimeout(timer);
      watching.delete(refresh);
    };
  };

  return {
    changed: (key) =>
      watchers.forEach((watching, name) => {
        if (key === undefined || key === 'source:' + name) {
          watching.forEach((refresh) => void refresh());
        }
      }),
    source,
  };
}
