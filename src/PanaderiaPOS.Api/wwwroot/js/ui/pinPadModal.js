import { validateOperatorPin } from '../services/pinAuthService.js?v=115';

let modalLoaded = false;

async function ensurePinPadModalLoaded() {
  if (modalLoaded && document.getElementById('operator-pin-modal')) {
    return document.getElementById('operator-pin-modal');
  }
  const resp = await fetch('/views/partials/pin-pad-modal.html', { cache: 'no-cache' });
  if (!resp.ok) {
    throw new Error('No se pudo cargar el teclado de PIN.');
  }
  const html = await resp.text();
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const dialog = wrapper.querySelector('#operator-pin-modal');
  if (!dialog) throw new Error('Plantilla de PIN inválida.');
  document.body.appendChild(dialog);
  modalLoaded = true;
  return dialog;
}

export async function requestOperatorPin({
  titulo = 'Confirma tu PIN (6 a 8 dígitos)',
  subtitulo = 'Ingresa tu PIN operativo para registrar la venta',
  allowedRoles = null
} = {}) {
  const dialog = await ensurePinPadModalLoaded();
  const titleEl = dialog.querySelector('#pin-pad-title');
  const subtitleEl = dialog.querySelector('#pin-pad-subtitle');
  const dotsEl = dialog.querySelector('#pin-pad-dots');
  const errorEl = dialog.querySelector('#pin-pad-error');
  const confirmBtn = dialog.querySelector('#btn-pin-pad-confirm');
  const clearBtn = dialog.querySelector('#btn-pin-pad-clear');
  const cancelBtn = dialog.querySelector('#btn-pin-pad-cancel');
  const closeBtn = dialog.querySelector('#btn-pin-pad-close');
  const digitBtns = Array.from(dialog.querySelectorAll('.pin-key-btn[data-digit]'));

  if (titleEl) titleEl.textContent = titulo;
  if (subtitleEl) subtitleEl.textContent = subtitulo;

  let pin = '';
  let busy = false;
  let inactivityTimer = null;

  return new Promise((resolve) => {
    const ac = new AbortController();

    function resetInactivityTimer() {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        pin = '';
        renderDots();
      }, 15000);
    }

    function renderDots() {
      dotsEl.innerHTML = '';
      const total = Math.max(6, Math.min(8, pin.length || 6));
      for (let i = 0; i < total; i += 1) {
        const dot = document.createElement('span');
        dot.className = i < pin.length ? 'pin-dot is-filled' : 'pin-dot';
        dotsEl.appendChild(dot);
      }
      confirmBtn.disabled = busy || pin.length < 6;
    }

    function showErr(msg) {
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
      dotsEl.classList.remove('is-shake');
      void dotsEl.offsetWidth;
      dotsEl.classList.add('is-shake');
    }

    function clearErr() {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }

    function cleanup(result) {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      ac.abort();
      if (dialog.open) dialog.close();
      resolve(result);
    }

    async function submitPin() {
      if (busy || pin.length < 6) return;
      busy = true;
      confirmBtn.disabled = true;
      clearErr();
      try {
        const operator = await validateOperatorPin(pin);
        if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
          const rol = String(operator?.rol || '').trim();
          const ok = allowedRoles.some((r) => r.toLowerCase() === rol.toLowerCase());
          if (!ok) {
            throw new Error(
              rol.toLowerCase() === 'tomaordenes'
                ? 'El rol Toma de Órdenes no está autorizado para validar pagos en caja. Solicita el PIN de Cajera o Administrador.'
                : 'Tu rol no está autorizado para esta operación. Solicita el PIN de Cajera o Administrador.'
            );
          }
        }
        cleanup({ ...operator, pin });
      } catch (err) {
        busy = false;
        pin = '';
        renderDots();
        showErr(err?.message || 'PIN incorrecto.');
      }
    }

    for (const btn of digitBtns) {
      btn.addEventListener('click', () => {
        if (busy || pin.length >= 8) return;
        clearErr();
        pin += btn.dataset.digit || '';
        renderDots();
        resetInactivityTimer();
        if (pin.length === 8) {
          submitPin();
        }
      }, { signal: ac.signal });
    }

    clearBtn.addEventListener('click', () => {
      if (busy) return;
      clearErr();
      pin = pin.slice(0, -1);
      renderDots();
      resetInactivityTimer();
    }, { signal: ac.signal });

    confirmBtn.addEventListener('click', submitPin, { signal: ac.signal });
    cancelBtn.addEventListener('click', () => cleanup(null), { signal: ac.signal });
    closeBtn.addEventListener('click', () => cleanup(null), { signal: ac.signal });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      cleanup(null);
    }, { signal: ac.signal });

    renderDots();
    clearErr();
    resetInactivityTimer();
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  });
}
