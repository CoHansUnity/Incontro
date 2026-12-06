import { fetchCodigoEstado, generarCodigoVinculacion } from '../api/usuariosApi.js?v=31';
import { renderQrSvg } from './qrGenerator.js?v=31';
import { showToast } from './toast.js?v=31';
import { uiModal } from './uiModal.js?v=31';

export function createTerminalesWizard(modalEl, onPaired) {
  if (!modalEl) {
    console.warn('[terminalesWizard] Contenedor modal #pairing-wizard-modal no encontrado.');
    return { open: () => {}, close: () => {} };
  }

  const step1 = modalEl.querySelector('#wizard-step-1');
  const step2 = modalEl.querySelector('#wizard-step-2');
  const step3 = modalEl.querySelector('#wizard-step-3');
  const pill1 = modalEl.querySelector('#wiz-pill-1');
  const pill2 = modalEl.querySelector('#wiz-pill-2');
  const pill3 = modalEl.querySelector('#wiz-pill-3');

  const nameInput = modalEl.querySelector('#wiz-device-name');
  const typePosBtn = modalEl.querySelector('#wiz-type-pos');
  const typeAdminBtn = modalEl.querySelector('#wiz-type-admin');
  const codeTextEl = modalEl.querySelector('#wiz-code-display');
  const qrContainer = modalEl.querySelector('#wiz-qr-container');
  const countdownEl = modalEl.querySelector('#wiz-countdown');
  const successNameEl = modalEl.querySelector('#wiz-success-name');

  let pollTimerId = null;
  let countdownTimerId = null;
  let generatedUrl = '';

  function stopTimers() {
    if (pollTimerId) clearInterval(pollTimerId);
    if (countdownTimerId) clearInterval(countdownTimerId);
    pollTimerId = null;
    countdownTimerId = null;
  }

  function showStep(stepNum) {
    step1?.classList.toggle('hidden', stepNum !== 1);
    step2?.classList.toggle('hidden', stepNum !== 2);
    step3?.classList.toggle('hidden', stepNum !== 3);

    if (pill1) pill1.className = `wizard-step-pill ${stepNum === 1 ? 'active' : 'done'}`;
    if (pill2) pill2.className = `wizard-step-pill ${stepNum === 2 ? 'active' : stepNum > 2 ? 'done' : ''}`;
    if (pill3) pill3.className = `wizard-step-pill ${stepNum === 3 ? 'done' : ''}`;
  }

  function open() {
    stopTimers();
    if (nameInput) nameInput.value = '';
    showStep(1);
    modalEl.classList.remove('hidden');
    nameInput?.focus();
  }

  function close() {
    stopTimers();
    modalEl.classList.add('hidden');
  }

  typePosBtn?.addEventListener('click', () => {
    if (!nameInput.value.trim()) nameInput.value = 'Tablet Mostrador 1';
  });

  typeAdminBtn?.addEventListener('click', () => {
    if (!nameInput.value.trim()) nameInput.value = 'MÃ³vil AdministraciÃ³n';
  });

  modalEl.querySelector('#btn-wiz-generate')?.addEventListener('click', async () => {
    const nombre = nameInput.value.trim();
    if (!nombre) {
      showToast('Escribe un nombre para identificar el equipo.', 'error');
      return;
    }

    try {
      const res = await generarCodigoVinculacion(nombre);
      generatedUrl = `${window.location.origin}/?pair=${encodeURIComponent(res.codigo)}&name=${encodeURIComponent(nombre)}`;

      codeTextEl.textContent = res.codigo;
      qrContainer.innerHTML = '';
      qrContainer.appendChild(renderQrSvg(generatedUrl, 176));
      showStep(2);

      const expiresMs = new Date(res.expiraEn).getTime();
      countdownTimerId = setInterval(() => {
        const diffSec = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
        const min = Math.floor(diffSec / 60);
        const sec = String(diffSec % 60).padStart(2, '0');
        countdownEl.textContent = `VÃ¡lido por ${min}:${sec}`;
        if (diffSec === 0) stopTimers();
      }, 1000);

      pollTimerId = setInterval(async () => {
        try {
          const status = await fetchCodigoEstado(res.codigoId);
          if (status.usado) {
            stopTimers();
            successNameEl.textContent = `Equipo '${status.nombreTerminal}' vinculado correctamente.`;
            showStep(3);
            if (onPaired) await onPaired();
          }
        } catch {
          // Ignore transient polling failures
        }
      }, 3000);
    } catch (err) {
      showToast(err.message || 'No se pudo generar el cÃ³digo.', 'error');
    }
  });

  modalEl.querySelector('#btn-wiz-copy-link')?.addEventListener('click', async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      showToast('Enlace directo copiado al portapapeles', 'success');
    } catch {
      await uiModal.form({
        title: 'Enlace Directo de VinculaciÃ³n',
        subtitle: 'Copia manualmente este enlace para enviarlo al dispositivo.',
        submitText: 'Entendido',
        cancelText: 'Cerrar',
        fields: [
          { name: 'url', label: 'URL de vinculaciÃ³n', type: 'text', value: generatedUrl, readOnly: true }
        ]
      });
    }
  });

  modalEl.querySelector('#btn-wiz-close')?.addEventListener('click', close);
  modalEl.querySelector('#btn-wiz-done')?.addEventListener('click', close);

  return { open, close };
}
