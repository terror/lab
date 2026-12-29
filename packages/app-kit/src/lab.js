function createLab(call, send, store, messageLength) {
  return {
    ask: (prompt) => call('ask', { prompt: String(prompt) }),
    send: (text) =>
      send({ type: 'send', text: String(text).slice(0, messageLength) }),
    store,
    weather: (options) => call('weather', options),
  };
}
