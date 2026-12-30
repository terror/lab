function send(message) {
  parent.postMessage(message, '*');
}

function report(problem, broke = false) {
  send({ type: 'error', broke, message: String(problem) });
}

const SETTLED_FRAMES = 5;

function isEmptyCanvas(canvas, drawn) {
  const { height, width } = canvas.getBoundingClientRect();

  if (width === 0 || height === 0) {
    return true;
  }

  if (!drawn.has(canvas)) {
    return false;
  }

  const empty = document.createElement('canvas');

  empty.height = canvas.height;
  empty.width = canvas.width;

  try {
    return canvas.toDataURL() === empty.toDataURL();
  } catch {
    return false;
  }
}

function isBlank(drawn) {
  const canvases = [...document.querySelectorAll('canvas')].filter((canvas) =>
    canvas.checkVisibility()
  );

  if (canvases.length > 0) {
    return canvases.every((canvas) => isEmptyCanvas(canvas, drawn));
  }

  const shown = [
    ...document.querySelectorAll('button, img, input, select, svg, video'),
  ].some((element) => element.checkVisibility());

  return !shown && document.body.innerText.trim() === '';
}

function startBridge({ labelLength, messageLength, settledMs }) {
  delete window.RTCPeerConnection;
  delete window.webkitRTCPeerConnection;

  const canvases = new WeakSet();
  const getContext = Reflect.get(HTMLCanvasElement.prototype, 'getContext');

  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const context = getContext.call(this, kind, ...rest);

    if (context && kind === '2d') {
      canvases.add(this);
    }

    return context;
  };

  const calls = new Map();
  let called = 0;

  const call = (method, args) =>
    new Promise((resolve, reject) => {
      called += 1;
      calls.set(called, { reject, resolve });
      send({ args, id: called, method, type: 'call' });
    });

  const { changed, store } = createStore(call, () => send({ type: 'watch' }));

  const setPicking = createPicker(
    (part) => send({ ...part, type: 'picked' }),
    labelLength
  );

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

    if (
      event.source === parent &&
      event.data &&
      event.data.type === 'grabbable'
    ) {
      startGrabber(send);
    }

    if (
      event.source === parent &&
      event.data &&
      event.data.type === 'picking'
    ) {
      setPicking(event.data.on);
    }

    if (event.source === parent && event.data && event.data.type === 'test') {
      void startTest(event.data.steps).then((problem) =>
        send({ type: 'tested', problem })
      );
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

  addEventListener('load', () => send({ type: 'loaded' }));
  addEventListener('load', size);
  addEventListener('load', () => {
    let frames = 0;

    const count = () => {
      frames += 1;

      if (frames < SETTLED_FRAMES) {
        requestAnimationFrame(count);
      }
    };

    requestAnimationFrame(count);

    setTimeout(
      () =>
        send({
          type: 'settled',
          blank: frames >= SETTLED_FRAMES && isBlank(canvases),
        }),
      settledMs
    );
  });

  addEventListener('click', (event) => {
    const url =
      event.target instanceof Element
        ? event.target.closest('a[href]')?.getAttribute('href')
        : undefined;

    if (url?.startsWith('https://') && !event.defaultPrevented) {
      event.preventDefault();
      send({ type: 'open', url });
    }
  });

  addEventListener('error', (event) => {
    if (!event.message.startsWith('ResizeObserver loop')) {
      report(event.message, true);
    }
  });
  addEventListener('unhandledrejection', (event) => report(event.reason, true));
  addEventListener('securitypolicyviolation', (event) =>
    report('Blocked ' + event.effectiveDirective + ' ' + event.blockedURI)
  );
}
