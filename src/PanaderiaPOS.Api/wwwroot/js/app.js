import { fetchCurrentSession, logoutSession } from './api/authApi.js?v=31';
import { createFolio } from './api/folioApi.js?v=31';
import { getAuthToken } from './api/httpClient.js?v=31';
import { checkServerHealth } from './api/syncApi.js?v=31';
import { sqliteClient } from './offline/sqliteClient.js?v=31';
import { syncQueue } from './offline/syncQueue.js?v=31';
import { renderAuthView } from './ui/authView.js?v=31';
import { renderPosView } from './ui/posView.js?v=31';
import { renderAdminView } from './ui/adminView.js?v=31';
import { renderSuperAdminView } from './ui/superadminView.js?v=31';
import { showToast } from './ui/toast.js?v=31';

const appRoot = document.getElementById('app-root');
const networkBadge = document.getElementById('network-badge');
const sqliteBadge = document.getElementById('sqlite-badge');
const syncQueueBadge = document.getElementById('sync-queue-badge');
const superAdminNav = document.getElementById('superadmin-nav');

const globalNodeFooter = document.getElementById('global-node-footer');
const globalNodeLabel = document.getElementById('global-node-label');

let activeSession = null;
let cachedNodeName = '';

async function updateNetworkStatus() {
  if (!networkBadge) return;
  const online = navigator.onLine;
  networkBadge.textContent = online ? 'En lÃ­nea' : 'Modo Offline';
  networkBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;

  if (online && !cachedNodeName) {
    try {
      const h = await checkServerHealth();
      cachedNodeName = h.node || '';
    } catch {
      // Ignore transient health errors
    }
  }

  const isBackup = /nodo-b|respaldo/i.test(cachedNodeName);
  if (globalNodeLabel) {
    globalNodeLabel.textContent = online
      ? `Servidor: ${cachedNodeName || 'NODO-LOCAL'}`
      : 'Servidor: Sin conexiÃ³n';
  }
  globalNodeFooter?.classList.toggle('amber', !online || isBackup);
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

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });

      const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await reg.update();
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
    await renderPosView(appRoot, activeSession, showLogin, updateSyncQueueBadge, navigateSuperAdmin);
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
    await renderPosView(appRoot, session, showLogin, updateSyncQueueBadge, navigateSuperAdmin);
  }
  await updateSyncQueueBadge();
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
  updateNetworkStatus();

  document.getElementById('nav-superadmin')?.addEventListener('click', () => navigateSuperAdmin('superadmin'));
  document.getElementById('nav-admin')?.addEventListener('click', () => navigateSuperAdmin('admin'));
  document.getElementById('nav-pos')?.addEventListener('click', () => navigateSuperAdmin('pos'));

  await registerServiceWorker();

  const storageStatus = await sqliteClient.init();
  if (sqliteBadge) {
    sqliteBadge.textContent = `Local: ${storageStatus.backend}`;
    sqliteBadge.className = 'badge badge-online';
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
