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

const READABLE = 16;

function keepFromZooming({ pointerType, target }) {
  if (pointerType !== 'touch' || !(target instanceof Element)) {
    return;
  }

  const field = target.closest('label')?.control ?? target;

  if (
    field.matches('input, select, textarea') &&
    parseFloat(getComputedStyle(field).fontSize) < READABLE
  ) {
    field.style.setProperty('font-size', `${READABLE}px`, 'important');
  }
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

  const follow = () => send({ type: 'watch' });

  const { changed, store } = createStore(call, follow);
  const sources = createSources(call, follow);

  const setPicking = createPicker(
    (part) => send({ ...part, type: 'picked' }),
    labelLength
  );

  const handlers = {
    grabbable: () => startGrabber(send),
    picking: ({ on }) => setPicking(on),
    reply: ({ error, id, value }) => {
      const reply = calls.get(id);

      if (!reply) {
        return;
      }

      calls.delete(id);

      if (typeof error === 'string') {
        reply.reject(new Error(error));
      } else {
        reply.resolve(value);
      }
    },
    saved: ({ key }) => {
      changed(key);
      sources.changed(key);
    },
    test: ({ steps }) =>
      startTest(steps).then((problem) => send({ type: 'tested', problem })),
    theme: ({ theme }) => {
      document.getElementById('lab-theme').textContent = theme;
      dispatchEvent(new Event('themechange'));
    },
  };

  addEventListener('message', ({ data, source }) => {
    if (source === parent && data && Object.hasOwn(handlers, data.type)) {
      handlers[data.type](data);
    }
  });

  window.lab = createLab(
    call,
    send,
    { source: sources.source, store },
    messageLength
  );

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

  addEventListener('pointerdown', keepFromZooming, true);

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
