// Only manage assets belonging to this installation. Other games on the same
// origin have their own offline caches. Never cache room requests or invites.
const CACHE_VERSION = 30;
const scope = self.registration.scope;
const prefix = 'garden-quest:' + scope + ':';
const name = prefix + CACHE_VERSION;
const files = [
  '.',
  'index.html',
  'arena.html',
  'arena.html?local',
  'manifest.json',
  'icon_16.png',
  'icon_128.png',
  'icon_144.png',
  'icon_192.png',
  'icon_512.png',
  'fonts/fredoka-latin-700-normal.woff2',
  'fonts/nunito-latin-700-normal.woff2',
  'css/garden.css',
  'css/arena.css',
  'css/wormy.css',
  'gfx/garden.webp',
  'gfx/logo.webp',
  'gfx/menu.webp',
  'gfx/rocks.webp',
  'gfx/fruit.webp',
  'gfx/worldA.webp',
  'gfx/worldB.webp',
  'gfx/wormy.png',
  'js/main.js',
  'js/garden.js',
  'js/garden-audio.js',
  'js/garden-game.js',
  'js/garden-scene.js',
  'js/garden-worm.js',
  'js/three.min.js',
  'js/garden-3d.js',
  'js/garden-worm3d.js',
  'js/garden-world3d.js',
  'js/garden-props3d.js',
  'js/garden-lobby.js',
  'js/wormy-client.js',
  'js/wormy-common.js',
  'js/wormy-fx.js',
  'js/wormy-levels.js',
  'js/wormy-server.js',
  'js/wormy-sound.js',
];
const urls = new Set(files.map((path) => new URL(path, scope).href));
self.addEventListener('install', (event) => {
  // Activate only after all the scripts and the local 3D engine are cached.
  // Already open matches keep running, reloads get the new client.
  event.waitUntil(
    caches
      .open(name)
      .then((cache) => cache.addAll([...urls]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !urls.has(event.request.url)) return;
  event.respondWith(
    caches
      .open(name)
      .then((cache) => cache.match(event.request))
      .then((response) => response || fetch(event.request)),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(prefix) && k !== name).map((k) => caches.delete(k))),
      ),
  );
});
