const PATH_STEPS = 4;

const MARK =
  'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:2px solid var(--spark-blue);border-radius:4px;background:color-mix(in srgb,var(--spark-blue) 12%,transparent)';

const PICKING =
  '*{cursor:crosshair!important}:disabled{pointer-events:none!important}';

const kinds = {
  a: 'a link',
  button: 'a button',
  canvas: 'a chart',
  img: 'an image',
  input: 'a field',
  select: 'a menu',
  svg: 'a picture',
  textarea: 'a field',
};

function spaced(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function labelOf(element, length) {
  const text = [
    element.innerText,
    ...['aria-label', 'alt', 'placeholder', 'title'].map((name) =>
      element.getAttribute(name)
    ),
  ]
    .map((value) => spaced(value || ''))
    .find(Boolean);

  return text
    ? '“' + (text.length > length ? text.slice(0, length) + '…' : text) + '”'
    : kinds[element.localName] || 'an area';
}

function pathOf(element) {
  const steps = [];

  for (
    let step = element;
    step && step !== document.body && steps.length < PATH_STEPS;
    step = step.parentElement
  ) {
    steps.unshift(
      step.localName +
        (step.id && '#' + step.id) +
        [...step.classList].map((name) => '.' + name).join('')
    );
  }

  return steps.join(' > ');
}

function htmlOf(element) {
  const copy = element.cloneNode(true);

  [copy, ...copy.querySelectorAll('svg')]
    .filter((node) => node.localName === 'svg')
    .forEach((picture) => picture.replaceChildren());

  return spaced(copy.outerHTML);
}

function partAt({ target }) {
  const element = target instanceof Element ? target : document.body;

  return element.closest('svg') || element;
}

function createPicker(pick, labelLength) {
  let mark;
  let style;

  const stop = () => {
    mark?.remove();
    style?.remove();
    mark = undefined;
    style = undefined;
  };

  const start = () => {
    stop();

    mark = document.createElement('div');
    mark.style.cssText = MARK;
    mark.hidden = true;

    style = document.createElement('style');
    style.textContent = PICKING;

    document.documentElement.append(style, mark);
  };

  const point = (event) => {
    const { height, left, top, width } = partAt(event).getBoundingClientRect();

    mark.hidden = false;

    Object.assign(mark.style, {
      height: height + 'px',
      left: left + 'px',
      top: top + 'px',
      width: width + 'px',
    });
  };

  const actions = {
    click: (event) => {
      const part = partAt(event);

      stop();

      pick({
        html: htmlOf(part),
        label: labelOf(part, labelLength),
        path: pathOf(part),
      });
    },
    mousedown: undefined,
    mouseup: undefined,
    pointerdown: point,
    pointermove: point,
    pointerup: undefined,
  };

  Object.entries(actions).forEach(([type, action]) =>
    addEventListener(
      type,
      (event) => {
        if (!mark) {
          return;
        }

        event.stopImmediatePropagation();

        if (type === 'click' || type === 'mousedown') {
          event.preventDefault();
        }

        action?.(event);
      },
      true
    )
  );

  return (on) => (on ? start() : stop());
}
