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

self.addEventListener('install', (event) => event.waitUntil(store()));

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.mode === 'navigate' && request.destination === 'document') {
    event.respondWith(open(request));
  }
});
