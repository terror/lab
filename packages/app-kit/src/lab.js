function createLab(call, send, { source, store }, messageLength) {
  return {
    ask: (prompt) => call('ask', { prompt: String(prompt) }),
    holidays: (options) => call('holidays', options),
    rates: (options) => call('rates', options),
    send: (text) =>
      send({ type: 'send', text: String(text).slice(0, messageLength) }),
    source,
    store,
    weather: (options) => call('weather', options),
  };
}
