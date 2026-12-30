const LOADED_MS = 200;

function startRunner({
  bridge,
  errorLength,
  messageLength,
  partLength,
  prefetch,
}) {
  const frames = [document.getElementById('a'), document.getElementById('b')];
  let shown = 0;
  let pending = -1;
  let held = false;
  let picking = false;
  let port;

  const states = frames.map(() => ({ broke: false, keep: false }));

  const calls = new Map();
  let called = 0;

  const show = (index) => {
    frames.forEach((frame, other) =>
      frame.classList.toggle('pending', other !== index)
    );
  };

  const drop = (index) => frames[index].removeAttribute('srcdoc');

  const loaded = (index) => {
    if (index !== pending || held) {
      return;
    }

    if (
      states[index].broke &&
      states[index].keep &&
      states[shown].keep &&
      !states[shown].broke
    ) {
      held = true;
      port.postMessage({ type: 'held', run: states[index].run });
      return;
    }

    shown = index;
    pending = -1;
    show(index);
    drop(1 - index);
    port.postMessage({ type: 'shown' });
  };

  frames.forEach((frame, index) => {
    frame.addEventListener('load', () => {
      const state = states[index];

      setTimeout(
        () => {
          if (state === states[index]) {
            loaded(index);
          }
        },
        state.scripts ? LOADED_MS : 0
      );
    });
  });

  const current = (source) =>
    [shown, pending].some(
      (index) => index >= 0 && frames[index].contentWindow === source
    );

  addEventListener('message', (event) => {
    const data = event.data;

    if (
      !port &&
      event.source === parent &&
      data &&
      data.type === 'lab:connect' &&
      event.ports[0]
    ) {
      port = event.ports[0];

      port.addEventListener('message', ({ data: message }) => {
        if (message && typeof message.dark === 'boolean') {
          document.documentElement.style.colorScheme = message.dark
            ? 'dark'
            : 'light';
        }

        if (
          message &&
          message.type === 'render' &&
          typeof message.html === 'string'
        ) {
          const scripts = message.scripts !== false;
          const next = 1 - shown;

          pending = next;
          held = false;

          states[next] = {
            broke: false,
            keep: message.keep === true,
            run: message.run,
            scripts,
          };

          calls.forEach((call, id) => {
            if (call.source === frames[next].contentWindow) {
              calls.delete(id);
            }
          });

          frames[next].title =
            typeof message.title === 'string' ? message.title : '';

          frames[next].setAttribute(
            'sandbox',
            scripts ? 'allow-scripts allow-forms' : 'allow-forms'
          );

          frames[next].srcdoc =
            prefetch + (scripts ? bridge : '') + message.html;
        }

        if (
          message &&
          message.type === 'title' &&
          typeof message.title === 'string'
        ) {
          frames.forEach((frame) => {
            frame.title = message.title;
          });
        }

        if (
          message &&
          message.type === 'theme' &&
          typeof message.theme === 'string'
        ) {
          frames.forEach((frame) =>
            frame.contentWindow.postMessage(
              { theme: message.theme, type: 'theme' },
              '*'
            )
          );
        }

        if (message && message.type === 'picking') {
          picking = message.on === true;

          frames[shown].contentWindow.postMessage(
            { on: picking, type: 'picking' },
            '*'
          );
        }

        if (message && message.type === 'grabbable') {
          frames[shown].contentWindow.postMessage({ type: 'grabbable' }, '*');
        }

        if (message && message.type === 'test') {
          frames[shown].contentWindow.postMessage(
            { steps: message.steps, type: 'test' },
            '*'
          );
        }

        if (message && message.type === 'saved') {
          frames.forEach((frame) =>
            frame.contentWindow.postMessage(
              { key: message.key, type: 'saved' },
              '*'
            )
          );
        }

        const call =
          message && message.type === 'reply' && calls.get(message.id);

        if (call) {
          calls.delete(message.id);

          call.source.postMessage(
            {
              error: message.error,
              id: call.id,
              type: 'reply',
              value: message.value,
            },
            '*'
          );
        }
      });

      port.start();
      port.postMessage({ type: 'ready' });
      return;
    }

    if (!port || !current(event.source) || !data) {
      return;
    }

    if (data.type === 'size' && Number.isFinite(data.height)) {
      if (event.source === frames[shown].contentWindow) {
        port.postMessage({
          type: 'size',
          height: Math.min(Math.max(data.height, 0), 10000),
        });
      }
    }

    const index = frames.findIndex(
      (frame) => frame.contentWindow === event.source
    );

    if (data.type === 'loaded') {
      loaded(index);
    }

    if (data.type === 'error' && typeof data.message === 'string') {
      if (index === pending && data.broke === true) {
        states[index].broke = true;
      }

      port.postMessage({
        type: 'error',
        message: data.message.slice(0, errorLength),
        run: states[index].run,
      });
    }

    if (data.type === 'settled' && typeof data.blank === 'boolean') {
      port.postMessage({
        type: 'settled',
        blank: data.blank,
        run: states[index].run,
      });

      if (held && index === pending) {
        pending = -1;
        held = false;
        drop(index);
      }
    }

    if (
      data.type === 'picked' &&
      picking &&
      event.source === frames[shown].contentWindow &&
      navigator.userActivation.isActive &&
      [data.html, data.label, data.path].every(
        (value) => typeof value === 'string'
      )
    ) {
      picking = false;

      port.postMessage({
        type: 'picked',
        html: data.html.slice(0, partLength),
        label: data.label.slice(0, partLength),
        path: data.path.slice(0, partLength),
      });
    }

    if (
      data.type === 'grab' &&
      event.source === frames[shown].contentWindow &&
      ['cancel', 'drop', 'move', 'start'].includes(data.phase) &&
      [data.left, data.top, data.x, data.y].every(Number.isFinite)
    ) {
      port.postMessage({
        type: 'grab',
        free: data.free === true,
        left: data.left,
        phase: data.phase,
        top: data.top,
        touch: data.touch === true,
        x: data.x,
        y: data.y,
      });
    }

    if (data.type === 'tested' && typeof data.problem === 'string') {
      port.postMessage({
        type: 'tested',
        problem: data.problem.slice(0, errorLength),
      });
    }

    if (data.type === 'watch') {
      port.postMessage({ type: 'watch' });
    }

    if (
      data.type === 'send' &&
      typeof data.text === 'string' &&
      navigator.userActivation.isActive
    ) {
      port.postMessage({
        type: 'send',
        text: data.text.slice(0, messageLength),
      });
    }

    if (
      data.type === 'open' &&
      typeof data.url === 'string' &&
      event.source === frames[shown].contentWindow &&
      navigator.userActivation.isActive
    ) {
      port.postMessage({ type: 'open', url: data.url.slice(0, messageLength) });
    }

    if (
      data.type === 'call' &&
      typeof data.method === 'string' &&
      Number.isInteger(data.id)
    ) {
      called += 1;
      calls.set(called, { id: data.id, source: event.source });

      port.postMessage({
        active: navigator.userActivation.isActive,
        args: data.args,
        id: called,
        method: data.method,
        type: 'call',
      });
    }
  });
}
