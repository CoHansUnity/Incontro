import { fetchCurrentSession, logoutSession, renovarSesion } from './api/authApi.js?v=62';
import { createFolio } from './api/folioApi.js?v=62';
import { getAuthToken } from './api/httpClient.js?v=62';
import { checkServerHealth } from './api/syncApi.js?v=62';
import { sqliteClient } from './offline/sqliteClient.js?v=62';
import { syncQueue } from './offline/syncQueue.js?v=62';
import { renderAuthView } from './ui/authView.js?v=62';
import { renderPosView } from './ui/posView.js?v=62';
import { renderAdminView } from './ui/adminView.js?v=62';
import { renderSuperAdminView } from './ui/superadminView.js?v=62';
import { initNetworkBanner, setNetworkOnlineStatus } from './services/networkBanner.js?v=62';
import { showToast } from './ui/toast.js?v=62';

const appRoot = document.getElementById('app-root');
const networkBadge = document.getElementById('network-badge');
const sqliteBadge = document.getElementById('sqlite-badge');
const syncQueueBadge = document.getElementById('sync-queue-badge');
const superAdminNav = document.getElementById('superadmin-nav');

const globalNodeFooter = document.getElementById('global-node-footer');
const globalNodeLabel = document.getElementById('global-node-label');

let activeSession = null;
let cachedNodeName = localStorage.getItem('incontro_last_node_name') || '';

async function updateNetworkStatus() {
  if (!networkBadge) return;
  const online = navigator.onLine;
  networkBadge.textContent = online ? 'En línea' : 'Modo Offline';
  networkBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;

  if (online) {
    try {
      const h = await checkServerHealth();
      if (h?.node) {
        cachedNodeName = h.node;
        localStorage.setItem('incontro_last_node_name', cachedNodeName);
      }
    } catch {
      // Ignore transient health errors
    }
  }

  const isBackup = /nodo-b|respaldo/i.test(cachedNodeName);
  if (globalNodeLabel) {
    globalNodeLabel.textContent = online
      ? `Servidor: ${cachedNodeName || 'Conectando con servidor...'}`
      : 'Servidor: Sin conexión';
  }
  globalNodeFooter?.classList.toggle('amber', !online || isBackup);
  setNetworkOnlineStatus(online);
}

async function updateSyncQueueBadge() {
  if (!syncQueueBadge) return;
  try {
    const pending = await syncQueue.getPendingCount();
    syncQueueBadge.textContent = `Cola: ${pending}`;
    syncQueueBadge.className = `badge ${pending === 0 ? 'badge-online' : 'badge-offline'}`;
  } catch {
    syncQueueBadge.textContent = 'Cola: 0';
  }
}

async function tryFlushOutbox() {
  if (!navigator.onLine || !getAuthToken()) return;
  const result = await syncQueue.flushPendingFolios(createFolio);
  if (result.synced > 0) {
    showToast(`${result.synced} folio(s) offline sincronizados con SQL Server.`, 'success');
  }
  await updateSyncQueueBadge();
}

function hasActiveCartSale() {
  return document.querySelectorAll('#pos-cart-items .pos-cart-row').length > 0;
}

function showUpdateReadyBanner() {
  if (document.getElementById('sw-update-banner')) return;
  const btn = document.createElement('button');
  btn.id = 'sw-update-banner';
  btn.type = 'button';
  btn.className = 'sw-update-banner';
  btn.textContent = 'Nueva versión lista · Actualizar';
  btn.addEventListener('click', () => window.location.reload());
  document.body.appendChild(btn);
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        if (hasActiveCartSale()) {
          showUpdateReadyBanner();
          return;
        }
        refreshing = true;
        window.location.reload();
      });

      const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await reg.update();

      const FIFTEEN_MIN_MS = 15 * 60 * 1000;
      setInterval(() => {
        if (navigator.onLine) {
          reg.update().catch(() => {});
        }
      }, FIFTEEN_MIN_MS);
    } catch {
      // Service worker registration failure does not block app boot
    }
  }
}

async function showLogin() {
  activeSession = null;
  superAdminNav?.classList.add('hidden');
  await renderAuthView(appRoot, handleAuthenticated);
}

