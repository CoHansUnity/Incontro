import { loginWithPin } from '../api/authApi.js';
import { showToast } from './toast.js';

export async function renderAuthView(container, onAuthenticated) {
  const response = await fetch('/views/login.html');
  container.innerHTML = await response.text();

  const form = document.getElementById('pin-login-form');
  const pinInput = document.getElementById('pin-input');
  pinInput?.focus();

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const pin = pinInput.value.trim();
    if (!pin) return;

    try {
      const session = await loginWithPin(pin);
      showToast(`Bienvenido, ${session.nombre} (${session.rol})`, 'success');
      onAuthenticated(session);
    } catch (error) {
      showToast(error.message || 'PIN inválido', 'error');
      pinInput.value = '';
      pinInput.focus();
    }
  });
}
