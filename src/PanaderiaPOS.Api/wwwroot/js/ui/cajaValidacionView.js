import { fetchPendientesValidacion, validarPagoFolioCaja } from '../api/folioApi.js?v=106';
import { showToast } from './toast.js?v=106';

let partialLoaded = false;

async function ensurePartialMounted() {
  if (partialLoaded && document.getElementById('caja-validacion-modal')) return;
  const resp = await fetch('/views/partials/caja-validacion-panel.html?v=106');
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
  printFolioByConfig,
  onValidated,
  registerInterval,
  signal
}) {
  let currentList = [];

  function updateBadge(count) {
    if (!badgeEl) return;
    const n = Number(count || 0);
    badgeEl.textContent = String(n);
    badgeEl.classList.toggle('hidden', n <= 0);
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
    const container = document.getElementById('caja-validacion-list');
    if (!container) return;
    container.innerHTML = '';

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'caja-val-empty';
      empty.textContent = 'No hay órdenes pendientes de validación en caja.';
      container.appendChild(empty);
      return;
    }

    for (const folio of list) {
      const card = document.createElement('div');
      card.className = 'caja-val-card';

      const reported = folio.metodoPagoReportado || folio.metodoPago || 'Efectivo';
      const cliente = folio.nombreClienteOrden || folio.clienteNombre || 'Público General';
      const vendedor = folio.vendedorNombre || 'Toma de Órdenes';

      const top = document.createElement('div');
      top.className = 'caja-val-card-top';

      const left = document.createElement('div');
      left.innerHTML = `
        <div class="caja-val-folio">Folio #${String(folio.numeroFolioConsecutivo).padStart(4, '0')} · ${formatHora(folio.fechaCreacion)}</div>
        <div class="caja-val-meta">Cliente: <strong>${escapeHtml(cliente)}</strong> · Tomó: <strong>${escapeHtml(vendedor)}</strong> · Reportado: <strong>${escapeHtml(reported)}</strong></div>
      `;

      const right = document.createElement('div');
      right.className = 'caja-val-total';
      right.textContent = formatMoney(folio.subtotal);
      top.append(left, right);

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
        if (optVal.toLowerCase() === reported.toLowerCase()) opt.selected = true;
        select.appendChild(opt);
      }
      methodGroup.append(label, select);

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'caja-val-confirm-btn';
      confirmBtn.textContent = 'Confirmar Pago en Caja';

      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Confirmando...';
        try {
          const res = await validarPagoFolioCaja(folio.id, {
            metodoPagoFinal: select.value
          });
          const updated = res?.folio || res;
          if (res?.ticketDocument && updated) {
            updated.ticketDocument = res.ticketDocument;
          }
          showToast(`Folio #${String(folio.numeroFolioConsecutivo).padStart(4, '0')} validado (${select.value}).`, 'success');
          if (typeof printFolioByConfig === 'function' && updated) {
            const session = typeof getSession === 'function' ? getSession() : null;
            await printFolioByConfig(updated, session?.nombre || 'Cajera');
          }
          await refreshCount();
          if (typeof onValidated === 'function') await onValidated(updated);
        } catch (err) {
          showToast(err?.message || 'No se pudo validar el pago en caja.', 'error');
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Confirmar Pago en Caja';
        }
      });

      actions.append(methodGroup, confirmBtn);
      card.append(top, itemsBox, actions);
      container.appendChild(card);
    }
  }

  async function openModal() {
    await ensurePartialMounted();
    const modal = document.getElementById('caja-validacion-modal');
    const closeBtn = document.getElementById('btn-caja-val-close');
    const refreshBtn = document.getElementById('btn-caja-val-refresh');

    if (!modal.dataset.bound) {
      modal.dataset.bound = '1';
      closeBtn?.addEventListener('click', () => modal.classList.add('hidden'));
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      });
      refreshBtn?.addEventListener('click', () => refreshCount());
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
