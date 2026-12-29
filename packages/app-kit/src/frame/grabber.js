const GRAB_HOLD_MS = 350;

const GRAB_START = 4;

const GRAB_SLOP = 10;

const TYPED = 'input,select,textarea,[contenteditable]';

const USED =
  TYPED +
  ',a,audio,button,canvas,label,summary,video,[draggable=true],[onclick],[role],[tabindex]';

const STILL =
  '@media (pointer: coarse){:not(' +
  TYPED +
  '){-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}}';

function isTouched(element) {
  for (let step = element; step; step = step.parentElement) {
    if (getComputedStyle(step).touchAction === 'none') {
      return true;
    }
  }

  return false;
}

function isFree(target, touch) {
  if (!(target instanceof Element) || isTouched(target)) {
    return false;
  }

  return touch
    ? !target.closest(TYPED)
    : !target.closest(USED) &&
        ['auto', 'default', 'text'].includes(getComputedStyle(target).cursor);
}

function listenFirst(type, run) {
  addEventListener(type, run, { capture: true, passive: false });
}

function startGrabber(send) {
  let pending;
  let grabbed = false;
  let used = false;
  let timer;
  let events = [];

  const report = (phase, event) =>
    send({
      type: 'grab',
      free: event.altKey || event.metaKey,
      left: event.clientX,
      phase,
      top: event.clientY,
      touch: event.pointerType === 'touch',
      x: event.screenX,
      y: event.screenY,
    });

  const drop = () => {
    clearTimeout(timer);
    pending = undefined;
    grabbed = false;
  };

  const grab = () => {
    if (events.some((event) => event.defaultPrevented)) {
      drop();
      return;
    }

    grabbed = true;
    used = true;
    getSelection()?.removeAllRanges();
    report('start', pending);
  };

  listenFirst('pointerdown', (event) => {
    const touch = event.pointerType === 'touch';

    drop();
    used = false;
    events = [event];

    if (event.isPrimary && event.button === 0 && isFree(event.target, touch)) {
      pending = event;

      if (touch) {
        timer = setTimeout(grab, GRAB_HOLD_MS);
      }
    }
  });

  ['mousedown', 'touchstart'].forEach((type) =>
    listenFirst(type, (event) => events.push(event))
  );

  listenFirst('pointermove', (event) => {
    if (!pending || event.pointerId !== pending.pointerId) {
      return;
    }

    const far = Math.hypot(
      event.screenX - pending.screenX,
      event.screenY - pending.screenY
    );

    if (!grabbed && pending.pointerType === 'touch') {
      if (far > GRAB_SLOP) {
        drop();
      }

      return;
    }

    if (!grabbed && far > GRAB_START) {
      grab();
      pending?.target.setPointerCapture(event.pointerId);
    }

    if (grabbed) {
      report('move', event);
    }
  });

  const end = (phase) => (event) => {
    if (grabbed && event.pointerId === pending.pointerId) {
      report(phase, event);
    }

    drop();
  };

  listenFirst('pointerup', end('drop'));
  listenFirst('pointercancel', end('cancel'));

  listenFirst('touchmove', (event) => {
    if (grabbed) {
      event.preventDefault();
    }
  });

  listenFirst('click', (event) => {
    if (used) {
      used = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });

  listenFirst('contextmenu', (event) => {
    if (pending?.pointerType === 'touch') {
      event.preventDefault();
    }
  });

  ['dragstart', 'selectstart'].forEach((type) =>
    listenFirst(type, (event) => {
      if (pending) {
        event.preventDefault();
      }
    })
  );

  const style = document.createElement('style');

  style.textContent = STILL;
  document.documentElement.append(style);
}
