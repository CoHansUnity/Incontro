import { logoutSession } from '../api/authApi.js';

export async function renderAdminView(container, session, onLogout) {
  const response = await fetch('/views/admin.html');
  container.innerHTML = await response.text();

  const info = document.getElementById('admin-session-info');
  if (info) {
    info.textContent = `Maestro: ${session.nombre} | Expiración: ${session.expiresAtUtc}`;
  }

  document.getElementById('btn-logout-admin')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });
}
