function parseSaved(value) {
  return typeof value === 'string' ? JSON.parse(value) : null;
}

function writeSaved(value) {
  return JSON.stringify(value) ?? 'null';
}

const RETRY_MS = 300;

function createStore(call, follow) {
  const known = new Map();
  const saving = new Map();
  const stale = new Set();
  const watchers = new Map();

  const read = async (key) => (await call('store.get', { key })) ?? null;

  const readAgain = async (key) => {
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));

    return read(key);
  };

  const show = (key, value) => {
    if (known.get(key) === value) {
      return;
    }

    known.set(key, value);
    watchers.get(key)?.forEach((run) => run(parseSaved(value)));
  };

  const refresh = async (key) => {
    const value = saving.has(key)
      ? undefined
      : await read(key)
          .catch(() => readAgain(key))
          .catch(() => undefined);

    if (saving.has(key)) {
      stale.add(key);
    } else if (value !== undefined) {
      show(key, value);
    }
  };

  const changed = (key) => {
    if (watchers.has(key)) {
      refresh(key).catch(() => undefined);
    }
  };

  const save = async (key, run) => {
    saving.set(key, (saving.get(key) ?? 0) + 1);

    try {
      return await run();
    } catch (error) {
      stale.add(key);
      throw error;
    } finally {
      const left = saving.get(key) - 1;

      if (left > 0) {
        saving.set(key, left);
      } else {
        saving.delete(key);

        if (stale.delete(key)) {
          changed(key);
        }
      }
    }
  };

  const update = async (key, change) => {
    let base =
      watchers.has(key) && known.has(key) ? known.get(key) : await read(key);

    for (;;) {
      const before = parseSaved(base);
      const after = change(before);
      const value = writeSaved(after === undefined ? before : after);

      show(key, value);

      const reply = await call('store.swap', { base, key, value });

      if (!reply || reply.saved) {
        return parseSaved(value);
      }

      base = reply.value;
    }
  };

  const watch = (key, run) => {
    const running = watchers.get(key) ?? new Set();

    if (running.size > 0 && known.has(key)) {
      run(parseSaved(known.get(key)));
    } else {
      known.delete(key);
      follow();
      void refresh(key);
    }

    watchers.set(key, running.add(run));

    return () => {
      running.delete(run);

      if (running.size === 0 && watchers.get(key) === running) {
        watchers.delete(key);
      }
    };
  };

  return {
    changed: (key) =>
      (key === undefined ? [...watchers.keys()] : [key]).forEach(changed),
    store: {
      delete: (key) =>
        save(String(key), async () => {
          show(String(key), null);
          await call('store.delete', { key: String(key) });
        }),
      get: async (key) => parseSaved(await read(String(key))),
      set: (key, value) =>
        save(String(key), async () => {
          show(String(key), writeSaved(value));
          await call('store.set', {
            key: String(key),
            value: writeSaved(value),
          });
        }),
      update: (key, change) =>
        save(String(key), () => update(String(key), change)),
      watch: (key, run) => watch(String(key), run),
    },
  };
}
