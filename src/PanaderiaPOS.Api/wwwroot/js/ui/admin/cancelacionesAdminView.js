import { apiRequest } from '../../api/httpClient.js?v=123';
import { downloadExcelFueraConsecutivo } from '../../api/reportesApi.js?v=123';
import { createTablePagination } from '../../utils/tablePagination.js?v=123';
import { showToast } from '../toast.js?v=123';

function formatCurrency(amount) {
  return `$${Number(amount || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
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

export async function fetchHistorialCancelaciones({ desde, hasta, q } = {}) {
  const qs = new URLSearchParams();
  if (desde) qs.set('desde', desde);
  if (hasta) qs.set('hasta', hasta);
  if (q) qs.set('q', q);
  return apiRequest(`/api/admin/historial-cancelaciones?${qs.toString()}`);
}

export function mountCancelacionesAdminPanel(container) {
  if (!container) return { reload: async () => {} };

  let rows = [];
  let mounted = false;
  let pagination = null;
  let tbody = null;
  let kpiCountEl = null;
  let kpiTotalEl = null;
  let desdeInput = null;
  let hastaInput = null;
  let searchInput = null;

  function renderRows() {
    if (!tbody || !pagination) return;
    tbody.innerHTML = '';

    const { pageItems } = pagination.paginate(rows);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent = 'Sin cancelaciones registradas para el filtro actual.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const item of pageItems) {
      const tr = document.createElement('tr');

      const folioTd = document.createElement('td');
      folioTd.innerHTML = `<strong>#${String(item.numeroFolioConsecutivo || item.folioId).padStart(4, '0')}</strong>`;
      tr.appendChild(folioTd);

      const fechaCancelTd = document.createElement('td');
      fechaCancelTd.textContent = formatDateTimeEs(item.fechaCancelacion);
      tr.appendChild(fechaCancelTd);

      const tipoTd = document.createElement('td');
      tipoTd.textContent = item.tipoCanal || 'Mostrador';
      tr.appendChild(tipoTd);

      const clienteTd = document.createElement('td');
      clienteTd.textContent = item.clienteNombre || 'Público general';
      tr.appendChild(clienteTd);

      const montoTd = document.createElement('td');
      montoTd.textContent = formatCurrency(item.subtotal ?? item.total);
      tr.appendChild(montoTd);

      const autorizoTd = document.createElement('td');
      autorizoTd.textContent = item.autorizadoPor || '-';
      tr.appendChild(autorizoTd);

      const motivoTd = document.createElement('td');
      motivoTd.textContent = item.motivo || 'Sin motivo registrado';
      tr.appendChild(motivoTd);

      tbody.appendChild(tr);
    }
  }

  function ensureDom() {
    if (mounted) return;
    mounted = true;

    container.innerHTML = `
      <div class="toolbar">
        <div>
          <h3 class="card-title">Historial de Cancelaciones</h3>
          <p class="card-subtitle">Auditoría de folios cancelados, motivo registrado y cajera/admin que autorizó con NIP.</p>
        </div>
        <button id="btn-refresh-cancelaciones" type="button" class="btn btn-secondary btn-sm">Actualizar</button>
      </div>

      <div class="kpi-grid-compact" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.75rem;margin-bottom:0.85rem;">
        <div class="kpi-card">
          <span class="kpi-label">Folios Cancelados</span>
          <strong id="kpi-cancelaciones-count" class="kpi-value">0</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Monto Total Cancelado</span>
          <strong id="kpi-cancelaciones-total" class="kpi-value">$0.00</strong>
        </div>
      </div>

      <div id="cancelaciones-filter-toolbar" class="catalog-filter-toolbar">
        <input id="cancelaciones-search" type="search" class="input-compact" placeholder="Buscar por folio, motivo, usuario o cliente..." style="flex:1;min-width:220px;" />
        <input id="cancelaciones-desde" type="date" class="input-compact" aria-label="Desde" />
        <input id="cancelaciones-hasta" type="date" class="input-compact" aria-label="Hasta" />
        <button id="btn-filtrar-cancelaciones" type="button" class="btn btn-primary btn-sm">Filtrar</button>
        <div id="cancelaciones-actions-inline" class="cancelaciones-actions-inline">
          <button id="btn-excel-cancelaciones" type="button" class="btn btn-secondary btn-sm btn-auto">📄 Excel Fuera de Consecutivo / Cancelados</button>
        </div>
      </div>

      <div id="cancelaciones-table-wrap" class="table-wrap audit-folios-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Fecha Cancelación</th>
              <th>Canal</th>
              <th>Cliente</th>
              <th>Monto</th>
              <th>Autorizó (NIP)</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody id="cancelaciones-table-body"></tbody>
        </table>
      </div>
    `;

    const scrollWrap = container.querySelector('#cancelaciones-table-wrap');
    const filterToolbar = container.querySelector('#cancelaciones-actions-inline') || container.querySelector('#cancelaciones-filter-toolbar');
    tbody = container.querySelector('#cancelaciones-table-body');
    kpiCountEl = container.querySelector('#kpi-cancelaciones-count');
    kpiTotalEl = container.querySelector('#kpi-cancelaciones-total');
    desdeInput = container.querySelector('#cancelaciones-desde');
    hastaInput = container.querySelector('#cancelaciones-hasta');
    searchInput = container.querySelector('#cancelaciones-search');

    pagination = createTablePagination({
      scrollWrap,
      itemLabel: 'cancelaciones',
      defaultPageSize: 50,
      ariaLabel: 'Cancelaciones por página',
      onPageChange: () => renderRows()
    });

    filterToolbar?.appendChild(pagination.pageSizeWrap);
    scrollWrap?.insertAdjacentElement('afterend', pagination.paginationBar);

    container.querySelector('#btn-filtrar-cancelaciones')?.addEventListener('click', () => reload());
    container.querySelector('#btn-refresh-cancelaciones')?.addEventListener('click', () => reload());
    container.querySelector('#btn-excel-cancelaciones')?.addEventListener('click', async () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      try {
        await downloadExcelFueraConsecutivo(desdeInput?.value || todayIso, hastaInput?.value || todayIso);
        showToast('Excel de Fuera de Consecutivo / Cancelados descargado.', 'success');
      } catch (err) {
        showToast(err?.message || 'Error al descargar Excel.', 'error');
      }
    });
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void reload();
      }
    });
  }

  async function reload() {
    ensureDom();
    try {
      const data = await fetchHistorialCancelaciones({
        desde: desdeInput?.value || undefined,
        hasta: hastaInput?.value || undefined,
        q: (searchInput?.value || '').trim() || undefined
      });
      rows = Array.isArray(data) ? data : [];
      const totalMonto = rows.reduce((acc, r) => acc + Number(r.subtotal ?? r.total ?? 0), 0);
      if (kpiCountEl) kpiCountEl.textContent = String(rows.length);
      if (kpiTotalEl) kpiTotalEl.textContent = formatCurrency(totalMonto);
      pagination?.resetPage();
      renderRows();
    } catch (err) {
      showToast(err?.message || 'Error al cargar historial de cancelaciones.', 'error');
    }
  }

  return { reload };
}
