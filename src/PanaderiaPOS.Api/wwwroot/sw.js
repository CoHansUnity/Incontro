const CACHE_NAME = 'panaderia-pos-shell-v103';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=103',
  '/css/base.css?v=103',
  '/css/layout.css?v=103',
  '/css/components.css?v=103',
  '/css/auth.css?v=103',
  '/css/superadmin.css?v=103',
  '/css/admin.css?v=103',
  '/css/pos.css?v=103',
  '/css/pos-overlays.css?v=103',
  '/css/modal.css?v=103',
  '/js/app.js?v=103',
  '/js/api/httpClient.js?v=103',
  '/js/api/authApi.js?v=103',
  '/js/api/syncApi.js?v=103',
  '/js/api/catalogoApi.js?v=103',
  '/js/api/folioApi.js?v=103',
  '/js/api/printApi.js?v=103',
  '/js/api/corteApi.js?v=103',
  '/js/api/cajaApi.js?v=103',
  '/js/api/clientesApi.js?v=103',
  '/js/api/soporteApi.js?v=103',
  '/js/api/usuariosApi.js?v=103',
  '/js/api/reportesApi.js?v=103',
  '/js/offline/schema.js?v=103',
  '/js/offline/opfsStorage.js?v=103',
  '/js/offline/terminalStorage.js?v=103',
  '/js/offline/sqliteClient.js?v=103',
  '/js/offline/syncQueue.js?v=103',
  '/js/ui/toast.js?v=103',
  '/js/ui/uiModal.js?v=103',
  '/js/ui/authView.js?v=103',
  '/js/ui/posView.js?v=103',
  '/js/ui/pos/cajaTurnoManager.js?v=103',
  '/js/ui/pos/checkoutModal.js?v=103',
  '/js/ui/pos/foliosBoards.js?v=103',
  '/js/ui/pos/modifiersModal.js?v=103',
  '/js/ui/pos/pastelEventoModal.js?v=103',
  '/js/ui/adminView.js?v=103',
  '/js/ui/adminUsuariosView.js?v=103',
  '/js/ui/clientesView.js?v=103',
  '/js/ui/dashboardCharts.js?v=103',
  '/js/ui/qrGenerator.js?v=103',
  '/js/utils/offlineLeaseManager.js?v=103',
  '/js/ui/terminalesWizard.js?v=103',
  '/js/ui/terminalesSection.js?v=103',
  '/js/ui/impresorasSection.js?v=103',
  '/js/services/printClient.js?v=103',
  '/js/services/networkBanner.js?v=103',
  '/js/services/escposFallbackBuilder.js?v=103',
  '/js/utils/foodIcons.js?v=103',
  '/js/utils/ticketPreview.js?v=103',
  '/js/utils/phoneMask.js?v=103',
  '/js/utils/tablePagination.js?v=103',
  '/img/auth/slide-1-panaderia.webp',
  '/img/auth/slide-2-pasteleria.webp',
  '/img/auth/slide-3-cafeteria.webp',
  '/img/auth/slide-4-pizzeria.webp',
  '/js/ui/superadminView.js?v=103',
  '/js/ui/cartManager.js?v=103',
  '/js/ui/numpadController.js?v=103',
  '/js/ui/cortesView.js?v=103',
  '/js/ui/denominacionesCounter.js?v=103',
  '/js/ui/movimientosView.js?v=103',
  '/js/ui/soporteView.js?v=103',
  '/js/ui/entregarFolioModal.js?v=103',
  '/js/ui/reportesView.js?v=103',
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

  // Otros recursos estáticos: Network-First con Cache Fallback también ante 502/503/504
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return networkResponse;
        }
        return caches
          .match(request)
          .then((cached) => cached || caches.match(request, { ignoreSearch: true }) || networkResponse);
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match(request, { ignoreSearch: true }))
      )
  );
});
