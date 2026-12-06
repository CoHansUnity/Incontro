const CACHE_NAME = 'panaderia-pos-shell-v31';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/css/variables.css?v=31',
  '/css/base.css?v=31',
  '/css/layout.css?v=31',
  '/css/components.css?v=31',
  '/css/auth.css?v=31',
  '/css/superadmin.css?v=31',
  '/css/admin.css?v=31',
  '/css/pos.css?v=31',
  '/css/pos-overlays.css?v=31',
  '/css/modal.css?v=31',
  '/js/app.js?v=31',
  '/js/api/httpClient.js?v=31',
  '/js/api/authApi.js?v=31',
  '/js/api/syncApi.js?v=31',
  '/js/api/catalogoApi.js?v=31',
  '/js/api/folioApi.js?v=31',
  '/js/api/printApi.js?v=31',
  '/js/api/corteApi.js?v=31',
  '/js/api/clientesApi.js?v=31',
  '/js/api/soporteApi.js?v=31',
  '/js/api/usuariosApi.js?v=31',
  '/js/offline/schema.js?v=31',
  '/js/offline/opfsStorage.js?v=31',
  '/js/offline/terminalStorage.js?v=31',
  '/js/offline/sqliteClient.js?v=31',
  '/js/offline/syncQueue.js?v=31',
  '/js/ui/toast.js?v=31',
  '/js/ui/uiModal.js?v=31',
  '/js/ui/authView.js?v=31',
  '/js/ui/posView.js?v=31',
  '/js/ui/adminView.js?v=31',
  '/js/ui/clientesView.js?v=31',
  '/js/ui/dashboardCharts.js?v=31',
  '/js/ui/qrGenerator.js?v=31',
  '/js/ui/terminalesWizard.js?v=31',
  '/js/ui/terminalesSection.js?v=31',
  '/js/ui/superadminView.js?v=31',
  '/js/ui/cartManager.js?v=31',
  '/js/ui/numpadController.js?v=31',
  '/js/ui/cortesView.js?v=31',
  '/js/ui/movimientosView.js?v=31',
  '/js/ui/soporteView.js?v=31',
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
