const CACHE_NAME = 'panaderia-pos-shell-v62';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=62',
  '/css/base.css?v=62',
  '/css/layout.css?v=62',
  '/css/components.css?v=62',
  '/css/auth.css?v=62',
  '/css/superadmin.css?v=62',
  '/css/admin.css?v=62',
  '/css/pos.css?v=62',
  '/css/pos-overlays.css?v=62',
  '/css/modal.css?v=62',
  '/js/app.js?v=62',
  '/js/api/httpClient.js?v=62',
  '/js/api/authApi.js?v=62',
  '/js/api/syncApi.js?v=62',
  '/js/api/catalogoApi.js?v=62',
  '/js/api/folioApi.js?v=62',
  '/js/api/printApi.js?v=62',
  '/js/api/corteApi.js?v=62',
  '/js/api/cajaApi.js?v=62',
  '/js/api/clientesApi.js?v=62',
  '/js/api/soporteApi.js?v=62',
  '/js/api/usuariosApi.js?v=62',
  '/js/offline/schema.js?v=62',
  '/js/offline/opfsStorage.js?v=62',
  '/js/offline/terminalStorage.js?v=62',
  '/js/offline/sqliteClient.js?v=62',
  '/js/offline/syncQueue.js?v=62',
  '/js/ui/toast.js?v=62',
  '/js/ui/uiModal.js?v=62',
  '/js/ui/authView.js?v=62',
  '/js/ui/posView.js?v=62',
  '/js/ui/adminView.js?v=62',
  '/js/ui/clientesView.js?v=62',
  '/js/ui/dashboardCharts.js?v=62',
  '/js/ui/qrGenerator.js?v=62',
  '/js/ui/terminalesWizard.js?v=62',
  '/js/ui/terminalesSection.js?v=62',
  '/js/ui/impresorasSection.js?v=62',
  '/js/services/printClient.js?v=62',
  '/js/services/networkBanner.js?v=62',
  '/js/services/escposFallbackBuilder.js?v=62',
  '/js/utils/foodIcons.js?v=62',
  '/js/utils/ticketPreview.js?v=62',
  '/js/ui/superadminView.js?v=62',
  '/js/ui/cartManager.js?v=62',
  '/js/ui/numpadController.js?v=62',
  '/js/ui/cortesView.js?v=62',
  '/js/ui/denominacionesCounter.js?v=62',
  '/js/ui/movimientosView.js?v=62',
  '/js/ui/soporteView.js?v=62',
  '/views/login.html',
  '/views/pos.html',
  '/views/admin.html',
  '/views/superadmin.html'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('panaderia-pos-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.url.includes('/api/')) {
    return;
  }

  const url = new URL(request.url);
  if (url.pathname === '/sw.js') {
    return;
  }

  // Navegación y vistas HTML: Network-First con timeout de 2500ms y fallback a caché
  const isHtmlNav =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.startsWith('/views/');

  if (isHtmlNav) {
    const fallbackKey = request.mode === 'navigate' || url.pathname === '/' ? '/index.html' : url.pathname;
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const fallbackToCache = () => {
          if (settled) return;
          settled = true;
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.match(fallbackKey))
            .then((cached) => resolve(cached || caches.match(fallbackKey, { ignoreSearch: true })));
        };

        const timer = setTimeout(fallbackToCache, 2500);

        fetch(request, { cache: 'no-store' })
          .then((networkResponse) => {
            clearTimeout(timer);
            if (!networkResponse || networkResponse.status >= 500 || !networkResponse.ok) {
              fallbackToCache();
              return;
            }
            if (!settled) {
              settled = true;
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(fallbackKey, clone));
              resolve(networkResponse);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            fallbackToCache();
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
