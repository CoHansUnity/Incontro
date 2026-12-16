import {
  fetchPendientesValidacion,
  validarPagoFolioCaja,
  validarPagosCajaLote
} from '../api/folioApi.js?v=115';
import { requestOperatorPin } from './pinPadModal.js?v=115';
import { showToast } from './toast.js?v=115';

let partialLoaded = false;

async function ensurePartialMounted() {
  if (partialLoaded && document.getElementById('caja-validacion-modal')) return;
  const resp = await fetch('/views/partials/caja-validacion-panel.html?v=115');
  if (!resp.ok) throw new Error('No se pudo cargar el panel de validación de pagos.');
  const html = await resp.text();
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  document.body.appendChild(wrapper.firstElementChild);
  partialLoaded = true;
}

function formatMoney(v) {
  return `$${Number(v || 0).toFixed(2)}`;
}

function formatHora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export function createCajaValidacionView({
  triggerBtn,
  badgeEl,
  getSession,
  ensureTurnoAbierto,
  printFolioByConfig,
  onValidated,
  registerInterval,
  signal
}) {
  let currentList = [];
  const selectedIds = new Set();
  const selectedMethods = new Map();
  let isSubmitting = false;

  function updateBadge(count) {
    if (!badgeEl) return;
    const n = Number(count || 0);
    badgeEl.textContent = String(n);
    badgeEl.classList.toggle('hidden', n <= 0);
  }

  function updateSelectionSummary() {
    const selectAllChk = document.getElementById('caja-val-select-all');
    const summaryEl = document.getElementById('caja-val-selection-summary');
    const batchBtn = document.getElementById('btn-caja-val-batch');

    const visibleIds = new Set(currentList.map((f) => f.id));
    for (const id of Array.from(selectedIds)) {
      if (!visibleIds.has(id)) selectedIds.delete(id);
    }

    let selectedTotal = 0;
    for (const f of currentList) {
      if (selectedIds.has(f.id)) selectedTotal += Number(f.subtotal || 0);
    }
    const count = selectedIds.size;

    if (selectAllChk) {
      selectAllChk.disabled = currentList.length === 0 || isSubmitting;
      selectAllChk.checked = currentList.length > 0 && count === currentList.length;
      selectAllChk.indeterminate = count > 0 && count < currentList.length;
    }
    if (summaryEl) {
      summaryEl.textContent = `${count} seleccionado(s) · Total: ${formatMoney(selectedTotal)}`;
    }
    if (batchBtn) {
      batchBtn.disabled = count === 0 || isSubmitting;
      batchBtn.textContent = isSubmitting
        ? 'Validando...'
        : `Validar Seleccionados (${count} · ${formatMoney(selectedTotal)})`;
    }
  }

  async function executeValidation(foliosToValidate) {
    if (isSubmitting || !foliosToValidate.length) return;

    if (typeof ensureTurnoAbierto === 'function') {
      const hasTurno = await ensureTurnoAbierto();
      if (!hasTurno) return;
    }

    const totalAmount = foliosToValidate.reduce((sum, f) => sum + Number(f.subtotal || 0), 0);
    const pinResult = await requestOperatorPin({
      titulo: 'Autorización de Cajera',
      subtitulo: `Ingresa el PIN de Cajera o Administrador para validar ${foliosToValidate.length} pago(s) por ${formatMoney(totalAmount)}`,
      allowedRoles: ['Cajera', 'Administrador', 'SuperAdmin']
    });
    if (!pinResult?.pin) return;

    isSubmitting = true;
    updateSelectionSummary();

    try {
      const items = foliosToValidate.map((f) => ({
        folioId: f.id,
        metodoPago: selectedMethods.get(f.id) || f.metodoPagoReportado || f.metodoPago || 'Efectivo'
      }));

      let validatedFolios = [];
      let authName = pinResult.nombre || 'Cajera';

      if (items.length === 1) {
        const single = items[0];
        const res = await validarPagoFolioCaja(single.folioId, {
          metodoPagoFinal: single.metodoPago,
          pin: pinResult.pin
        });
        const updated = res?.folio || res;
        if (updated) {
          if (res?.ticketDocument) updated.ticketDocument = res.ticketDocument;
          validatedFolios = [updated];
        }
      } else {
        const res = await validarPagosCajaLote(items, pinResult.pin);
        authName = res?.autorizadoPorNombre || authName;
        const docs = Array.isArray(res?.ticketDocuments) ? res.ticketDocuments : [];
        validatedFolios = (Array.isArray(res?.folios) ? res.folios : []).map((f, idx) => {
          if (docs[idx]) f.ticketDocument = docs[idx];
          return f;
        });
      }

      for (const f of foliosToValidate) {
        selectedIds.delete(f.id);
        selectedMethods.delete(f.id);
      }

      const folioNums = validatedFolios
        .map((f) => `#${String(f.numeroFolioConsecutivo).padStart(4, '0')}`)
        .join(', ');
      showToast(
        `${validatedFolios.length} pago(s) validado(s) (${folioNums}) · Autorizó: ${authName}.`,
        'success'
      );

      if (typeof printFolioByConfig === 'function') {
        const session = typeof getSession === 'function' ? getSession() : null;
        for (const updated of validatedFolios) {
          await printFolioByConfig(updated, authName || session?.nombre || 'Cajera');
        }
      }

      await refreshCount();
      if (typeof onValidated === 'function') await onValidated(validatedFolios[0] || null);
    } catch (err) {
      showToast(err?.message || 'No se pudo validar el pago en caja.', 'error');
    } finally {
      isSubmitting = false;
      updateSelectionSummary();
    }
  }

  async function refreshCount() {
    if (!navigator.onLine) return;
    try {
      const list = await fetchPendientesValidacion();
      currentList = Array.isArray(list) ? list : [];
      updateBadge(currentList.length);
      const modal = document.getElementById('caja-validacion-modal');
      if (modal && !modal.classList.contains('hidden')) {
        renderList(currentList);
      }
    } catch {
      // Silencioso en polling de fondo
    }
  }

  function renderList(list) {
    const container = document.getElementById('caja-val-list');
    if (!container) return;
    container.innerHTML = '';

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'caja-val-empty';
      empty.textContent = 'No hay órdenes pendientes de validación en caja.';
      container.appendChild(empty);
      updateSelectionSummary();
      return;
    }

    for (const folio of list) {
      const isSelected = selectedIds.has(folio.id);
      const card = document.createElement('div');
      card.className = `caja-val-card${isSelected ? ' is-selected' : ''}`;
      card.dataset.folioId = String(folio.id);

      const reported = folio.metodoPagoReportado || folio.metodoPago || 'Efectivo';
      if (!selectedMethods.has(folio.id)) {
        selectedMethods.set(folio.id, reported);
      }
      const chosenMethod = selectedMethods.get(folio.id) || reported;
      const cliente = folio.nombreClienteOrden || folio.clienteNombre || 'Público General';
      const vendedor = folio.vendedorNombre || 'Toma de Órdenes';

      const top = document.createElement('div');
      top.className = 'caja-val-card-top';

      const checkLabel = document.createElement('label');
      checkLabel.className = 'caja-val-card-check-wrap';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'caja-val-card-check';
      chk.checked = isSelected;
      chk.setAttribute('aria-label', `Seleccionar folio ${folio.numeroFolioConsecutivo}`);
      chk.addEventListener('change', () => {
        if (chk.checked) selectedIds.add(folio.id);
        else selectedIds.delete(folio.id);
        card.classList.toggle('is-selected', chk.checked);
        updateSelectionSummary();
      });

      const left = document.createElement('div');
      left.innerHTML = `
        <div class="caja-val-folio">Folio #${String(folio.numeroFolioConsecutivo).padStart(4, '0')} · ${formatHora(folio.fechaCreacion)}</div>
        <div class="caja-val-meta">Cliente: <strong>${escapeHtml(cliente)}</strong> · Tomó: <strong>${escapeHtml(vendedor)}</strong> · Reportado: <strong>${escapeHtml(reported)}</strong></div>
      `;
      checkLabel.append(chk, left);

      const right = document.createElement('div');
      right.className = 'caja-val-total';
      right.textContent = formatMoney(folio.subtotal);
      top.append(checkLabel, right);

      const itemsBox = document.createElement('div');
      itemsBox.className = 'caja-val-items';
      for (const det of (folio.detalles || [])) {
        const line = document.createElement('div');
        const desc = det.descripcionLibre ? ` (${det.descripcionLibre})` : '';
        line.textContent = `${det.cantidad} × ${det.productoNombre || 'Artículo'}${desc} — ${formatMoney(det.importe)}`;
        itemsBox.appendChild(line);
      }

      const actions = document.createElement('div');
      actions.className = 'caja-val-actions';

      const methodGroup = document.createElement('div');
      methodGroup.className = 'caja-val-method-group';
      const label = document.createElement('label');
      label.textContent = 'Método confirmado:';
      label.style.fontSize = '0.84rem';

      const select = document.createElement('select');
      select.className = 'caja-val-select';
      for (const optVal of ['Efectivo', 'Tarjeta', 'Transferencia']) {
        const opt = document.createElement('option');
        opt.value = optVal;
        opt.textContent = optVal;
        if (optVal.toLowerCase() === chosenMethod.toLowerCase()) opt.selected = true;
        select.appendChild(opt);
      }
      select.addEventListener('change', () => {
        selectedMethods.set(folio.id, select.value);
      });
      methodGroup.append(label, select);

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'caja-val-confirm-btn';
      confirmBtn.textContent = 'Confirmar Pago en Caja';
      confirmBtn.addEventListener('click', () => {
        selectedMethods.set(folio.id, select.value);
        void executeValidation([folio]);
      });

      actions.append(methodGroup, confirmBtn);
      card.append(top, itemsBox, actions);
      container.appendChild(card);
    }

    updateSelectionSummary();
  }

  async function openModal() {
    await ensurePartialMounted();
    const modal = document.getElementById('caja-validacion-modal');
    const closeBtn = document.getElementById('btn-caja-val-close');
    const refreshBtn = document.getElementById('btn-caja-val-refresh');
    const selectAllChk = document.getElementById('caja-val-select-all');
    const batchBtn = document.getElementById('btn-caja-val-batch');

    if (modal && !modal.dataset.bound) {
      modal.dataset.bound = '1';
      const opts = signal ? { signal } : undefined;
      closeBtn?.addEventListener('click', () => modal.classList.add('hidden'), opts);
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      }, opts);
      refreshBtn?.addEventListener('click', () => refreshCount(), opts);
      selectAllChk?.addEventListener('change', () => {
        if (selectAllChk.checked) {
          for (const f of currentList) selectedIds.add(f.id);
        } else {
          selectedIds.clear();
        }
        renderList(currentList);
      }, opts);
      batchBtn?.addEventListener('click', () => {
        const chosen = currentList.filter((f) => selectedIds.has(f.id));
        void executeValidation(chosen);
      }, opts);
    }

    modal.classList.remove('hidden');
    await refreshCount();
    renderList(currentList);
  }

  if (triggerBtn) {
    triggerBtn.addEventListener('click', () => {
      openModal().catch((err) => showToast(err?.message || 'Error al abrir validación de pagos.', 'error'));
    }, signal ? { signal } : undefined);
  }

  refreshCount();
  const timerId = setInterval(refreshCount, 15000);
  if (typeof registerInterval === 'function') {
    registerInterval(timerId);
  }

  return {
    refreshCount,
    openModal
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
