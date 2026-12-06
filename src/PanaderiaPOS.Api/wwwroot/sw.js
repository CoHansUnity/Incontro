const CACHE_NAME = 'panaderia-pos-shell-v39';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=39',
  '/css/base.css?v=39',
  '/css/layout.css?v=39',
  '/css/components.css?v=39',
  '/css/auth.css?v=39',
  '/css/superadmin.css?v=39',
  '/css/admin.css?v=39',
  '/css/pos.css?v=39',
  '/css/pos-overlays.css?v=39',
  '/css/modal.css?v=39',
  '/js/app.js?v=39',
  '/js/api/httpClient.js?v=39',
  '/js/api/authApi.js?v=39',
  '/js/api/syncApi.js?v=39',
  '/js/api/catalogoApi.js?v=39',
  '/js/api/folioApi.js?v=39',
  '/js/api/printApi.js?v=39',
  '/js/api/corteApi.js?v=39',
  '/js/api/clientesApi.js?v=39',
  '/js/api/soporteApi.js?v=39',
  '/js/api/usuariosApi.js?v=39',
  '/js/offline/schema.js?v=39',
  '/js/offline/opfsStorage.js?v=39',
  '/js/offline/terminalStorage.js?v=39',
  '/js/offline/sqliteClient.js?v=39',
  '/js/offline/syncQueue.js?v=39',
  '/js/ui/toast.js?v=39',
  '/js/ui/uiModal.js?v=39',
  '/js/ui/authView.js?v=39',
  '/js/ui/posView.js?v=39',
  '/js/ui/adminView.js?v=39',
  '/js/ui/clientesView.js?v=39',
  '/js/ui/dashboardCharts.js?v=39',
  '/js/ui/qrGenerator.js?v=39',
  '/js/ui/terminalesWizard.js?v=39',
  '/js/ui/terminalesSection.js?v=39',
  '/js/ui/superadminView.js?v=39',
  '/js/ui/cartManager.js?v=39',
  '/js/ui/numpadController.js?v=39',
  '/js/ui/cortesView.js?v=39',
  '/js/ui/movimientosView.js?v=39',
  '/js/ui/soporteView.js?v=39',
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

  // Navegación: Network-First con timeout de 2500ms y fallback inmediato ante 5xx / Cloudflare 1033
  if (request.mode === 'navigate') {
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const fallbackToShell = () => {
          if (settled) return;
          settled = true;
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.match('/index.html'))
            .then((cached) => resolve(cached || caches.match('/index.html', { ignoreSearch: true })));
        };

        const timer = setTimeout(fallbackToShell, 2500);

        fetch(request)
          .then((networkResponse) => {
            clearTimeout(timer);
            if (!networkResponse || networkResponse.status >= 500 || !networkResponse.ok) {
              fallbackToShell();
              return;
            }
            if (!settled) {
              settled = true;
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
              resolve(networkResponse);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            fallbackToShell();
          });
      })
    );
    return;
  }

  // Otros recursos estáticos: Network-First con Cache Fallback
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
