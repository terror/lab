function send(message) {
  parent.postMessage(message, '*');
}

function report(problem) {
  send({ type: 'error', message: String(problem) });
}

function startBridge({ messageLength }) {
  delete window.RTCPeerConnection;
  delete window.webkitRTCPeerConnection;

  const calls = new Map();
  let called = 0;

  const call = (method, args) =>
    new Promise((resolve, reject) => {
      called += 1;
      calls.set(called, { reject, resolve });
      send({ args, id: called, method, type: 'call' });
    });

  const { changed, store } = createStore(call, () => send({ type: 'watch' }));

  addEventListener('message', (event) => {
    const reply =
      event.source === parent &&
      event.data &&
      event.data.type === 'reply' &&
      calls.get(event.data.id);

    if (event.source === parent && event.data && event.data.type === 'theme') {
      document.getElementById('lab-theme').textContent = event.data.theme;
      dispatchEvent(new Event('themechange'));
    }

    if (event.source === parent && event.data && event.data.type === 'saved') {
      changed(event.data.key);
    }

    if (reply) {
      calls.delete(event.data.id);

      if (typeof event.data.error === 'string') {
        reply.reject(new Error(event.data.error));
      } else {
        reply.resolve(event.data.value);
      }
    }
  });

  window.lab = createLab(call, send, store, messageLength);

  const size = () =>
    send({
      type: 'size',
      height: Math.ceil(
        document.documentElement.getBoundingClientRect().height
      ),
    });

  new ResizeObserver(size).observe(document.documentElement);

  addEventListener('load', size);
  addEventListener('error', (event) => report(event.message));
  addEventListener('unhandledrejection', (event) => report(event.reason));
  addEventListener('securitypolicyviolation', (event) =>
    report('Blocked ' + event.effectiveDirective + ' ' + event.blockedURI)
  );
}
