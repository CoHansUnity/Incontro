import { bindSuggestionChips, recordSuggestion } from '../../services/textPredictorService.js?v=112';
import { syncOfflineOperators } from '../../services/pinAuthService.js?v=112';

export function createCajaTurnoManager({
  formatMxn,
  createLocalUuid,
  showToast,
  requestOperatorPin,
  createDenominacionesCounter,
  fetchTurnoActual,
  abrirTurnoCaja,
  registrarMovimientoCaja,
  getCachedPrinterConfig,
  dispatchEscPosBase64,
  syncQueue,
  signal
}) {
  const btnCajaMovs = document.getElementById('btn-caja-movimientos');
  const aperturaModal = document.getElementById('caja-apertura-modal');
  const btnCloseApertura = document.getElementById('btn-close-caja-apertura');
  const aperturaForm = document.getElementById('caja-apertura-form');
  const aperturaDenomWrap = document.getElementById('caja-apertura-denom-wrap');
  const aperturaFondoPrevioEl = document.getElementById('caja-apertura-fondo-previo');
  const aperturaNotaInput = document.getElementById('caja-apertura-nota');

  const movModal = document.getElementById('caja-movimientos-modal');
  const btnCloseMov = document.getElementById('btn-close-caja-mov');
  const movSubtitle = document.getElementById('caja-mov-subtitle');
  const tabEntrada = document.getElementById('tab-caja-entrada');
  const tabSalida = document.getElementById('tab-caja-salida');
  const movForm = document.getElementById('caja-mov-form');
  const movMontoInput = document.getElementById('caja-mov-monto');
  const movMotivoInput = document.getElementById('caja-mov-motivo');
  const movPrintLastBtn = document.getElementById('btn-caja-mov-print-last');
  const movExportBtn = document.getElementById('btn-caja-mov-export');
  const movTbody = document.getElementById('caja-mov-tbody');
  const movPredictiveChips = document.getElementById('caja-mov-predictive-chips');

  if (movPredictiveChips && movMotivoInput) {
    bindSuggestionChips(movPredictiveChips, 'motivosCaja', movMotivoInput, { max: 5, append: false });
  }

  let aperturaCounter = null;
  if (aperturaDenomWrap) {
    aperturaCounter = createDenominacionesCounter(aperturaDenomWrap, {
      label: 'Fondo Inicial Total ($)',
      initialTotal: 0
    });
  }

  let activeMovTipo = 'Entrada';
  let lastMovEscPosBase64 = '';
  let turnoActualCache = null;
  let isMandatoryApertura = false;

  window.addEventListener('incontro:corte-z-completado', () => {
    turnoActualCache = null;
  }, { signal });

  window.addEventListener('incontro:turno-sincronizado', (ev) => {
    if (ev?.detail) {
      turnoActualCache = ev.detail;
      isMandatoryApertura = false;
      btnCloseApertura?.classList.remove('hidden');
      if (aperturaModal?.open) aperturaModal.close?.();
    } else {
      void refreshTurnoActualState(false);
    }
  }, { signal });

  function getSavedLocalTurno() {
    try {
      const raw = localStorage.getItem('incontro_turno_local');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveLocalTurno(turnoObj, ultimoCorteZId = null) {
    try {
      localStorage.setItem('incontro_turno_local', JSON.stringify({
        turno: turnoObj,
        fecha: new Date().toISOString().slice(0, 10),
        ultimoCorteZId: ultimoCorteZId ?? turnoActualCache?.ultimoCorteZId ?? null
      }));
    } catch {
      // Ignore storage quota errors
    }
  }

  function isTurnoAbiertoActual() {
    if (turnoActualCache?.tieneTurnoAbierto) return true;
    if (!navigator.onLine) {
      const saved = getSavedLocalTurno();
      if (!saved?.turno) return false;
      const knownZ = turnoActualCache?.ultimoCorteZId ?? null;
      if (knownZ !== null && saved.ultimoCorteZId !== undefined && saved.ultimoCorteZId !== knownZ) {
        return false;
      }
      return Boolean(saved.turno.offline || saved.fecha === new Date().toISOString().slice(0, 10));
    }
    return false;
  }

  function openMandatoryAperturaModal(data = turnoActualCache) {
    isMandatoryApertura = true;
    btnCloseApertura?.classList.add('hidden');
    if (aperturaFondoPrevioEl) {
      aperturaFondoPrevioEl.textContent = 'Cada turno inicia en $0.00 (sin arrastre de fondo anterior).';
      aperturaFondoPrevioEl.classList.remove('hidden');
    }
    aperturaCounter?.reset(0);
    if (aperturaNotaInput) aperturaNotaInput.value = '';
    if (aperturaModal && !aperturaModal.open) {
      aperturaModal.showModal?.();
    }
  }

  async function ensureTurnoAbiertoOrPrompt() {
    if (turnoActualCache === null && navigator.onLine) {
      await refreshTurnoActualState(true);
      if (isTurnoAbiertoActual()) return true;
      showToast('Debes realizar el arqueo inicial de caja antes de cobrar.', 'warning');
      return false;
    }
    if (isTurnoAbiertoActual()) return true;
    if (navigator.onLine) {
      await refreshTurnoActualState(false);
      if (isTurnoAbiertoActual()) return true;
    }
    showToast('Debes realizar el arqueo inicial de caja antes de cobrar.', 'warning');
    openMandatoryAperturaModal(turnoActualCache);
    return false;
  }

  function renderMovimientosRows(movs = []) {
    if (!movTbody) return;
    movTbody.innerHTML = '';
    if (!movs.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.textContent = 'Sin entradas o salidas registradas en este turno.';
      tr.appendChild(td);
      movTbody.appendChild(tr);
      return;
    }
    for (const m of movs) {
      const tr = document.createElement('tr');
      const isEntrada = String(m.tipo || '').toLowerCase() === 'entrada';
      tr.className = isEntrada ? 'mov-row-entrada' : 'mov-row-salida';

      const hora = m.fechaCreacion
        ? new Date(m.fechaCreacion).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
        : '—';
      const horaTd = document.createElement('td');
      horaTd.textContent = hora;

      const tipoTd = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `mov-tipo-badge ${isEntrada ? 'is-entrada' : 'is-salida'}`;
      badge.textContent = isEntrada ? '+ Entrada' : '- Salida';
      tipoTd.appendChild(badge);

      const montoTd = document.createElement('td');
      montoTd.textContent = formatMxn(m.monto);

      const motivoTd = document.createElement('td');
      motivoTd.textContent = m.motivo || '';

      const authTd = document.createElement('td');
      authTd.textContent = m.usuarioAutorizaNombre || m.cajeroNombre || 'Cajera';

      tr.append(horaTd, tipoTd, montoTd, motivoTd, authTd);
      movTbody.appendChild(tr);
    }
  }

  async function refreshTurnoActualState(promptIfClosed = false) {
    try {
      const data = await fetchTurnoActual();
      turnoActualCache = data;
      if (data?.tieneTurnoAbierto && data.turno) {
        isMandatoryApertura = false;
        btnCloseApertura?.classList.remove('hidden');
        saveLocalTurno(data.turno, data.ultimoCorteZId ?? null);
      } else {
        const saved = getSavedLocalTurno();
        if (saved && (data?.ultimoCorteZId ?? null) !== null && saved.ultimoCorteZId !== data.ultimoCorteZId) {
          try { localStorage.removeItem('incontro_turno_local'); } catch {}
        }
      }
      if (movSubtitle && data) {
        const fi = formatMxn(data.turno?.fondoInicial ?? 0);
        const esp = formatMxn(data.efectivoEsperado ?? 0);
        movSubtitle.textContent = data.tieneTurnoAbierto
          ? `Fondo inicial: ${fi} · Efectivo esperado en gaveta: ${esp}`
          : 'Sin turno abierto en servidor (debes realizar el arqueo inicial de caja).';
      }
      renderMovimientosRows(data?.movimientos || []);
      if (promptIfClosed && !data?.tieneTurnoAbierto) {
        openMandatoryAperturaModal(data);
      }
    } catch {
      if (promptIfClosed && !isTurnoAbiertoActual()) {
        openMandatoryAperturaModal(turnoActualCache);
      }
    }
  }

  aperturaModal?.addEventListener('cancel', (event) => {
    if (isMandatoryApertura) event.preventDefault();
  });

  btnCloseApertura?.addEventListener('click', () => {
    if (isMandatoryApertura) return;
    aperturaModal?.close?.();
  });

  aperturaForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fondoInicial = aperturaCounter ? aperturaCounter.getTotal() : 0;
    const desgloseAperturaJson = aperturaCounter ? aperturaCounter.getBreakdownJson() : null;
    const notaApertura = (aperturaNotaInput?.value || '').trim() || null;
    const clientRequestId = createLocalUuid();
    const payload = {
      fondoInicial,
      desgloseAperturaJson,
      notaApertura,
      terminalNombre: localStorage.getItem('incontro_terminal_name') || null,
      clientRequestId
    };

    try {
      if (navigator.onLine) {
        const res = await abrirTurnoCaja(payload);
        turnoActualCache = res;
        saveLocalTurno(res.turno || payload, res.ultimoCorteZId ?? turnoActualCache?.ultimoCorteZId ?? null);
        void syncOfflineOperators();
        showToast(`Turno abierto con fondo inicial de ${formatMxn(fondoInicial)}.`, 'success');
      } else {
        const offlineTurno = { ...payload, fondoInicial, offline: true };
        saveLocalTurno(offlineTurno, turnoActualCache?.ultimoCorteZId ?? null);
        await syncQueue.enqueue('TurnoCaja', clientRequestId, 'OPEN', payload);
        showToast(`Turno guardado localmente (${formatMxn(fondoInicial)}) — se subirá al volver la conexión.`, 'info');
      }
      isMandatoryApertura = false;
      btnCloseApertura?.classList.remove('hidden');
      aperturaModal?.close?.();
    } catch (err) {
      if (err?.status === 409) {
        isMandatoryApertura = false;
        btnCloseApertura?.classList.remove('hidden');
        showToast('Ya existe un turno abierto en caja.', 'info');
        await refreshTurnoActualState(false);
        aperturaModal?.close?.();
      } else {
        showToast(err.message || 'No se pudo abrir el turno.', 'error');
      }
    }
  });

  function setMovTab(tipo) {
    activeMovTipo = tipo === 'Salida' ? 'Salida' : 'Entrada';
    tabEntrada?.classList.toggle('active', activeMovTipo === 'Entrada');
    tabSalida?.classList.toggle('active', activeMovTipo === 'Salida');
  }

  tabEntrada?.addEventListener('click', () => setMovTab('Entrada'));
  tabSalida?.addEventListener('click', () => setMovTab('Salida'));

  document.querySelectorAll('.caja-motivo-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (!movMotivoInput) return;
      const text = chip.dataset.motivo || '';
      const current = movMotivoInput.value.trim();
      movMotivoInput.value = current ? `${current} - ${text}` : text;
      movMotivoInput.focus();
    });
  });

  btnCajaMovs?.addEventListener('click', async () => {
    setMovTab('Entrada');
    if (movMontoInput) movMontoInput.value = '';
    if (movMotivoInput) movMotivoInput.value = '';
    movModal?.showModal?.();
    await refreshTurnoActualState(false);
  });

  btnCloseMov?.addEventListener('click', () => movModal?.close?.());

  movPrintLastBtn?.addEventListener('click', async () => {
    if (!lastMovEscPosBase64) return;
    try {
      const cfg = getCachedPrinterConfig();
      await dispatchEscPosBase64({ base64: lastMovEscPosBase64, cfg });
      showToast('Vale reenviado a impresora térmica.', 'success');
    } catch {
      showToast('No se pudo imprimir el vale en este momento.', 'error');
    }
  });

  movExportBtn?.addEventListener('click', () => {
    const movs = turnoActualCache?.movimientos || [];
    if (!movs.length) {
      showToast('No hay movimientos registrados en el turno actual para exportar.', 'info');
      return;
    }
    const escCsv = (val) => `"${String(val ?? '').replaceAll('"', '""')}"`;
    const header = ['Id', 'TurnoId', 'FechaHora', 'Tipo', 'Monto', 'Motivo', 'Cajero', 'Autorizo'];
    const lines = [header.join(',')];
    for (const m of movs) {
      const fechaStr = m.fechaCreacion ? new Date(m.fechaCreacion).toLocaleString('es-MX') : '';
      lines.push([
        escCsv(m.id),
        escCsv(m.turnoId ?? ''),
        escCsv(fechaStr),
        escCsv(m.tipo),
        Number(m.monto || 0).toFixed(2),
        escCsv(m.motivo || ''),
        escCsv(m.cajeroNombre || ''),
        escCsv(m.usuarioAutorizaNombre || m.cajeroNombre || '')
      ].join(','));
    }
    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const turnoTag = turnoActualCache?.turno?.id ? `turno_${turnoActualCache.turno.id}` : 'actual';
    a.download = `movimientos_caja_${turnoTag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Movimientos exportados a Excel (CSV UTF-8).', 'success');
  });

  movForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const monto = Number(movMontoInput?.value || 0);
    const motivo = (movMotivoInput?.value || '').trim();
    if (!Number.isFinite(monto) || monto <= 0) {
      showToast('Ingresa un monto mayor a $0.00.', 'error');
      return;
    }
    if (motivo.length < 5) {
      showToast('El motivo/nota es obligatorio (mínimo 5 caracteres).', 'error');
      movMotivoInput?.focus();
      return;
    }

    let usuarioAutorizaId = null;
    if (typeof requestOperatorPin === 'function') {
      const operatorPin = await requestOperatorPin({
        titulo: 'Confirma tu PIN para registrar movimiento de caja',
        subtitulo: `${activeMovTipo} de ${formatMxn(monto)}`
      });
      if (!operatorPin) {
        showToast('Confirmación de PIN cancelada.', 'info');
        return;
      }
      usuarioAutorizaId = operatorPin.usuarioId ?? null;
    }

    const payload = {
      tipo: activeMovTipo,
      monto,
      motivo,
      usuarioAutorizaId,
      clientRequestId: createLocalUuid()
    };

    try {
      const res = await registrarMovimientoCaja(payload);
      recordSuggestion('motivosCaja', motivo);
      lastMovEscPosBase64 = res?.escposBase64 || '';
      movPrintLastBtn?.classList.toggle('hidden', !lastMovEscPosBase64);
      if (movMontoInput) movMontoInput.value = '';
      if (movMotivoInput) movMotivoInput.value = '';
      showToast(`${activeMovTipo} de ${formatMxn(monto)} registrada.`, 'success');
      if (lastMovEscPosBase64) {
        try {
          const cfg = getCachedPrinterConfig();
          await dispatchEscPosBase64({ base64: lastMovEscPosBase64, cfg });
        } catch {
          // Non-blocking print warning
        }
      }
      await refreshTurnoActualState(false);
    } catch (err) {
      showToast(err.message || 'No se pudo registrar el movimiento.', 'error');
    }
  });

  return {
    refreshTurnoActualState,
    ensureTurnoAbiertoOrPrompt,
    openMandatoryAperturaModal,
    isTurnoAbiertoActual,
    getTurnoActualCache: () => turnoActualCache
  };
}
