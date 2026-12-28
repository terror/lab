function createLab(call, send, messageLength) {
  return {
    ask: (prompt) => call('ask', { prompt: String(prompt) }),
    send: (text) =>
      send({ type: 'send', text: String(text).slice(0, messageLength) }),
    store: {
      delete: async (key) => {
        await call('store.delete', { key: String(key) });
      },
      get: async (key) => {
        const value = await call('store.get', { key: String(key) });

        return typeof value === 'string' ? JSON.parse(value) : null;
      },
      set: async (key, value) => {
        await call('store.set', {
          key: String(key),
          value: JSON.stringify(value) ?? 'null',
        });
      },
    },
  };
}
