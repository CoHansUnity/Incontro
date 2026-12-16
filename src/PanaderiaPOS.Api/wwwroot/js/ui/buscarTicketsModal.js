import { buscarFoliosPeriodo, fetchFolioByNumero } from '../api/folioApi.js?v=116';
import { requestOperatorPin } from './pinPadModal.js?v=116';
import { openTicketPreviewModal } from '../utils/ticketPreview.js?v=116';
import { showToast } from './toast.js?v=116';
import { recordSuggestion, syncDatalists } from '../services/textPredictorService.js?v=116';

let partialLoaded = false;

async function ensurePartialMounted() {
  if (partialLoaded && document.getElementById('buscar-tickets-modal')) return;
  const resp = await fetch('/views/partials/buscar-tickets-modal.html?v=116');
  if (!resp.ok) throw new Error('No se pudo cargar el buscador de tickets.');
  const html = await resp.text();
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  document.body.appendChild(wrapper.firstElementChild);
  partialLoaded = true;
}

function toLocalDateStr(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

function formatMoney(v) {
  return `$${Number(v || 0).toFixed(2)}`;
}

function badgeClass(estado) {
  const e = String(estado || '').toLowerCase();
  if (e === 'pagada') return 'bt-badge bt-badge-pagada';
  if (e === 'reemplazada') return 'bt-badge bt-badge-reemplazada';
  if (e === 'cancelada') return 'bt-badge bt-badge-cancelada';
  if (e === 'enruta') return 'bt-badge bt-badge-enruta';
  return 'bt-badge bt-badge-pendiente';
}

export function createBuscarTicketsModal({ onStartEdit } = {}) {
  let currentPage = 1;
  const pageSize = 50;
  let totalCount = 0;
  let pendingEditItem = null;

  async function runSearch(page = 1) {
    currentPage = Math.max(1, page);
    const desde = document.getElementById('bt-desde')?.value || '';
    const hasta = document.getElementById('bt-hasta')?.value || '';
    const q = document.getElementById('bt-search-q')?.value?.trim() || '';
    const estado = document.getElementById('bt-estado-select')?.value || '';

    const tbody = document.getElementById('bt-results-tbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7">Buscando tickets...</td></tr>';
    }

    try {
      const res = await buscarFoliosPeriodo({ desde, hasta, q, estado, page: currentPage, pageSize });
      totalCount = Number(res?.totalCount || 0);
      renderRows(res?.items || []);
      updatePaginationUI();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="7">${err?.message || 'Error al buscar tickets.'}</td></tr>`;
    }
  }

  function updatePaginationUI() {
    const info = document.getElementById('bt-page-info');
    const prev = document.getElementById('btn-bt-prev');
    const next = document.getElementById('btn-bt-next');
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const start = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const end = Math.min(totalCount, currentPage * pageSize);
    if (info) info.textContent = `Mostrando ${start}–${end} de ${totalCount} (Página ${currentPage} de ${totalPages})`;
    if (prev) prev.disabled = currentPage <= 1;
    if (next) next.disabled = currentPage >= totalPages;
  }

  function hideReasonBox() {
    pendingEditItem = null;
    const box = document.getElementById('bt-edit-reason-box');
    const errEl = document.getElementById('bt-edit-reason-error');
    const input = document.getElementById('bt-edit-motivo-input');
    box?.classList.add('hidden');
    errEl?.classList.add('hidden');
    if (input) input.value = '';
  }

  function renderRows(items) {
    const tbody = document.getElementById('bt-results-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent = 'No se encontraron tickets en el periodo seleccionado.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const item of items) {
      const tr = document.createElement('tr');

      const tdFolio = document.createElement('td');
      tdFolio.textContent = `#${String(item.numeroFolioConsecutivo).padStart(4, '0')}`;

      const tdFecha = document.createElement('td');
      tdFecha.textContent = new Date(item.fechaCreacion).toLocaleString('es-MX');

      const tdCliente = document.createElement('td');
      tdCliente.textContent = item.nombreClienteOrden || item.clienteNombre || 'Público General';

      const tdEstado = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = badgeClass(item.estado);
      badge.textContent = item.estado;
      tdEstado.appendChild(badge);

      const tdTrace = document.createElement('td');
      const traceWrap = document.createElement('div');
      traceWrap.className = 'bt-trace';
      if (item.folioOrigenId) {
        const l = document.createElement('span');
        l.className = 'bt-trace-link';
        l.textContent = `Reemplaza a Folio ID #${item.folioOrigenId}`;
        traceWrap.appendChild(l);
      }
      if (item.folioReemplazoId) {
        const l = document.createElement('span');
        l.className = 'bt-trace-link';
        l.textContent = `Reemplazado por Folio ID #${item.folioReemplazoId}`;
        traceWrap.appendChild(l);
      }
      if (item.motivoEdicion) {
        const m = document.createElement('span');
        m.textContent = `Motivo: ${item.motivoEdicion}`;
        traceWrap.appendChild(m);
      }
      if (item.usuarioEditaNombre) {
        const u = document.createElement('span');
        u.textContent = `Editó: ${item.usuarioEditaNombre}`;
        traceWrap.appendChild(u);
      }
      if (!traceWrap.childElementCount) {
        traceWrap.textContent = '—';
      }
      tdTrace.appendChild(traceWrap);

      const tdTotal = document.createElement('td');
      tdTotal.textContent = formatMoney(item.total);

      const tdAct = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.className = 'bt-actions-cell';

      const btnView = document.createElement('button');
      btnView.type = 'button';
      btnView.className = 'btn btn-secondary btn-xs';
      btnView.textContent = 'Ver / Reimprimir';
      btnView.addEventListener('click', async () => {
        try {
          const raw = await fetchFolioByNumero(item.numeroFolioConsecutivo);
          openTicketPreviewModal(raw?.folio || raw);
        } catch (err) {
          showToast(err?.message || 'No se pudo cargar el ticket.', 'error');
        }
      });
      actWrap.appendChild(btnView);

      const canEdit = typeof onStartEdit === 'function'
        && item.estado !== 'Reemplazada'
        && item.estado !== 'Cancelada';
      if (canEdit) {
        const btnEdit = document.createElement('button');
        btnEdit.type = 'button';
        btnEdit.className = 'btn btn-primary btn-xs btn-auto';
        btnEdit.textContent = 'Editar Ticket';
        btnEdit.addEventListener('click', () => {
          pendingEditItem = item;
          const box = document.getElementById('bt-edit-reason-box');
          const lbl = document.getElementById('bt-edit-target-label');
          const input = document.getElementById('bt-edit-motivo-input');
          const errEl = document.getElementById('bt-edit-reason-error');
          if (lbl) lbl.textContent = `Editar Folio #${String(item.numeroFolioConsecutivo).padStart(4, '0')}`;
          errEl?.classList.add('hidden');
          box?.classList.remove('hidden');
          if (input) {
            input.value = '';
            input.focus();
          }
        });
        actWrap.appendChild(btnEdit);
      }

      tdAct.appendChild(actWrap);
      tr.append(tdFolio, tdFecha, tdCliente, tdEstado, tdTrace, tdTotal, tdAct);
      tbody.appendChild(tr);
    }
  }

  async function open({ desde, hasta } = {}) {
    await ensurePartialMounted();
    const modal = document.getElementById('buscar-tickets-modal');
    const desdeInput = document.getElementById('bt-desde');
    const hastaInput = document.getElementById('bt-hasta');
    const todayStr = toLocalDateStr(new Date());

    if (desdeInput && !desdeInput.value) desdeInput.value = desde || todayStr;
    else if (desdeInput && desde) desdeInput.value = desde;
    if (hastaInput && !hastaInput.value) hastaInput.value = hasta || todayStr;
    else if (hastaInput && hasta) hastaInput.value = hasta;

    if (!modal.dataset.bound) {
      modal.dataset.bound = '1';
      document.getElementById('btn-bt-close')?.addEventListener('click', () => {
        hideReasonBox();
        modal.classList.add('hidden');
      });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          hideReasonBox();
          modal.classList.add('hidden');
        }
      });
      document.getElementById('btn-bt-search')?.addEventListener('click', () => runSearch(1));
      document.getElementById('bt-search-q')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runSearch(1);
      });
      document.getElementById('bt-estado-select')?.addEventListener('change', () => runSearch(1));
      document.getElementById('btn-bt-prev')?.addEventListener('click', () => runSearch(currentPage - 1));
      document.getElementById('btn-bt-next')?.addEventListener('click', () => runSearch(currentPage + 1));

      modal.querySelectorAll('.bt-range-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = btn.dataset.range;
          const now = new Date();
          const dInput = document.getElementById('bt-desde');
          const hInput = document.getElementById('bt-hasta');
          if (r === 'today') {
            const s = toLocalDateStr(now);
            if (dInput) dInput.value = s;
            if (hInput) hInput.value = s;
          } else if (r === 'yesterday') {
            const y = new Date(now);
            y.setDate(y.getDate() - 1);
            const s = toLocalDateStr(y);
            if (dInput) dInput.value = s;
            if (hInput) hInput.value = s;
          } else if (r === '7days') {
            const w = new Date(now);
            w.setDate(w.getDate() - 6);
            if (dInput) dInput.value = toLocalDateStr(w);
            if (hInput) hInput.value = toLocalDateStr(now);
          }
          runSearch(1);
        });
      });

      document.getElementById('btn-bt-cancel-reason')?.addEventListener('click', hideReasonBox);
      document.getElementById('btn-bt-confirm-reason')?.addEventListener('click', async () => {
        if (!pendingEditItem) return;
        const motivo = (document.getElementById('bt-edit-motivo-input')?.value || '').trim();
        const errEl = document.getElementById('bt-edit-reason-error');
        if (motivo.length < 5) {
          if (errEl) {
            errEl.textContent = 'Ingresa un motivo de al menos 5 caracteres.';
            errEl.classList.remove('hidden');
          }
          return;
        }
        errEl?.classList.add('hidden');

        const pinUser = await requestOperatorPin({
          titulo: 'Autorizar Edición de Ticket',
          subtitulo: 'Ingresa PIN de Cajera, Administrador o SuperAdmin'
        });
        if (!pinUser) return;
        if (String(pinUser.rol || '').toLowerCase() === 'tomaordenes') {
          showToast('Solo Cajera, Administrador o SuperAdmin pueden editar tickets.', 'error');
          return;
        }

        try {
          const raw = await fetchFolioByNumero(pendingEditItem.numeroFolioConsecutivo);
          recordSuggestion('motivosEdicion', motivo);
          const fullFolio = raw?.folio || raw;
          const editTarget = {
            folio: fullFolio,
            motivoEdicion: motivo,
            usuarioEditaId: pinUser.usuarioId,
            usuarioEditaNombre: pinUser.nombre
          };
          hideReasonBox();
          modal.classList.add('hidden');
          await onStartEdit(editTarget);
        } catch (err) {
          showToast(err?.message || 'No se pudo cargar el ticket para edición.', 'error');
        }
      });
    }

    hideReasonBox();
    modal.classList.remove('hidden');
    await runSearch(1);
  }

  return { open };
}
