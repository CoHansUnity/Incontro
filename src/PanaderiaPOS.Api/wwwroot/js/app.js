import { createFolio } from './api/folioApi.js';
import { getAuthToken } from './api/httpClient.js';
import { sqliteClient } from './offline/sqliteClient.js';
import { syncQueue } from './offline/syncQueue.js';
import { renderAuthView } from './ui/authView.js';
import { renderPosView } from './ui/posView.js';
import { renderAdminView } from './ui/adminView.js';
import { showToast } from './ui/toast.js';

const appRoot = document.getElementById('app-root');
const networkBadge = document.getElementById('network-badge');
const sqliteBadge = document.getElementById('sqlite-badge');
const syncQueueBadge = document.getElementById('sync-queue-badge');

function updateNetworkStatus() {
  if (!networkBadge) return;
  const online = navigator.onLine;
  networkBadge.textContent = online ? 'En línea' : 'Modo Offline';
  networkBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;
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
      await navigator.serviceWorker.register('/sw.js');
    } catch {
      // Service worker registration failure does not block app boot
    }
  }
}

async function showLogin() {
  await renderAuthView(appRoot, handleAuthenticated);
}

async function handleAuthenticated(session) {
  await tryFlushOutbox();
  if (session.rol === 'Maestro') {
    await renderAdminView(appRoot, session, showLogin);
  } else {
    await renderPosView(appRoot, session, showLogin, updateSyncQueueBadge);
  }
  await updateSyncQueueBadge();
}

async function bootstrap() {
  window.addEventListener('online', async () => {
    updateNetworkStatus();
    await tryFlushOutbox();
  });
  window.addEventListener('offline', updateNetworkStatus);
  updateNetworkStatus();

  await registerServiceWorker();

  const storageStatus = await sqliteClient.init();
  if (sqliteBadge) {
    sqliteBadge.textContent = `Local: ${storageStatus.backend}`;
    sqliteBadge.className = 'badge badge-online';
  }

  await updateSyncQueueBadge();
  await showLogin();
}

bootstrap();
