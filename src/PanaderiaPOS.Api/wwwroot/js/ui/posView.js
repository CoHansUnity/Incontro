import { logoutSession } from '../api/authApi.js';

export async function renderPosView(container, session, onLogout) {
  const response = await fetch('/views/pos.html');
  container.innerHTML = await response.text();

  const info = document.getElementById('pos-session-info');
  if (info) {
    info.textContent = `Operador: ${session.nombre} | Rol: ${session.rol}`;
  }

  document.getElementById('btn-logout-pos')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });
}
