import { confirmarEntregaFolio, fetchFolioByNumero } from '../api/folioApi.js?v=123';
import { requestOperatorPin } from './pinPadModal.js?v=123';
import { showToast } from './toast.js?v=123';

function formatMxn(v) {
  return `$${Number(v || 0).toFixed(2)}`;
}

function formatDateTimeEs(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

let dialogEl = null;
let currentOnDelivered = null;

function ensureDialog() {
  if (dialogEl && document.body.contains(dialogEl)) return dialogEl;

  dialogEl = document.createElement('dialog');
  dialogEl.id = 'entregar-folio-modal';
  dialogEl.className = 'pos-dialog modal-wide';
  dialogEl.innerHTML = `
    <div class="modal-header cliente-pedido-modal-header">
      <div>
        <h3>📦 Entregar Pedido (#Folio)</h3>
        <p class="modal-subtitle">Captura el número de folio para validar y confirmar entrega</p>
      </div>
      <button id="btn-close-entregar-folio" type="button" class="btn btn-secondary btn-sm modal-close-x">✕ Cerrar</button>
    </div>
    <form id="entregar-folio-search-form" class="form-inline">
      <input id="entregar-folio-num-input" type="number" inputmode="numeric" min="1" step="1" class="input-compact" placeholder="Número de Folio (#)..." required />
      <button type="submit" class="btn btn-primary btn-sm btn-auto">Buscar Folio</button>
    </form>
    <div id="entregar-folio-result" class="stack-sm"></div>
  `;
  document.body.appendChild(dialogEl);

  const closeBtn = dialogEl.querySelector('#btn-close-entregar-folio');
  closeBtn?.addEventListener('click', () => dialogEl.close());
  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) dialogEl.close();
  });

  const form = dialogEl.querySelector('#entregar-folio-search-form');
  const numInput = dialogEl.querySelector('#entregar-folio-num-input');
  const resultBox = dialogEl.querySelector('#entregar-folio-result');

  async function lookupAndRender(num) {
    if (!resultBox) return;
    resultBox.innerHTML = '<p class="card-subtitle">Buscando folio...</p>';
    try {
      const res = await fetchFolioByNumero(num);
      renderFolioCard(res.folio);
    } catch (err) {
      resultBox.innerHTML = `<div class="op-panel op-panel-warn"><strong>${err?.message || `No se encontró el Folio #${num}.`}</strong></div>`;
    }
  }

  function renderFolioCard(folio, confirmationBannerText = '') {
    if (!resultBox || !folio) return;
    resultBox.innerHTML = '';

    if (confirmationBannerText) {
      const okBox = document.createElement('div');
      okBox.className = 'cliente-regla-badge';
      okBox.textContent = `✓ ${confirmationBannerText}`;
      resultBox.appendChild(okBox);
    }

    if (Number(folio.saldoPendiente || 0) > 0 && folio.estado !== 'Cancelada') {
      const debtWarn = document.createElement('div');
      debtWarn.className = 'op-panel op-panel-warn';
      debtWarn.innerHTML = `<strong>⚠ ALERTA DE COBRO: Saldo pendiente de ${formatMxn(folio.saldoPendiente)} (${folio.estadoPago || 'Pendiente'}). Liquida en Caja antes de entregar.</strong>`;
      resultBox.appendChild(debtWarn);
    }

    const card = document.createElement('div');
    card.className = 'confirm-venta-summary-col stack-sm';

    const refDt = folio.fechaHoraEntrega || folio.fechaCreacion;
    const header = document.createElement('div');
    header.className = 'mesa-card-header';
    header.innerHTML = `<span>Folio #${folio.numeroFolioConsecutivo} · ${folio.clienteNombre || 'Público General'}</span><strong>${formatMxn(folio.subtotal)}</strong>`;

    const meta = document.createElement('div');
    meta.className = 'card-subtitle';
    meta.textContent = `Día/Hora: ${formatDateTimeEs(refDt)} · Caso: ${folio.casoOperativo || folio.tipoCanal} · Tomado por: ${folio.tomadoPorNombre || 'Mostrador'}`;

    const pagoLine = document.createElement('div');
    pagoLine.className = 'card-subtitle';
    pagoLine.textContent = `Estatus Pago: ${folio.estado === 'Cancelada' ? 'CANCELADA' : folio.estadoPago} · Saldo: ${formatMxn(folio.saldoPendiente)}`;

    const itemsBox = document.createElement('div');
    itemsBox.className = 'stack-sm';
    for (const d of folio.detalles || []) {
      const row = document.createElement('div');
      const rawDesc = d.descripcionLibre || d.productoNombre || 'Producto';
      const parts = rawDesc.split(' | ').map((s) => s.trim()).filter(Boolean);
      const mainLine = document.createElement('div');
      mainLine.textContent = `${Number(d.cantidad)} × ${parts[0] || rawDesc} (${formatMxn(d.importe)})`;
      row.appendChild(mainLine);
      for (const seg of parts.slice(1)) {
        const segEl = document.createElement('div');
        const isSabor = /^(Sabor|Tamaño|Presentación)\s*:/i.test(seg);
        segEl.className = isSabor ? 'item-variant-sabor' : 'item-extras-line';
        segEl.textContent = seg;
        row.appendChild(segEl);
      }
      itemsBox.appendChild(row);
    }

    const statusLine = document.createElement('div');
    statusLine.className = 'op-badge';
    if (folio.estado === 'Cancelada') {
      statusLine.textContent = 'Estado: FOLIO CANCELADO (No entregable)';
    } else if (folio.entregado) {
      statusLine.textContent = `Estado: ENTREGADO el ${formatDateTimeEs(folio.fechaHoraConfirmacionEntrega)} hrs (${folio.entregadoPorNombre || 'Cajera'})`;
    } else {
      statusLine.textContent = 'Estado: PENDIENTE DE ENTREGA';
    }

    card.append(header, meta, pagoLine, itemsBox, statusLine);
    resultBox.appendChild(card);

    if (!folio.entregado && folio.estado !== 'Cancelada') {
      const btnConfirm = document.createElement('button');
      btnConfirm.type = 'button';
      btnConfirm.className = 'btn btn-primary btn-auto btn-confirm-exec';
      btnConfirm.textContent = '✓ Confirmar Entrega Ahora (requiere NIP)';
      btnConfirm.addEventListener('click', async () => {
        const pinRes = await requestOperatorPin({
          titulo: 'NIP de Cajera para Entrega',
          subtitulo: `Ingresa el NIP de Cajera o Administrador para entregar el folio #${folio.numeroFolioConsecutivo}.`,
          allowedRoles: ['Cajera', 'Administrador', 'SuperAdmin']
        });
        if (!pinRes?.pin) return;

        btnConfirm.disabled = true;
        btnConfirm.textContent = 'Confirmando entrega...';
        try {
          const res = await confirmarEntregaFolio(folio.numeroFolioConsecutivo, pinRes.pin);
          renderFolioCard(res.folio, res.mensaje);
          showToast(res.mensaje, 'success');
          if (typeof currentOnDelivered === 'function') {
            await currentOnDelivered(res.folio);
          }
        } catch (err) {
          showToast(err?.message || 'No se pudo confirmar la entrega.', 'error');
          btnConfirm.disabled = false;
          btnConfirm.textContent = '✓ Confirmar Entrega Ahora (requiere NIP)';
        }
      });
      const nipHint = document.createElement('p');
      nipHint.className = 'card-subtitle';
      nipHint.style.marginTop = '6px';
      nipHint.textContent = 'Al pulsar se solicitará NIP de Cajera o Administrador.';
      resultBox.append(btnConfirm, nipHint);
    }
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = Number(numInput?.value || 0);
    if (!Number.isInteger(num) || num <= 0) {
      showToast('Ingresa un número de folio válido.', 'error');
      return;
    }
    await lookupAndRender(num);
  });

  dialogEl._lookupAndRender = lookupAndRender;
  return dialogEl;
}

export function openEntregarFolioModal({ initialNumero = null, onDelivered = null } = {}) {
  const dlg = ensureDialog();
  currentOnDelivered = onDelivered;
  const numInput = dlg.querySelector('#entregar-folio-num-input');
  const resultBox = dlg.querySelector('#entregar-folio-result');
  if (resultBox) resultBox.innerHTML = '';
  if (numInput) numInput.value = initialNumero ? String(initialNumero) : '';
  if (!dlg.open) dlg.showModal();
  requestAnimationFrame(() => {
    numInput?.focus();
    if (initialNumero && typeof dlg._lookupAndRender === 'function') {
      dlg._lookupAndRender(Number(initialNumero));
    }
  });
}