async function navigateSuperAdmin(target) {
  if (!activeSession) return;
  const appShell = appRoot.closest('.app-shell');
  if (target === 'superadmin') {
    appShell?.classList.remove('pos-mode');
    appRoot.classList.remove('app-main-pos');
    await renderSuperAdminView(appRoot, activeSession, showLogin, navigateSuperAdmin);
  } else if (target === 'admin') {
    appShell?.classList.remove('pos-mode');
    appRoot.classList.remove('app-main-pos', 'app-main-fluid');
    await renderAdminView(appRoot, activeSession, showLogin);
  } else {
    appRoot.classList.remove('app-main-fluid');
    await renderPosView(appRoot, activeSession, showLogin, updateSyncQueueBadge, navigateSuperAdmin, (newSession) => {
      activeSession = newSession;
    });
  }
}

async function handleAuthenticated(session) {
  activeSession = session;
  await tryFlushOutbox();

  if (session.rol === 'SuperAdmin') {
    superAdminNav?.classList.remove('hidden');
    await renderSuperAdminView(appRoot, session, showLogin, navigateSuperAdmin);
  } else if (session.rol === 'Administrador' || session.rol === 'Maestro') {
    superAdminNav?.classList.add('hidden');
    await renderAdminView(appRoot, session, showLogin);
  } else {
    superAdminNav?.classList.add('hidden');
    await renderPosView(appRoot, session, showLogin, updateSyncQueueBadge, navigateSuperAdmin, (newSession) => {
      activeSession = newSession;
    });
  }
  await updateSyncQueueBadge();
}

let lastActivityAt = Date.now();
function touchActivity() {
  lastActivityAt = Date.now();
}

function setupSilentSessionRenewal() {
  const events = ['pointerdown', 'keydown', 'touchstart', 'click'];
  for (const evt of events) {
    window.addEventListener(evt, touchActivity, { passive: true });
  }

  const THIRTY_MIN_MS = 30 * 60 * 1000;
  setInterval(async () => {
    if (!activeSession || !getAuthToken() || !navigator.onLine) return;
    if (Date.now() - lastActivityAt > 35 * 60 * 1000) return;
    try {
      const renewed = await renovarSesion();
      if (renewed && renewed.token) {
        activeSession = { ...activeSession, ...renewed };
      }
    } catch {
      // Ignorar errores transitorios para no interrumpir operación en mostrador
    }
  }, THIRTY_MIN_MS);
}

function setupAboutModal() {
  const aboutModal = document.getElementById('about-modal');
  const openBtn = document.getElementById('btn-open-about');
  const closeBtn = document.getElementById('btn-close-about');
  if (!aboutModal || !openBtn) return;

  openBtn.addEventListener('click', () => {
    if (typeof aboutModal.showModal === 'function') {
      aboutModal.showModal();
    } else {
      aboutModal.setAttribute('open', '');
    }
  });

  closeBtn?.addEventListener('click', () => {
    if (typeof aboutModal.close === 'function') {
      aboutModal.close();
    } else {
      aboutModal.removeAttribute('open');
    }
  });

  aboutModal.addEventListener('click', (e) => {
    if (e.target === aboutModal && typeof aboutModal.close === 'function') {
      aboutModal.close();
    }
  });
}

async function bootstrap() {
  if (window.location.search.includes('pin=')) {
    const cleanParams = new URLSearchParams(window.location.search);
    cleanParams.delete('pin');
    const qs = cleanParams.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  }

  window.addEventListener('online', async () => {
    updateNetworkStatus();
    await tryFlushOutbox();
  });
  window.addEventListener('offline', updateNetworkStatus);
  initNetworkBanner();
  updateNetworkStatus();

  document.getElementById('nav-superadmin')?.addEventListener('click', () => navigateSuperAdmin('superadmin'));
  document.getElementById('nav-admin')?.addEventListener('click', () => navigateSuperAdmin('admin'));
  document.getElementById('nav-pos')?.addEventListener('click', () => navigateSuperAdmin('pos'));

  setupAboutModal();
  setupSilentSessionRenewal();

  await registerServiceWorker();

  const storageStatus = await sqliteClient.init();
  if (sqliteBadge) {
    sqliteBadge.textContent = `Local: ${storageStatus.backend}`;
    sqliteBadge.className = 'badge badge-online';
  }

  try {
    await sqliteClient.pruneSyncedLocalHistory(30);
  } catch {
    // Ignorar errores de poda local en el arranque
  }

  await updateSyncQueueBadge();

  if (getAuthToken() && navigator.onLine) {
    try {
      const me = await fetchCurrentSession();
      if (me && me.rol) {
        await handleAuthenticated(me);
        return;
      }
    } catch {
      logoutSession();
    }
  }

  await showLogin();
}

bootstrap();
