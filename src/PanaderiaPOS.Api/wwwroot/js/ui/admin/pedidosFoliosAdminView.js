import { apiRequest } from '../../api/httpClient.js?v=121';
import { createTablePagination } from '../../utils/tablePagination.js?v=121';
import { showToast } from '../toast.js?v=121';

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

export function mountPedidosFoliosAdminPanel(container) {
  if (!container) return { reload: async () => {} };

  let rows = [];
  let mounted = false;
  let pagination = null;
  let tbody = null;
  let kpiTotalEl = null;
  let kpiPendEl = null;
  let desdeInput = null;
  let hastaInput = null;
  let searchInput = null;

  function filteredRows() {
    const q = (searchInput?.value || '').trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      String(r.numeroFolio || '').includes(q) ||
      String(r.clienteNombre || '').toLowerCase().includes(q) ||
      String(r.casoOperativo || '').toLowerCase().includes(q) ||
      String(r.productosTexto || '').toLowerCase().includes(q)
    );
  }

  function renderRows() {
    if (!tbody || !pagination) return;
    tbody.innerHTML = '';

    const list = filteredRows();
    const { pageItems } = pagination.paginate(list);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'Sin folios de pedidos en el rango seleccionado.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const item of pageItems) {
      const tr = document.createElement('tr');

      const folioTd = document.createElement('td');
      folioTd.innerHTML = `<strong>#${String(item.numeroFolio || '').padStart(4, '0')}</strong>`;
      tr.appendChild(folioTd);

      const fechaTd = document.createElement('td');
      fechaTd.textContent = formatDateTimeEs(item.fechaHoraEntrega || item.fechaCreacion);
      tr.appendChild(fechaTd);

      const canalTd = document.createElement('td');
      canalTd.textContent = item.casoOperativo || 'Pedido';
      tr.appendChild(canalTd);

      const cliTd = document.createElement('td');
      cliTd.textContent = item.clienteNombre || 'Público General';
      tr.appendChild(cliTd);

      const prodTd = document.createElement('td');
      prodTd.style.maxWidth = '260px';
      prodTd.textContent = item.productosTexto || '-';
      tr.appendChild(prodTd);

      const pagoTd = document.createElement('td');
      pagoTd.textContent = `${item.estadoPago || 'Pagado'}${Number(item.saldoPendiente || 0) > 0 ? ` (${formatCurrency(item.saldoPendiente)})` : ''}`;
      tr.appendChild(pagoTd);

      const entTd = document.createElement('td');
      entTd.textContent = item.entregado ? 'Entregado' : (item.estado === 'Cancelada' ? 'Cancelado' : 'Pendiente entrega');
      tr.appendChild(entTd);

      const totTd = document.createElement('td');
      totTd.innerHTML = `<strong>${formatCurrency(item.total ?? item.saldoPendiente ?? 0)}</strong>`;
      tr.appendChild(totTd);

      tbody.appendChild(tr);
    }
  }

  function ensureDom() {
    if (mounted) return;
    mounted = true;

    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

    container.innerHTML = `
      <div class="toolbar">
        <div>
          <h3 class="card-title">Folios para Pedidos</h3>
          <p class="card-subtitle">Pedidos programados, domicilio y pasteles especiales con estado de pago y entrega.</p>
        </div>
        <button id="btn-refresh-pedidos-folios" type="button" class="btn btn-secondary btn-sm">Actualizar</button>
      </div>

      <div class="kpi-grid-compact" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.75rem;margin-bottom:0.85rem;">
        <div class="kpi-card">
          <span class="kpi-label">Folios de Pedido</span>
          <strong id="kpi-pedidos-folios-count" class="kpi-value">0</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Pendientes de Entrega</span>
          <strong id="kpi-pedidos-folios-pend" class="kpi-value">0</strong>
        </div>
      </div>

      <div id="pedidos-folios-filter-toolbar" class="catalog-filter-toolbar" style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;margin-bottom:0.75rem;">
        <input id="pedidos-folios-search" type="search" class="input-compact" placeholder="Buscar por folio, cliente, tipo o producto..." style="flex:1;min-width:220px;" />
        <input id="pedidos-folios-desde" type="date" class="input-compact" value="${weekAgo}" aria-label="Desde" />
        <input id="pedidos-folios-hasta" type="date" class="input-compact" value="${today}" aria-label="Hasta" />
        <button id="btn-filtrar-pedidos-folios" type="button" class="btn btn-primary btn-sm">Filtrar</button>
      </div>

      <div id="pedidos-folios-table-wrap" class="table-wrap audit-folios-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Fecha / Entrega</th>
              <th>Tipo</th>
              <th>Cliente</th>
              <th>Productos</th>
              <th>Estado Pago</th>
              <th>Entrega</th>
              <th>Saldo / Total</th>
            </tr>
          </thead>
          <tbody id="pedidos-folios-table-body"></tbody>
        </table>
      </div>
    `;

    const scrollWrap = container.querySelector('#pedidos-folios-table-wrap');
    const filterToolbar = container.querySelector('#pedidos-folios-filter-toolbar');
    tbody = container.querySelector('#pedidos-folios-table-body');
    kpiTotalEl = container.querySelector('#kpi-pedidos-folios-count');
    kpiPendEl = container.querySelector('#kpi-pedidos-folios-pend');
    desdeInput = container.querySelector('#pedidos-folios-desde');
    hastaInput = container.querySelector('#pedidos-folios-hasta');
    searchInput = container.querySelector('#pedidos-folios-search');

    pagination = createTablePagination({
      scrollWrap,
      itemLabel: 'pedidos',
      defaultPageSize: 50,
      ariaLabel: 'Pedidos por página',
      onPageChange: () => renderRows()
    });

    filterToolbar?.appendChild(pagination.pageSizeWrap);
    scrollWrap?.insertAdjacentElement('afterend', pagination.paginationBar);

    container.querySelector('#btn-filtrar-pedidos-folios')?.addEventListener('click', () => reload());
    container.querySelector('#btn-refresh-pedidos-folios')?.addEventListener('click', () => reload());
    searchInput?.addEventListener('input', () => {
      pagination?.resetPage();
      renderRows();
    });
  }

  async function reload() {
    ensureDom();
    try {
      const desde = desdeInput?.value || new Date().toISOString().slice(0, 10);
      const hasta = hastaInput?.value || new Date().toISOString().slice(0, 10);
      const data = await apiRequest(`/api/reportes/pedidos-produccion?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`);
      rows = Array.isArray(data?.pedidos) ? data.pedidos : [];
      const pendCount = rows.filter((p) => !p.entregado && String(p.estado || '').toLowerCase() !== 'cancelada').length;
      if (kpiTotalEl) kpiTotalEl.textContent = String(rows.length);
      if (kpiPendEl) kpiPendEl.textContent = String(pendCount);
      pagination?.resetPage();
      renderRows();
    } catch (err) {
      showToast(err?.message || 'Error al cargar folios para pedidos.', 'error');
    }
  }

  return { reload };
}
