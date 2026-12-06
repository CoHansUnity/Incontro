import { loginRemote, loginWithPin, vincularTerminal } from '../api/authApi.js';
import { checkServerHealth } from '../api/syncApi.js';
import { clearTerminalToken, hydrateTerminalToken } from '../offline/terminalStorage.js';
import { showToast } from './toast.js';

const MIN_PIN_LENGTH = 6;
const MAX_PIN_LENGTH = 8;

export async function renderAuthView(container, onAuthenticated) {
  const appShell = container.closest('.app-shell');
  appShell?.classList.add('auth-mode');
  container.classList.add('app-main-auth');

  const response = await fetch('/views/login.html');
  container.innerHTML = await response.text();

  const welcomeBlock = document.getElementById('auth-welcome-block');
  const pinCard = document.getElementById('auth-pin-card');
  const hybridCard = document.getElementById('auth-hybrid-card');
  const hybridTabs = document.getElementById('auth-hybrid-tabs');
  const btnHybridBack = document.getElementById('btn-hybrid-back');

  const btnShowPin = document.getElementById('btn-show-pin-pad');
  const btnPinBack = document.getElementById('btn-pin-back');
  const btnOpenRemoteFromWelcome = document.getElementById('btn-open-remote-from-welcome');
  const btnPinToRemote = document.getElementById('btn-pin-to-remote');

  const netPill = document.getElementById('auth-net-pill');
  const serverStatusEl = document.getElementById('meta-server-status');
  const terminalNameEl = document.getElementById('meta-terminal-name');

  const dotsContainer = document.getElementById('pin-dots');
  const feedbackEl = document.getElementById('auth-feedback');
  const keypad = document.getElementById('pin-keypad');
  const submitBtn = document.getElementById('btn-pin-submit');

  const tabRemoteBtn = document.getElementById('tab-remote-btn');
  const tabPairBtn = document.getElementById('tab-pair-btn');
  const remoteForm = document.getElementById('remote-login-form');
  const pairForm = document.getElementById('pair-terminal-form');
  const hybridFeedbackEl = document.getElementById('auth-hybrid-feedback');
  const rememberCheck = document.getElementById('remote-remember-device');
  const deviceNameWrap = document.getElementById('remote-device-name-wrap');
  const pairNameInput = document.getElementById('pair-terminal-name');
  const pairCodeInput = document.getElementById('pair-terminal-code');

  let pinValue = '';
  let isSubmitting = false;
  let isPinMode = false;
  let lockoutTimerId = null;
  let activeTerminalToken = null;
  let activeTerminalName = null;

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

  function showHybridFeedback(msg) {
    if (!hybridFeedbackEl) return;
    hybridFeedbackEl.textContent = msg;
    hybridFeedbackEl.classList.remove('hidden');
  }

  function clearHybridFeedback() {
    if (!hybridFeedbackEl) return;
    hybridFeedbackEl.textContent = '';
    hybridFeedbackEl.classList.add('hidden');
  }

  function switchHybridTab(mode) {
    clearHybridFeedback();
    const isPair = mode === 'pair';
    tabRemoteBtn?.classList.toggle('active', !isPair);
    tabRemoteBtn?.setAttribute('aria-selected', String(!isPair));
    tabPairBtn?.classList.toggle('active', isPair);
    tabPairBtn?.setAttribute('aria-selected', String(isPair));
    remoteForm?.classList.toggle('hidden', isPair);
    pairForm?.classList.toggle('hidden', !isPair);
  }

  function showWelcome() {
    if (isSubmitting || lockoutTimerId) return;
    isPinMode = false;
    pinValue = '';
    clearFeedback();
    renderDots();
    pinCard?.classList.add('hidden');
    hybridCard?.classList.add('hidden');
    welcomeBlock?.classList.remove('hidden');
    if (terminalNameEl) {
      terminalNameEl.textContent = activeTerminalName || 'Autorizada';
    }
  }

  function showPinPad() {
    isPinMode = true;
    welcomeBlock?.classList.add('hidden');
    hybridCard?.classList.add('hidden');
    pinCard?.classList.remove('hidden');
  }

  function showHybridCard(defaultTab = 'remote', allowBack = false) {
    isPinMode = false;
    welcomeBlock?.classList.add('hidden');
    pinCard?.classList.add('hidden');
    hybridCard?.classList.remove('hidden');
    btnHybridBack?.classList.toggle('hidden', !allowBack);
    hybridTabs?.classList.remove('hidden');
    switchHybridTab(defaultTab);
  }

  function renderDots() {
    dotsContainer.innerHTML = '';
    const slotCount = Math.max(MIN_PIN_LENGTH, Math.min(MAX_PIN_LENGTH, pinValue.length));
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

  function finishAuthenticated(session) {
    document.removeEventListener('keydown', handleKeyDown);
    appShell?.classList.remove('auth-mode');
    container.classList.remove('app-main-auth');
    showToast(`Bienvenido, ${session.nombre} (${session.rol})`, 'success');
    onAuthenticated(session);
  }

  function appendDigit(digit) {
    if (isSubmitting || lockoutTimerId || !activeTerminalToken) return;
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
      finishAuthenticated(session);
    } catch (error) {
      pinValue = '';
      renderDots();
      triggerShake();

      if (error.status === 403 && error.payload?.code === 'TERMINAL_NO_AUTORIZADA') {
        await clearTerminalToken();
        activeTerminalToken = null;
        activeTerminalName = null;
        setKeypadDisabled(false);
        showHybridCard('pair', false);
        showHybridFeedback('Esta terminal fue revocada o aún no está autorizada. Vincúlala o inicia sesión remota.');
        return;
      }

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
    if (!hybridCard?.classList.contains('hidden')) {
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
  btnOpenRemoteFromWelcome?.addEventListener('click', () => showHybridCard('remote', true));
  btnPinToRemote?.addEventListener('click', () => showHybridCard('remote', true));
  btnHybridBack?.addEventListener('click', showWelcome);

  tabRemoteBtn?.addEventListener('click', () => switchHybridTab('remote'));
  tabPairBtn?.addEventListener('click', () => switchHybridTab('pair'));

  rememberCheck?.addEventListener('change', () => {
    deviceNameWrap?.classList.toggle('hidden', !rememberCheck.checked);
  });

  remoteForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearHybridFeedback();
    const username = document.getElementById('remote-username').value.trim();
    const password = document.getElementById('remote-password').value;
    const recordarDispositivo = Boolean(rememberCheck?.checked);
    const nombreDispositivo = document.getElementById('remote-device-name')?.value.trim() || null;

    const btn = document.getElementById('btn-remote-submit');
    if (btn) btn.disabled = true;
    try {
      const session = await loginRemote({ username, password, recordarDispositivo, nombreDispositivo });
      finishAuthenticated(session);
    } catch (err) {
      showHybridFeedback(err.message || 'Credenciales inválidas.');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  pairForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearHybridFeedback();
    const nombreTerminal = pairNameInput.value.trim();
    const codigoVinculacion = pairCodeInput.value.trim();

    const btn = document.getElementById('btn-pair-submit');
    if (btn) btn.disabled = true;
    try {
      const paired = await vincularTerminal(nombreTerminal, codigoVinculacion);
      activeTerminalToken = paired.terminalToken;
      activeTerminalName = paired.nombreTerminal;
      showToast(`Terminal "${activeTerminalName}" autorizada`, 'success');

      // Limpiar ?pair= de la URL para evitar reintentos al recargar
      if (window.location.search.includes('pair=')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      showWelcome();
      showPinPad();
    } catch (err) {
      showHybridFeedback(err.message || 'No se pudo vincular la terminal.');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  keypad?.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;

    const digit = button.getAttribute('data-digit');
    if (digit !== null) {
      appendDigit(digit);
      return;
    }

    if (button.id === 'btn-pin-backspace') {
      backspace();
    } else if (button.id === 'btn-pin-submit') {
      submitPin();
    }
  });

  document.addEventListener('keydown', handleKeyDown);
  renderDots();

  // Inicialización adaptativa (Caso A: ?pair=, Caso B: token válido, Caso C: sin token)
  const params = new URLSearchParams(window.location.search);
  const pairParam = params.get('pair');
  const nameParam = params.get('name');

  const stored = await hydrateTerminalToken();
  activeTerminalToken = stored.token;
  activeTerminalName = stored.name;

  if (pairParam) {
    if (pairCodeInput) pairCodeInput.value = pairParam.trim();
    if (pairNameInput && nameParam) pairNameInput.value = nameParam.trim();
    showHybridCard('pair', Boolean(activeTerminalToken));
    return;
  }

  if (activeTerminalToken) {
    showWelcome();
  } else {
    showHybridCard('remote', false);
  }
}
