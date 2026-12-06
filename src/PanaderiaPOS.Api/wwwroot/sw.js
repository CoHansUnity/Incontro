const CACHE_NAME = 'panaderia-pos-shell-v25';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/css/variables.css',
  '/css/base.css',
  '/css/layout.css',
  '/css/components.css',
  '/css/auth.css',
  '/css/superadmin.css',
  '/css/pos.css',
  '/css/pos-overlays.css',
  '/css/modal.css',
  '/js/app.js',
  '/js/api/httpClient.js',
  '/js/api/authApi.js',
  '/js/api/syncApi.js',
  '/js/api/catalogoApi.js',
  '/js/api/folioApi.js',
  '/js/api/printApi.js',
  '/js/api/corteApi.js',
  '/js/api/soporteApi.js',
  '/js/api/usuariosApi.js',
  '/js/offline/schema.js',
  '/js/offline/opfsStorage.js',
  '/js/offline/terminalStorage.js',
  '/js/offline/sqliteClient.js',
  '/js/offline/syncQueue.js',
  '/js/ui/toast.js',
  '/js/ui/uiModal.js',
  '/js/ui/authView.js',
  '/js/ui/posView.js',
  '/js/ui/adminView.js',
  '/js/ui/qrGenerator.js',
  '/js/ui/terminalesWizard.js',
  '/js/ui/terminalesSection.js',
  '/js/ui/superadminView.js',
  '/js/ui/cartManager.js',
  '/js/ui/numpadController.js',
  '/js/ui/cortesView.js',
  '/js/ui/movimientosView.js',
  '/js/ui/soporteView.js',
  '/views/login.html',
  '/views/pos.html',
  '/views/admin.html',
  '/views/superadmin.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.url.includes('/api/')) {
    return;
  }

  // Network-First with Cache Fallback so online clients always get latest HTML/CSS/JS
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      })
      .catch(() => caches.match(request))
  );
});
