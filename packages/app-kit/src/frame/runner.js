const LOADED_MS = 200;

function tell(frame, message) {
  frame.contentWindow.postMessage(message, '*');
}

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

  const fromLab = {
    grabbable: () => tell(frames[shown], { type: 'grabbable' }),
    picking: ({ on }) => {
      picking = on === true;
      tell(frames[shown], { on: picking, type: 'picking' });
    },
    render: ({ html, keep, run, scripts: allowed, title }) => {
      if (typeof html !== 'string') {
        return;
      }

      const scripts = allowed !== false;
      const next = 1 - shown;
      const frame = frames[next];

      pending = next;
      held = false;

      states[next] = { broke: false, keep: keep === true, run, scripts };

      calls.forEach((call, id) => {
        if (call.frame === frame) {
          calls.delete(id);
        }
      });

      frame.title = typeof title === 'string' ? title : '';

      frame.setAttribute(
        'sandbox',
        scripts ? 'allow-scripts allow-forms' : 'allow-forms'
      );

      frame.srcdoc = prefetch + (scripts ? bridge : '') + html;
    },
    reply: ({ error, id, value }) => {
      const call = calls.get(id);

      if (call) {
        calls.delete(id);
        tell(call.frame, { error, id: call.id, type: 'reply', value });
      }
    },
    saved: ({ key }) =>
      frames.forEach((frame) => tell(frame, { key, type: 'saved' })),
    test: ({ steps }) => tell(frames[shown], { steps, type: 'test' }),
    theme: ({ theme }) => {
      if (typeof theme === 'string') {
        frames.forEach((frame) => tell(frame, { theme, type: 'theme' }));
      }
    },
    title: ({ title }) => {
      if (typeof title === 'string') {
        frames.forEach((frame) => {
          frame.title = title;
        });
      }
    },
  };

  const fromApp = {
    call: ({ args, id, method }, index) => {
      if (typeof method !== 'string' || !Number.isInteger(id)) {
        return;
      }

      called += 1;
      calls.set(called, { frame: frames[index], id });

      port.postMessage({
        active: navigator.userActivation.isActive,
        args,
        id: called,
        method,
        type: 'call',
      });
    },
    error: ({ broke, message }, index) => {
      if (typeof message !== 'string') {
        return;
      }

      if (index === pending && broke === true) {
        states[index].broke = true;
      }

      port.postMessage({
        type: 'error',
        message: message.slice(0, errorLength),
        run: states[index].run,
      });
    },
    grab: ({ free, left, phase, top, touch, x, y }, index) => {
      if (
        index === shown &&
        ['cancel', 'drop', 'move', 'start'].includes(phase) &&
        [left, top, x, y].every(Number.isFinite)
      ) {
        port.postMessage({
          type: 'grab',
          free: free === true,
          left,
          phase,
          top,
          touch: touch === true,
          x,
          y,
        });
      }
    },
    loaded: (_, index) => loaded(index),
    open: ({ url }, index) => {
      if (
        typeof url === 'string' &&
        index === shown &&
        navigator.userActivation.isActive
      ) {
        port.postMessage({ type: 'open', url: url.slice(0, messageLength) });
      }
    },
    picked: ({ html, label, path }, index) => {
      if (
        picking &&
        index === shown &&
        navigator.userActivation.isActive &&
        [html, label, path].every((value) => typeof value === 'string')
      ) {
        picking = false;

        port.postMessage({
          type: 'picked',
          html: html.slice(0, partLength),
          label: label.slice(0, partLength),
          path: path.slice(0, partLength),
        });
      }
    },
    send: ({ text }) => {
      if (typeof text === 'string' && navigator.userActivation.isActive) {
        port.postMessage({ type: 'send', text: text.slice(0, messageLength) });
      }
    },
    settled: ({ blank }, index) => {
      if (typeof blank !== 'boolean') {
        return;
      }

      port.postMessage({ type: 'settled', blank, run: states[index].run });

      if (held && index === pending) {
        pending = -1;
        held = false;
        drop(index);
      }
    },
    size: ({ height }, index) => {
      if (Number.isFinite(height) && index === shown) {
        port.postMessage({
          type: 'size',
          height: Math.min(Math.max(height, 0), 10000),
        });
      }
    },
    tested: ({ problem }) => {
      if (typeof problem === 'string') {
        port.postMessage({
          type: 'tested',
          problem: problem.slice(0, errorLength),
        });
      }
    },
    watch: () => port.postMessage({ type: 'watch' }),
  };

  const connect = (opened) => {
    port = opened;

    port.addEventListener('message', ({ data }) => {
      if (!data) {
        return;
      }

      if (typeof data.dark === 'boolean') {
        document.documentElement.style.colorScheme = data.dark
          ? 'dark'
          : 'light';
      }

      if (Object.hasOwn(fromLab, data.type)) {
        fromLab[data.type](data);
      }
    });

    port.start();
    port.postMessage({ type: 'ready' });
  };

  addEventListener('message', ({ data, ports, source }) => {
    if (!data) {
      return;
    }

    if (!port) {
      if (source === parent && data.type === 'lab:connect' && ports[0]) {
        connect(ports[0]);
      }

      return;
    }

    const index = [shown, pending].find(
      (each) => each >= 0 && frames[each].contentWindow === source
    );

    if (index !== undefined && Object.hasOwn(fromApp, data.type)) {
      fromApp[data.type](data, index);
    }
  });
}
