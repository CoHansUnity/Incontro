import {
  clearTerminalToken,
  getStoredTerminalToken,
  loginRemoto,
  loginWithPin,
  vincularTerminal
} from '../api/authApi.js?v=114';
import { checkServerHealth } from '../api/syncApi.js?v=114';
import { showToast } from './toast.js?v=114';

const MIN_PIN_LENGTH = 6;
const MAX_PIN_LENGTH = 8;
const AUTH_SLIDES = [
  '/img/auth/slide-1-panaderia.webp',
  '/img/auth/slide-2-pasteleria.webp',
  '/img/auth/slide-3-cafeteria.webp',
  '/img/auth/slide-4-pizzeria.webp'
];
const AUTH_CAROUSEL_INTERVAL_MS = 7000;

export async function renderAuthView(container, onAuthenticated) {
  const appShell = container.closest('.app-shell');
  appShell?.classList.add('auth-mode');
  container.classList.add('app-main-auth');

  const response = await fetch('/views/login.html');
  container.innerHTML = await response.text();

  // Precarga diferida de Slides 2-4 y rotación suave cada 7s (pausada al autenticar)
  const carouselEl = document.getElementById('auth-hero-carousel');
  let carouselTimerId = null;
  if (carouselEl) {
    const slideElements = Array.from(carouselEl.querySelectorAll('.auth-hero-slide'));
    let activeSlideIdx = 0;

    const preloadAndAppendSlides = () => {
      for (let i = 1; i < AUTH_SLIDES.length; i++) {
        const src = AUTH_SLIDES[i];
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.onload = () => {
          if (!carouselEl.isConnected) return;
          const slideImg = document.createElement('img');
          slideImg.className = 'auth-hero-slide';
          slideImg.src = src;
          slideImg.alt = '';
          slideImg.decoding = 'async';
          carouselEl.appendChild(slideImg);
          slideElements.push(slideImg);
        };
        preloader.src = src;
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(preloadAndAppendSlides, { timeout: 1200 });
    } else {
      setTimeout(preloadAndAppendSlides, 120);
    }

    carouselTimerId = setInterval(() => {
      if (!carouselEl.isConnected) {
        clearInterval(carouselTimerId);
        carouselTimerId = null;
        return;
      }
      if (slideElements.length < 2) return;
      slideElements[activeSlideIdx]?.classList.remove('is-active');
      activeSlideIdx = (activeSlideIdx + 1) % slideElements.length;
      slideElements[activeSlideIdx]?.classList.add('is-active');
    }, AUTH_CAROUSEL_INTERVAL_MS);
  }

  const welcomeBlock = document.getElementById('auth-welcome-block');
  const pinCard = document.getElementById('auth-pin-card');
  const hybridCard = document.getElementById('auth-hybrid-card');

  const btnShowPin = document.getElementById('btn-show-pin-pad');
  const btnPinBack = document.getElementById('btn-pin-back');
  const netPill = document.getElementById('auth-net-pill');
  const statusDot = document.getElementById('auth-status-dot');
  const statusFooter = document.getElementById('btn-auth-status-pill') || netPill?.closest('.auth-status-footer');
  const statusPopover = document.getElementById('auth-status-popover');
  const serverStatusEl = document.getElementById('meta-server-status');
  const dbStatusEl = document.getElementById('meta-db-status');
  const offlineStatusEl = document.getElementById('meta-offline-status');
  const terminalStatusEl = document.getElementById('meta-terminal-status');

  const dotsContainer = document.getElementById('pin-dots');
  const feedbackEl = document.getElementById('auth-feedback');
  const keypad = document.getElementById('pin-keypad');
  const submitBtn = document.getElementById('btn-pin-submit');

  const hybridTabs = document.getElementById('hybrid-tabs');
  const tabRemote = document.getElementById('tab-hybrid-remote');
  const tabPair = document.getElementById('tab-hybrid-pair');
  const remoteForm = document.getElementById('remote-login-form');
  const pairForm = document.getElementById('pair-terminal-form');
  const pairDirectTitle = document.getElementById('pair-direct-title');
  const hybridFeedback = document.getElementById('hybrid-feedback');
  const btnBackToPin = document.getElementById('btn-back-to-pin');
  const rememberCheck = document.getElementById('remote-remember');
  const rememberNameWrap = document.getElementById('remote-device-name-wrap');

  let pinValue = '';
  let isSubmitting = false;
  let isPinMode = false;
  let lockoutTimerId = null;
  let hasTerminalToken = Boolean(await getStoredTerminalToken());

  function shortNodeName(rawNode) {
    const clean = String(rawNode || '').replace(/\s*\(.*?\)\s*/g, '').trim();
    return clean || 'NODO-A';
  }

  function renderAuthStatus({ online, nodeName = '', database = 'PanaderiaPOS_DB', isBackup = false }) {
    const terminalPill = hasTerminalToken ? 'Terminal autorizada' : 'Terminal sin vincular';
    const terminalDetail = hasTerminalToken ? 'Dispositivo Autorizado' : 'Pendiente de vincular';
    if (terminalStatusEl) terminalStatusEl.textContent = terminalDetail;
    if (offlineStatusEl) offlineStatusEl.textContent = 'IndexedDB Listo';
    if (dbStatusEl) dbStatusEl.textContent = database || 'PanaderiaPOS_DB';

    if (online) {
      const shortNode = shortNodeName(nodeName || localStorage.getItem('incontro_last_node_name') || 'NODO-A');
      if (netPill) netPill.textContent = `En línea · ${shortNode} · Offline listo · ${terminalPill}`;
      statusDot?.classList.toggle('amber', isBackup);
      statusFooter?.classList.toggle('amber', isBackup);
      if (serverStatusEl) serverStatusEl.textContent = nodeName || shortNode;
    } else {
      if (netPill) netPill.textContent = `Sin conexión · Modo Local · Offline listo · ${terminalPill}`;
      statusDot?.classList.add('amber');
      statusFooter?.classList.add('amber');
      if (serverStatusEl) serverStatusEl.textContent = 'Sin conexión (Modo Local)';
    }
  }

  function updateAuthNetwork() {
    const online = navigator.onLine;
    const lastNode = localStorage.getItem('incontro_last_node_name') || 'NODO-A';
    const isBackup = /nodo-b|respaldo/i.test(lastNode);
    renderAuthStatus({ online, nodeName: lastNode, isBackup });
  }

  function toggleStatusPopover(forceOpen) {
    if (!statusPopover || !statusFooter) return;
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : statusPopover.classList.contains('hidden');
    statusPopover.classList.toggle('hidden', !shouldOpen);
    statusFooter.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
  }

  statusFooter?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleStatusPopover();
  });

  function handleDocumentClick(e) {
    if (!statusPopover || statusPopover.classList.contains('hidden')) return;
    if (!statusPopover.contains(e.target) && !statusFooter?.contains(e.target)) {
      toggleStatusPopover(false);
    }
  }

  document.addEventListener('click', handleDocumentClick);

  updateAuthNetwork();
  if (navigator.onLine) {
    checkServerHealth()
      .then((h) => {
        const nodeName = h.node || localStorage.getItem('incontro_last_node_name') || 'NODO-A (Principal)';
        localStorage.setItem('incontro_last_node_name', nodeName);
        const isBackup = /nodo-b|respaldo/i.test(nodeName);
        renderAuthStatus({
          online: true,
          nodeName,
          database: h.database || 'PanaderiaPOS_DB',
          isBackup
        });
      })
      .catch(() => {
        renderAuthStatus({ online: false });
      });
  }

  function showOnly(target) {
    welcomeBlock?.classList.toggle('hidden', target !== 'welcome');
    pinCard?.classList.toggle('hidden', target !== 'pin');
    hybridCard?.classList.toggle('hidden', target !== 'hybrid');
    isPinMode = target === 'pin';
  }

  function setHybridTab(tab, directPairOnly = false) {
    hybridFeedback?.classList.add('hidden');
    hybridTabs?.classList.toggle('hidden', directPairOnly);
    pairDirectTitle?.classList.toggle('hidden', !directPairOnly);

    const showRemote = !directPairOnly && tab === 'remote';
    tabRemote?.classList.toggle('active', showRemote);
    tabPair?.classList.toggle('active', !showRemote);
    remoteForm?.classList.toggle('hidden', !showRemote);
    pairForm?.classList.toggle('hidden', showRemote);
    btnBackToPin?.classList.toggle('hidden', !hasTerminalToken || directPairOnly);
  }

  function showHybrid(tab = 'remote', directPairOnly = false) {
    showOnly('hybrid');
    setHybridTab(tab, directPairOnly);
  }

  function showPinPad() {
    showOnly('pin');
  }

  function showWelcome() {
    if (isSubmitting || lockoutTimerId) return;
    pinValue = '';
    clearFeedback();
    renderDots();
    showOnly('welcome');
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

  function appendDigit(digit) {
    if (isSubmitting || lockoutTimerId) return;
    if (!hasTerminalToken) return;
    if (!isPinMode) showPinPad();
    if (pinValue.length >= MAX_PIN_LENGTH) return;
    clearFeedback();
    pinValue += digit;
    renderDots();
  }

  function backspace() {
    if (isSubmitting || lockoutTimerId) return;
    clearFeedback();
    if (!pinValue.length) return;
    pinValue = pinValue.slice(0, -1);
    renderDots();
  }

  function clearPin() {
    if (isSubmitting || lockoutTimerId) return;
    pinValue = '';
    clearFeedback();
    renderDots();
  }

  function completeAuth(session) {
    if (carouselTimerId) {
      clearInterval(carouselTimerId);
      carouselTimerId = null;
    }
    document.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('click', handleDocumentClick);
    appShell?.classList.remove('auth-mode');
    container.classList.remove('app-main-auth');
    showToast(`Bienvenido, ${session.nombre} (${session.rol})`, 'success');
    onAuthenticated(session);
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
      completeAuth(session);
    } catch (error) {
      pinValue = '';
      renderDots();
      triggerShake();

      if (error.status === 403 && error.payload?.code === 'TERMINAL_NO_AUTORIZADA') {
        await clearTerminalToken();
        hasTerminalToken = false;
        updateAuthNetwork();
        showToast('Terminal no autorizada o revocada. Vincula o ingresa remotamente.', 'error');
        showHybrid('pair');
        setKeypadDisabled(false);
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
    document.removeEventListener('click', handleDocumentClick);
      return;
    }
    if (event.key === 'Escape') {
      if (statusPopover && !statusPopover.classList.contains('hidden')) {
        event.preventDefault();
        toggleStatusPopover(false);
        return;
      }
    }
    if (!hybridCard?.classList.contains('hidden')) return;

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

  rememberCheck?.addEventListener('change', () => {
    rememberNameWrap?.classList.toggle('hidden', !rememberCheck.checked);
  });

  tabRemote?.addEventListener('click', () => setHybridTab('remote'));
  tabPair?.addEventListener('click', () => setHybridTab('pair'));
  btnBackToPin?.addEventListener('click', showWelcome);
  document.getElementById('btn-switch-remote-from-welcome')?.addEventListener('click', () => showHybrid('remote'));
  document.getElementById('btn-switch-remote-from-pin')?.addEventListener('click', () => showHybrid('remote'));

  remoteForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    hybridFeedback.classList.add('hidden');
    const username = document.getElementById('remote-username').value.trim();
    const password = document.getElementById('remote-password').value;
    const recordar = Boolean(rememberCheck?.checked);
    const nombreDispositivo = document.getElementById('remote-device-name').value.trim();

    try {
      const session = await loginRemoto(username, password, recordar, nombreDispositivo);
      if (session.terminalToken) hasTerminalToken = true;
      completeAuth(session);
    } catch (error) {
      hybridFeedback.textContent = error.message || 'Credenciales inválidas.';
      hybridFeedback.classList.remove('hidden');
    }
  });

  pairForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    hybridFeedback.classList.add('hidden');
    const nombreTerminal = document.getElementById('pair-terminal-name').value.trim();
    const codigo = document.getElementById('pair-code-input').value.trim();

    try {
      const res = await vincularTerminal(codigo, nombreTerminal);
      hasTerminalToken = true;
      updateAuthNetwork();
      if (window.location.search.includes('pair=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      showToast(`Terminal '${res.nombreTerminal}' vinculada correctamente.`, 'success');
      showWelcome();
    } catch (error) {
      hybridFeedback.textContent = error.message || 'No se pudo vincular el dispositivo.';
      hybridFeedback.classList.remove('hidden');
    }
  });

  btnShowPin?.addEventListener('click', showPinPad);
  btnPinBack?.addEventListener('click', showWelcome);

  for (const btn of keypad.querySelectorAll('[data-digit]')) {
    btn.addEventListener('click', () => appendDigit(btn.dataset.digit));
  }

  document.getElementById('btn-pin-backspace')?.addEventListener('click', backspace);
  submitBtn?.addEventListener('click', submitPin);
  document.addEventListener('keydown', handleKeyDown);

  renderDots();

  // Decisión adaptativa (Caso A / Caso B / Caso C)
  const params = new URLSearchParams(window.location.search);
  const pairCode = params.get('pair');
  const pairName = params.get('name');

  if (pairCode) {
    document.getElementById('pair-code-input').value = pairCode;
    if (pairName) document.getElementById('pair-terminal-name').value = pairName;
    showHybrid('pair', true);
  } else if (hasTerminalToken) {
    showWelcome();
  } else {
    showHybrid('remote', false);
  }
}
