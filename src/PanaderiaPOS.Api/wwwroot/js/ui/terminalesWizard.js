import { consultarEstadoCodigo, generarCodigoTerminal } from '../api/usuariosApi.js';
import { renderQrSvg } from './qrGenerator.js';
import { showToast } from './toast.js';

export function initTerminalesWizard(onTerminalLinked) {
  const modal = document.getElementById('pairing-wizard-modal');
  const openBtn = document.getElementById('btn-open-pairing-wizard');
  const closeBtn = document.getElementById('btn-close-wizard');
  const finishBtn = document.getElementById('btn-wiz-finish');

  const pill1 = document.getElementById('wiz-pill-1');
  const pill2 = document.getElementById('wiz-pill-2');
  const pill3 = document.getElementById('wiz-pill-3');

  const step1 = document.getElementById('wizard-step-1');
  const step2 = document.getElementById('wizard-step-2');
  const step3 = document.getElementById('wizard-step-3');

  const deviceNameInput = document.getElementById('wiz-device-name');
  const codeDisplay = document.getElementById('wiz-code-display');
  const qrContainer = document.getElementById('wiz-qr-container');
  const countdownEl = document.getElementById('wiz-countdown');
  const copyBtn = document.getElementById('btn-wiz-copy-link');
  const successDetail = document.getElementById('wiz-success-detail');

  let pollTimerId = null;
  let countdownTimerId = null;
  let currentShareUrl = '';
  let selectedType = 'Tablet de Caja';

  function stopTimers() {
    if (pollTimerId) {
      clearInterval(pollTimerId);
      pollTimerId = null;
    }
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }
  }

  function setStep(stepNum) {
    step1?.classList.toggle('hidden', stepNum !== 1);
    step2?.classList.toggle('hidden', stepNum !== 2);
    step3?.classList.toggle('hidden', stepNum !== 3);

    pill1?.classList.toggle('active', stepNum === 1);
    pill1?.classList.toggle('done', stepNum > 1);
    pill2?.classList.toggle('active', stepNum === 2);
    pill2?.classList.toggle('done', stepNum > 2);
    pill3?.classList.toggle('active', stepNum === 3);
    pill3?.classList.toggle('done', stepNum === 3);
  }

  function closeWizard() {
    stopTimers();
    modal?.classList.add('hidden');
  }

  function openWizard() {
    stopTimers();
    setStep(1);
    if (deviceNameInput) {
      deviceNameInput.value = selectedType === 'Tablet de Caja' ? 'Tablet Mostrador 1' : 'Celular Administración';
    }
    modal?.classList.remove('hidden');
  }

  for (const btn of modal?.querySelectorAll('.wizard-type-btn') || []) {
    btn.addEventListener('click', () => {
      for (const b of modal.querySelectorAll('.wizard-type-btn')) b.classList.remove('active');
      btn.classList.add('active');
      selectedType = btn.getAttribute('data-device-type') || 'Tablet de Caja';
      if (deviceNameInput) {
        deviceNameInput.value = selectedType === 'Tablet de Caja' ? 'Tablet Mostrador 1' : 'Celular Administración';
      }
    });
  }

  openBtn?.addEventListener('click', openWizard);
  closeBtn?.addEventListener('click', closeWizard);
  finishBtn?.addEventListener('click', closeWizard);

  copyBtn?.addEventListener('click', async () => {
    if (!currentShareUrl) return;
    try {
      await navigator.clipboard.writeText(currentShareUrl);
      showToast('Enlace directo copiado al portapapeles', 'success');
    } catch {
      window.prompt('Copia este enlace de vinculación:', currentShareUrl);
    }
  });

  step1?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const nombre = deviceNameInput?.value.trim() || selectedType;
    const genBtn = document.getElementById('btn-wiz-generate');
    if (genBtn) genBtn.disabled = true;

    try {
      const data = await generarCodigoTerminal(nombre);
      const codigo = data.codigo;
      const codigoId = data.codigoId;
      const expiraMs = new Date(data.expiraEn).getTime();

      currentShareUrl = `${window.location.origin}/?pair=${encodeURIComponent(codigo)}&name=${encodeURIComponent(nombre)}`;
      if (codeDisplay) codeDisplay.textContent = codigo;
      if (qrContainer) qrContainer.innerHTML = renderQrSvg(currentShareUrl, 196);

      setStep(2);

      countdownTimerId = setInterval(() => {
        const diffSec = Math.max(0, Math.floor((expiraMs - Date.now()) / 1000));
        const mm = String(Math.floor(diffSec / 60)).padStart(2, '0');
        const ss = String(diffSec % 60).padStart(2, '0');
        if (countdownEl) {
          countdownEl.textContent = diffSec > 0 ? `Válido por ${mm}:${ss}` : 'Código expirado';
        }
        if (diffSec === 0) stopTimers();
      }, 1000);

      pollTimerId = setInterval(async () => {
        try {
          const status = await consultarEstadoCodigo(codigoId);
          if (status.usado) {
            stopTimers();
            if (successDetail) {
              successDetail.textContent = `Equipo "${status.nombreTerminal || nombre}" autorizado correctamente.`;
            }
            setStep(3);
            if (typeof onTerminalLinked === 'function') {
              await onTerminalLinked();
            }
          }
        } catch {
          // Ignore transient poll errors
        }
      }, 3000);
    } catch (err) {
      showToast(err.message || 'No se pudo generar el código de vinculación', 'error');
    } finally {
      if (genBtn) genBtn.disabled = false;
    }
  });

  return { destroy: stopTimers };
}
