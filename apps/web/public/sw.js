const PAGE = '/offline.html';

const SESSION = '/api/auth/get-session';

const OPENING_MS = 10_000;

const SLOW_MS = 300;

const unreachable = [502, 503, 504];

const limits = { assets: 400, data: 100, shell: 1 };

const kept = [
  /^\/api\/auth\/get-session$/,
  /^\/api\/preferences$/,
  /^\/api(\/w\/[1-9]\d{0,8})?\/(dictation|models|projects)$/,
  /^\/api(\/w\/[1-9]\d{0,8})?\/conversations(\/people|\/shared|\/\d+(\/view)?)?$/,
];

const clearing = [
  /^DELETE \/api(\/w\/[1-9]\d{0,8})?\/(conversations|projects)\/\d+$/,
  /^POST \/api\/auth\/sign-out$/,
  /^POST \/api(\/w\/[1-9]\d{0,8})?\/conversations\/\d+\/leave$/,
];

const closing = {
  403: /^\/api\/w\/\d+\//,
  404: /^\/api\/w\/\d+\/(?=(conversations(\/people|\/shared)?|dictation|models|projects)(\?|$))/,
};

const losses = new Map();

const openings = new Map();

let era = 0;

function eraOf(key) {
  const [workspace] = /^\/api\/w\/\d+\//.exec(key) ?? [];

  return `${era} ${losses.get(workspace) ?? 0}`;
}

async function store() {
  const cache = await caches.open('offline');

  await cache.add(new Request(PAGE, { cache: 'reload' }));
}

function placeOf({ destination, method, mode, url }) {
  const { origin, pathname, search } = new URL(url);

  if (method !== 'GET' || origin !== self.location.origin) {
    return undefined;
  }

  if (mode === 'navigate') {
    return destination === 'document' &&
      !/^\/(api|frame)\/|\.\w+$/.test(pathname)
      ? { key: '/', name: 'shell' }
      : undefined;
  }

  if (pathname.startsWith('/assets/')) {
    return { key: pathname, name: 'assets' };
  }

  return kept.some((path) => path.test(pathname))
    ? { key: pathname + search, name: 'data' }
    : undefined;
}

async function copyOf({ key, name }) {
  const cache = await caches.open(name);

  return cache.match(key, { ignoreVary: true });
}

async function keep({ key, name }, response, at) {
  const cache = await caches.open(name);

  if (at !== eraOf(key)) {
    return;
  }

  await cache.put(key, response);

  if (name === 'data' && at !== eraOf(key)) {
    await cache.delete(key);

    return;
  }

  const keys = await cache.keys();

  await Promise.all(
    keys.slice(0, -limits[name]).map((old) => cache.delete(old))
  );
}

async function forget() {
  era += 1;

  await caches.delete('data');
}

async function forgetWorkspace(path) {
  losses.set(path, (losses.get(path) ?? 0) + 1);

  const cache = await caches.open('data');

  const keys = await cache.keys();

  await Promise.all(
    keys
      .filter(({ url }) => new URL(url).pathname.startsWith(path))
      .map((key) => cache.delete(key))
  );
}

async function userIn(response) {
  const session = await response?.json();

  return session?.user?.id;
}

async function checkUser(response, at) {
  const [user, last] = await Promise.all([
    userIn(response),
    copyOf({ key: SESSION, name: 'data' }).then(userIn),
  ]);

  if (user && (!last || last === user)) {
    return at;
  }

  const current = at === eraOf(SESSION);

  const forgotten = forget();

  const next = eraOf(SESSION);

  await forgotten;

  return user && current ? next : undefined;
}

