const PAGE = '/offline.html';

async function store() {
  const cache = await caches.open('offline');

  await cache.add(new Request(PAGE, { cache: 'reload' }));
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

  if (request.mode === 'navigate' && request.destination === 'document') {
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
