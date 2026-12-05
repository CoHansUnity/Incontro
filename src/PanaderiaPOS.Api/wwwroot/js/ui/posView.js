import { logoutSession } from '../api/authApi.js';
import { syncOrLoadLocalCatalog } from '../api/syncApi.js';

export async function renderPosView(container, session, onLogout) {
  const response = await fetch('/views/pos.html');
  container.innerHTML = await response.text();

  const syncResult = await syncOrLoadLocalCatalog();

  const info = document.getElementById('pos-session-info');
  if (info) {
    info.textContent = `Operador: ${session.nombre} | Rol: ${session.rol} | Catálogo local: ${syncResult.summary.productosCount} productos, ${syncResult.summary.clientesCount} clientes (${syncResult.fromCache ? 'Modo Offline' : 'Sincronizado'})`;
  }

  document.getElementById('btn-logout-pos')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });
}
