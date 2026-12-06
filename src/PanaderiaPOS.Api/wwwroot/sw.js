const CACHE_NAME = 'panaderia-pos-shell-v32';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/css/variables.css?v=32',
  '/css/base.css?v=32',
  '/css/layout.css?v=32',
  '/css/components.css?v=32',
  '/css/auth.css?v=32',
  '/css/superadmin.css?v=32',
  '/css/admin.css?v=32',
  '/css/pos.css?v=32',
  '/css/pos-overlays.css?v=32',
  '/css/modal.css?v=32',
  '/js/app.js?v=32',
  '/js/api/httpClient.js?v=32',
  '/js/api/authApi.js?v=32',
  '/js/api/syncApi.js?v=32',
  '/js/api/catalogoApi.js?v=32',
  '/js/api/folioApi.js?v=32',
  '/js/api/printApi.js?v=32',
  '/js/api/corteApi.js?v=32',
  '/js/api/clientesApi.js?v=32',
  '/js/api/soporteApi.js?v=32',
  '/js/api/usuariosApi.js?v=32',
  '/js/offline/schema.js?v=32',
  '/js/offline/opfsStorage.js?v=32',
  '/js/offline/terminalStorage.js?v=32',
  '/js/offline/sqliteClient.js?v=32',
  '/js/offline/syncQueue.js?v=32',
  '/js/ui/toast.js?v=32',
  '/js/ui/uiModal.js?v=32',
  '/js/ui/authView.js?v=32',
  '/js/ui/posView.js?v=32',
  '/js/ui/adminView.js?v=32',
  '/js/ui/clientesView.js?v=32',
  '/js/ui/dashboardCharts.js?v=32',
  '/js/ui/qrGenerator.js?v=32',
  '/js/ui/terminalesWizard.js?v=32',
  '/js/ui/terminalesSection.js?v=32',
  '/js/ui/superadminView.js?v=32',
  '/js/ui/cartManager.js?v=32',
  '/js/ui/numpadController.js?v=32',
  '/js/ui/cortesView.js?v=32',
  '/js/ui/movimientosView.js?v=32',
  '/js/ui/soporteView.js?v=32',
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
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match(request, { ignoreSearch: true }))
      )
  );
});
