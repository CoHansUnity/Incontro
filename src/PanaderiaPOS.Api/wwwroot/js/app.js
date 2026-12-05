import { sqliteClient } from './offline/sqliteClient.js';
import { renderAuthView } from './ui/authView.js';
import { renderPosView } from './ui/posView.js';
import { renderAdminView } from './ui/adminView.js';

const appRoot = document.getElementById('app-root');
const networkBadge = document.getElementById('network-badge');
const sqliteBadge = document.getElementById('sqlite-badge');

function updateNetworkStatus() {
  if (!networkBadge) return;
  const online = navigator.onLine;
  networkBadge.textContent = online ? 'En línea' : 'Sin conexión (Offline)';
  networkBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;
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
  if (session.rol === 'Maestro') {
    await renderAdminView(appRoot, session, showLogin);
  } else {
    await renderPosView(appRoot, session, showLogin);
  }
}

async function bootstrap() {
  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);
  updateNetworkStatus();

  await registerServiceWorker();

  const sqliteStatus = await sqliteClient.init();
  if (sqliteBadge) {
    sqliteBadge.textContent = `SQLite: ${sqliteStatus.backend}`;
    sqliteBadge.className = 'badge badge-online';
  }

  await showLogin();
}

bootstrap();
