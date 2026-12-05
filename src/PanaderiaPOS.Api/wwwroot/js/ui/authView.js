import { loginWithPin } from '../api/authApi.js';
import { checkServerHealth } from '../api/syncApi.js';
import { showToast } from './toast.js';

const MIN_PIN_LENGTH = 4;
const MAX_PIN_LENGTH = 8;

export async function renderAuthView(container, onAuthenticated) {
  const appShell = container.closest('.app-shell');
  appShell?.classList.add('auth-mode');
  container.classList.add('app-main-auth');

  const response = await fetch('/views/login.html');
  container.innerHTML = await response.text();

  const welcomeBlock = document.getElementById('auth-welcome-block');
  const pinCard = document.getElementById('auth-pin-card');
  const btnShowPin = document.getElementById('btn-show-pin-pad');
  const btnPinBack = document.getElementById('btn-pin-back');
  const netPill = document.getElementById('auth-net-pill');
  const serverStatusEl = document.getElementById('meta-server-status');

  const dotsContainer = document.getElementById('pin-dots');
  const feedbackEl = document.getElementById('auth-feedback');
  const keypad = document.getElementById('pin-keypad');
  const submitBtn = document.getElementById('btn-pin-submit');

  let pinValue = '';
  let isSubmitting = false;
  let isPinMode = false;
  let lockoutTimerId = null;

  function updateAuthNetwork() {
    if (!netPill) return;
    const online = navigator.onLine;
    netPill.textContent = online ? 'En línea' : 'Modo Offline';
    netPill.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;
  }

  updateAuthNetwork();
  if (navigator.onLine) {
    checkServerHealth()
      .then((h) => {
        if (serverStatusEl) serverStatusEl.textContent = `Conectado (${h.database})`;
      })
      .catch(() => {
        if (serverStatusEl) serverStatusEl.textContent = 'Sin conexión (Modo Local)';
      });
  } else if (serverStatusEl) {
    serverStatusEl.textContent = 'Sin conexión (Modo Local)';
  }

  function showPinPad() {
    isPinMode = true;
    welcomeBlock?.classList.add('hidden');
    pinCard?.classList.remove('hidden');
  }

  function showWelcome() {
    if (isSubmitting || lockoutTimerId) return;
    isPinMode = false;
    pinValue = '';
    clearFeedback();
    renderDots();
    pinCard?.classList.add('hidden');
    welcomeBlock?.classList.remove('hidden');
  }

  function renderDots() {
    dotsContainer.innerHTML = '';
    const slotCount = Math.max(4, Math.min(MAX_PIN_LENGTH, pinValue.length));
    for (let i = 0; i < slotCount; i++) {
      const dot = document.createElement('span');
      dot.className = `pin-dot ${i < pinValue.length ? 'filled' : ''}`;
      dotsContainer.appendChild(dot);
    }
  }

  function setKeypadDisabled(disabled) {
    for (const btn of keypad.querySelectorAll('button')) {
      btn.disabled = disabled;
    }
  }

  function showFeedback(message) {
    feedbackEl.textContent = message;
    feedbackEl.classList.remove('hidden');
  }

  function clearFeedback() {
    feedbackEl.textContent = '';
    feedbackEl.classList.add('hidden');
  }

  function triggerShake() {
    dotsContainer.classList.remove('shake');
    void dotsContainer.offsetWidth;
    dotsContainer.classList.add('shake');
  }

  function startLockoutCountdown(seconds) {
    if (lockoutTimerId) clearInterval(lockoutTimerId);
    let remaining = Math.max(1, seconds);
    setKeypadDisabled(true);
    showFeedback(`Demasiados intentos. Espera ${remaining}s para reintentar.`);

    lockoutTimerId = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(lockoutTimerId);
        lockoutTimerId = null;
        setKeypadDisabled(false);
        clearFeedback();
        return;
      }
      showFeedback(`Demasiados intentos. Espera ${remaining}s para reintentar.`);
    }, 1000);
  }

  function appendDigit(digit) {
    if (isSubmitting || lockoutTimerId) return;
    if (!isPinMode) showPinPad();
    if (pinValue.length >= MAX_PIN_LENGTH) return;
    clearFeedback();
    pinValue += digit;
    renderDots();
  }

  function backspace() {
    if (isSubmitting || lockoutTimerId || !pinValue.length) return;
    pinValue = pinValue.slice(0, -1);
    renderDots();
  }

  function clearPin() {
    if (isSubmitting || lockoutTimerId) return;
    pinValue = '';
    clearFeedback();
    renderDots();
  }

  async function submitPin() {
    if (isSubmitting || lockoutTimerId) return;
    if (pinValue.length < MIN_PIN_LENGTH) {
      triggerShake();
      showFeedback(`Ingresa al menos ${MIN_PIN_LENGTH} dígitos.`);
      return;
    }

    isSubmitting = true;
    setKeypadDisabled(true);
    submitBtn.textContent = '...';

    try {
      const session = await loginWithPin(pinValue);
      document.removeEventListener('keydown', handleKeyDown);
      appShell?.classList.remove('auth-mode');
      container.classList.remove('app-main-auth');
      showToast(`Bienvenido, ${session.nombre} (${session.rol})`, 'success');
      onAuthenticated(session);
    } catch (error) {
      pinValue = '';
      renderDots();
      triggerShake();

      if (error.status === 429) {
        const match = String(error.message || '').match(/(\d+)\s*s/i);
        const seconds = match ? Number(match[1]) : 60;
        startLockoutCountdown(seconds);
      } else {
        showFeedback(error.message || 'PIN incorrecto. Verifica e intenta de nuevo.');
        setKeypadDisabled(false);
      }
    } finally {
      isSubmitting = false;
      submitBtn.textContent = 'Entrar';
    }
  }

  function handleKeyDown(event) {
    if (!document.getElementById('pin-keypad')) {
      document.removeEventListener('keydown', handleKeyDown);
      return;
    }

    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      appendDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      clearPin();
    } else if (event.key === 'Enter' && isPinMode) {
      event.preventDefault();
      submitPin();
    }
  }

  btnShowPin?.addEventListener('click', showPinPad);
  btnPinBack?.addEventListener('click', showWelcome);

  for (const btn of keypad.querySelectorAll('[data-digit]')) {
    btn.addEventListener('click', () => appendDigit(btn.dataset.digit));
  }

  document.getElementById('btn-pin-backspace')?.addEventListener('click', backspace);
  submitBtn?.addEventListener('click', submitPin);
  document.addEventListener('keydown', handleKeyDown);

  renderDots();
}
