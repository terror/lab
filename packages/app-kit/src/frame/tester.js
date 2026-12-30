const TEST_WAIT_MS = 1500;

const TEST_POLL_MS = 50;

const TEST_LAST_MS = 200;

const TEST_NAMES = 8;

const TEST_CONTROLS =
  'a,button,input,label,select,summary,textarea,[onclick],[role],[tabindex]';

const TEST_FIELDS =
  'input:not([type=button],[type=reset],[type=submit]),select,textarea,[contenteditable]';

function plain(text) {
  return spaced(String(text ?? '')).toLowerCase();
}

function namesOf(element) {
  return [
    element.getAttribute('aria-label'),
    ...[...(element.labels ?? [])].map((label) => label.innerText),
    element.innerText,
    element.matches('input[type=button],input[type=reset],input[type=submit]')
      ? element.value
      : '',
    ...['placeholder', 'title', 'alt', 'name', 'id'].map((name) =>
      element.getAttribute(name)
    ),
  ]
    .map((name) => spaced(name ?? ''))
    .filter(Boolean);
}

function visible(selector) {
  return [...document.body.querySelectorAll(selector)].filter((element) =>
    element.checkVisibility()
  );
}

function findNamed(selector, name) {
  const wanted = plain(name);

  const named = visible(selector).map((element) => ({
    element,
    names: namesOf(element).map(plain),
  }));

  return (
    named.find(({ names }) => names.includes(wanted)) ??
    named.find(({ names }) => names.some((one) => one.includes(wanted)))
  )?.element;
}

function findClickable(name) {
  return (
    findNamed(TEST_CONTROLS, name) ??
    visible('*').findLast(
      (element) => plain(element.textContent) === plain(name)
    )
  );
}

function shownNames(selector) {
  const names = visible(selector).flatMap(
    (element) => namesOf(element)[0] ?? []
  );

  return names.length > 0
    ? 'It shows ' +
        [...new Set(names)]
          .slice(0, TEST_NAMES)
          .map((name) => '“' + name.slice(0, 40) + '”')
          .join(', ') +
        '.'
    : 'It shows none.';
}

function isOnScreen(text, typed) {
  return [
    document.body.innerText,
    ...visible('input,select,textarea').flatMap((field) =>
      typed.has(field) ? [] : field.value
    ),
  ].some((shown) => plain(shown).includes(plain(text)));
}

async function waitFor(find) {
  const until = performance.now() + TEST_WAIT_MS;

  for (;;) {
    const found = find();

    if (found || performance.now() > until) {
      return found;
    }

    await new Promise((resolve) => {
      setTimeout(resolve, TEST_POLL_MS);
    });
  }
}

function press(element) {
  const box = element.getBoundingClientRect();

  const place = {
    bubbles: true,
    button: 0,
    cancelable: true,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
    composed: true,
    isPrimary: true,
    view: window,
  };

  element.dispatchEvent(new PointerEvent('pointerdown', place));
  element.dispatchEvent(new MouseEvent('mousedown', place));
  element.dispatchEvent(new PointerEvent('pointerup', place));
  element.dispatchEvent(new MouseEvent('mouseup', place));
  element.dispatchEvent(new MouseEvent('click', place));
}

function fill(field, text) {
  if (field.localName === 'select') {
    const option = [...field.options].find((one) =>
      [one.label, one.value].some((name) => plain(name) === plain(text))
    );

    if (!option) {
      return false;
    }

    field.value = option.value;
  } else if (field.isContentEditable) {
    field.textContent = text;
  } else {
    field.value = text;
  }

  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));

  return field.isContentEditable || text === '' || field.value !== '';
}

function hitKey(field, key) {
  const target = field?.isConnected ? field : document.body;
  const options = { bubbles: true, cancelable: true, code: key, key };

  const free = target.dispatchEvent(new KeyboardEvent('keydown', options));

  if (free && key === 'Enter' && target.localName === 'input') {
    target.form?.requestSubmit();
  }

  target.dispatchEvent(new KeyboardEvent('keyup', options));
}

function createActions() {
  const typed = new Set();
  let field;

  return {
    click: async ({ target }) => {
      const element = await waitFor(() => findClickable(target));

      if (!element) {
        return 'nothing to click is called that. ' + shownNames(TEST_CONTROLS);
      }

      if (element.matches(':disabled')) {
        return 'it is disabled.';
      }

      press(element);

      return undefined;
    },
    gone: async ({ target }) =>
      (await waitFor(() => !isOnScreen(target, typed)))
        ? undefined
        : 'it is still on the screen.',
    press: async ({ target }) => {
      hitKey(field, target);
    },
    see: async ({ target }) =>
      (await waitFor(() => isOnScreen(target, typed)))
        ? undefined
        : 'it is not on the screen.',
    type: async ({ target, text = '' }) => {
      field = await waitFor(() => findNamed(TEST_FIELDS, target));

      if (!field) {
        return 'no field is called that. ' + shownNames(TEST_FIELDS);
      }

      typed.add(field);

      return fill(field, text) ? undefined : 'it does not take “' + text + '”.';
    },
  };
}

async function startTest(steps) {
  const actions = createActions();

  for (const [index, step] of steps.entries()) {
    const problem = await actions[step.do](step);

    if (problem) {
      return (
        'Step ' +
        (index + 1) +
        ' of the test, ' +
        step.do +
        ' “' +
        step.target +
        '”: ' +
        problem
      );
    }
  }

  await new Promise((resolve) => {
    setTimeout(resolve, TEST_LAST_MS);
  });

  return '';
}
