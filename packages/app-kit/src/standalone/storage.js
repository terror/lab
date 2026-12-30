function startStorage({ messageLength }) {
  const { title } = document;

  const name = (key) => 'lab:' + title + ':' + key;

  const stored = {
    'store.delete': ({ key }) => localStorage.removeItem(name(key)),
    'store.get': ({ key }) => localStorage.getItem(name(key)),
    'store.set': ({ key, value }) => localStorage.setItem(name(key), value),
    'store.swap': ({ key, value }) => localStorage.setItem(name(key), value),
  };

  const call = async (method, args) => {
    if (!stored[method]) {
      throw new Error('This part of the app only works in Lab.');
    }

    return stored[method](args);
  };

  const { store } = createStore(call, () => undefined);
  const { source } = createSources(call, () => undefined);

  window.lab = createLab(
    call,
    () => undefined,
    { source, store },
    messageLength
  );
}