async function settle(place, response, at) {
  if ([401, 403, 404].includes(response.status)) {
    const cache = await caches.open(place.name);

    await cache.delete(place.key);

    const [closed] = closing[response.status]?.exec(place.key) ?? [];

    if (closed) {
      await forgetWorkspace(closed);
    }

    return;
  }

  if (!response.ok || response.redirected) {
    return;
  }

  if (place.key !== SESSION) {
    await keep(place, response, at);

    return;
  }

  if (at === eraOf(SESSION)) {
    await keep(place, response, await checkUser(response.clone(), at));
  }
}

function openingOf({ clientId, request, resultingClientId }) {
  if (request.mode === 'navigate') {
    const opening = { at: Date.now(), id: resultingClientId, late: 0 };

    openings.set(resultingClientId, opening);

    return request.cache === 'default' ? opening : undefined;
  }

  const opening = openings.get(clientId);

  if (opening && Date.now() - opening.at > OPENING_MS) {
    openings.delete(clientId);

    return undefined;
  }

  return opening;
}

async function copySoon(place, { slow }) {
  if (!slow) {
    await new Promise((resolve) => {
      setTimeout(resolve, SLOW_MS);
    });
  }

  return copyOf(place);
}

async function catchUp(opening, settled) {
  opening.late += 1;

  await settled;

  opening.late -= 1;

  if (opening.late > 0) {
    return;
  }

  openings.delete(opening.id);

  const page = await self.clients.get(opening.id);

  page?.postMessage({ fresh: true }, []);
}

async function reach(request) {
  const response = await fetch(request);

  if (unreachable.includes(response.status)) {
    throw new TypeError(`The host answered ${response.status}`);
  }

  return response;
}

async function answer(event, place) {
  const at = eraOf(place.key);
  const opening = openingOf(event);
  const live = reach(event.request);

  const settled = live
    .then((response) => settle(place, response.clone(), at))
    .catch(() => undefined);

  event.waitUntil(settled);

  try {
    const copy =
      opening &&
      (await Promise.race([
        live.then(() => undefined),
        copySoon(place, opening),
      ]));

    if (!copy) {
      return await live;
    }

    opening.slow = true;

    if (place.name === 'data') {
      event.waitUntil(catchUp(opening, settled));
    }

    return copy;
  } catch (error) {
    const copy =
      (await copyOf(place)) ??
      (place.name === 'shell' ? await caches.match(PAGE) : undefined);

    if (copy) {
      return copy;
    }

    throw error;
  }
}

async function load(event, place) {
  const copy = await copyOf(place);

  if (copy) {
    return copy;
  }

  const response = await fetch(event.request);

  event.waitUntil(settle(place, response.clone(), eraOf(place.key)));

  return response;
}

async function open(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const page = await caches.match(PAGE);

    if (page) {
      return page;
    }

    throw error;
  }
}

async function clear(request) {
  const response = await fetch(request);

  if (response.ok) {
    await forget();
  }

  return response;
}

function clears({ method, url }) {
  const { pathname } = new URL(url);

  return clearing.some((path) => path.test(`${method} ${pathname}`));
}

async function show({ badge, body, id, title }) {
  await Promise.all([
    self.registration.showNotification(title, {
      body,
      data: id,
      icon: '/icon-192.png',
      tag: `lab-${id}`,
    }),
    self.navigator.setAppBadge?.(badge),
  ]);
}

async function openChat(id) {
  const [page] = await self.clients.matchAll({
    includeUncontrolled: true,
    type: 'window',
  });

  if (!page) {
    await self.clients.openWindow(`/c/${id}`);

    return;
  }

  page.postMessage({ chat: id }, []);

  await page.focus();
}

self.addEventListener('install', (event) => event.waitUntil(store()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const place = placeOf(request);

  if (place) {
    event.respondWith(
      place.name === 'assets' ? load(event, place) : answer(event, place)
    );
  } else if (clears(request)) {
    event.respondWith(clear(request));
  } else if (
    request.mode === 'navigate' &&
    request.destination === 'document'
  ) {
    event.respondWith(open(request));
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil(show(event.data.json()));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openChat(event.notification.data));
});
