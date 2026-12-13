// The portable builder prepends the version and the exact public shell asset URLs.
const prefix = 'montrack-shell-';
const cacheName = prefix + shellVersion;
const index = new URL('./index.html', self.registration.scope).href;
const start = new URL('./', self.registration.scope).href;
const assets = new Set(shellFiles.map((path) => new URL(path, start).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      await Promise.all([...assets].map(async (url) => {
        const response = await fetch(url === index ? start : url, { cache: 'reload', redirect: 'error' });
        const type = response.headers.get('content-type') ?? '';
        const html = type.includes('text/html');
        // An access or sign-in page must never replace the MonTrack shell.
        if (!response.ok || (url === index ? !html || !(await response.clone().text()).includes('id="workspace"') : html)) {
          throw new Error('MonTrack could not download its offline files.');
        }
        await cache.put(url, response);
      }));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const navigation = request.mode === 'navigate' && (path === start || path === index);
  if (!navigation && !assets.has(request.url)) return;
  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch (error) {
      const cache = await caches.open(cacheName);
      const response = await cache.match(navigation ? index : request.url);
      if (response) return response;
      throw error;
    }
  })());
});
