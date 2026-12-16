import { apiRequest } from '../../api/httpClient.js?v=116';
import { createTablePagination } from '../../utils/tablePagination.js?v=116';
import { showToast } from '../toast.js?v=116';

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

export async function fetchFacturasAdmin({ estado = 'pendientes', q = '' } = {}) {
  const qs = new URLSearchParams();
  if (estado) qs.set('estado', estado);
  if (q) qs.set('q', q);
  return apiRequest(`/api/admin/facturas?${qs.toString()}`);
}

export async function marcarFacturaEmitidaAdmin(id) {
  return apiRequest(`/api/admin/facturas/${id}/marcar-facturada`, {
    method: 'POST'
  });
}

export function mountFacturasAdminPanel(container) {
  if (!container) return { reload: async () => {} };

  let rows = [];
  let mounted = false;
  let pagination = null;
  let tbody = null;
  let kpiPendientesEl = null;
  let kpiTotalEl = null;
  let estadoSelect = null;
  let searchInput = null;

  function renderRows() {
    if (!tbody || !pagination) return;
    tbody.innerHTML = '';

    const { pageItems } = pagination.paginate(rows);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'Sin pedidos para facturar con el filtro actual.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const item of pageItems) {
      const tr = document.createElement('tr');

      const folioTd = document.createElement('td');
      folioTd.innerHTML = `<strong>#${String(item.numeroFolioConsecutivo || item.id).padStart(4, '0')}</strong>`;
      tr.appendChild(folioTd);

      const fechaTd = document.createElement('td');
      fechaTd.textContent = formatDateTimeEs(item.fechaCreacion);
      tr.appendChild(fechaTd);

      const canalTd = document.createElement('td');
      canalTd.textContent = item.canal || 'Mostrador';
      tr.appendChild(canalTd);

      const clienteTd = document.createElement('td');
      clienteTd.textContent = item.clienteTelefono
        ? `${item.clienteNombre || 'Público General'} (${item.clienteTelefono})`
        : (item.clienteNombre || 'Público General');
      tr.appendChild(clienteTd);

      const metodoTd = document.createElement('td');
      metodoTd.textContent = item.metodoPago || 'Efectivo';
      tr.appendChild(metodoTd);

      const prodTd = document.createElement('td');
      prodTd.style.maxWidth = '260px';
      prodTd.textContent = item.productosResumen || '-';
      tr.appendChild(prodTd);

      const totalTd = document.createElement('td');
      totalTd.innerHTML = `<strong>${formatCurrency(item.subtotal)}</strong>`;
      tr.appendChild(totalTd);

      const actionTd = document.createElement('td');
      if (item.facturada) {
        const badge = document.createElement('span');
        badge.className = 'badge badge-success';
        badge.textContent = `Facturada ${item.fechaFacturada ? formatDateTimeEs(item.fechaFacturada) : ''}`;
        actionTd.appendChild(badge);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-sm btn-marcar-facturada';
        btn.textContent = 'Marcar como Facturada';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            await marcarFacturaEmitidaAdmin(item.id);
            showToast(`Folio #${item.numeroFolioConsecutivo} marcado como facturado.`, 'success');
            await reload();
          } catch (err) {
            showToast(err?.message || 'Error al marcar factura.', 'error');
            btn.disabled = false;
          }
        });
        actionTd.appendChild(btn);
      }
      tr.appendChild(actionTd);

      tbody.appendChild(tr);
    }
  }

  function ensureDom() {
    if (mounted) return;
    mounted = true;

    container.innerHTML = `
      <div class="toolbar">
        <div>
          <h3 class="card-title">Bandeja de Facturas</h3>
          <p class="card-subtitle">Pedidos marcados con Requiere Factura (excluidos de la venta ordinaria del Corte Z).</p>
        </div>
        <button id="btn-refresh-facturas-admin" type="button" class="btn btn-secondary btn-sm">Actualizar</button>
      </div>

      <div class="kpi-grid-compact" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.75rem;margin-bottom:0.85rem;">
        <div class="kpi-card">
          <span class="kpi-label">Pedidos Listados</span>
          <strong id="kpi-facturas-count" class="kpi-value">0</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Monto Total</span>
          <strong id="kpi-facturas-total" class="kpi-value">$0.00</strong>
        </div>
      </div>

      <div id="facturas-filter-toolbar" class="catalog-filter-toolbar" style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;margin-bottom:0.75rem;">
        <input id="facturas-admin-search" type="search" class="input-compact" placeholder="Buscar por folio, cliente o teléfono..." style="flex:1;min-width:220px;" />
        <select id="facturas-admin-estado" class="input-compact" aria-label="Estado de factura">
          <option value="pendientes" selected>Pendientes</option>
          <option value="facturadas">Facturadas</option>
          <option value="todas">Todas</option>
        </select>
        <button id="btn-filtrar-facturas-admin" type="button" class="btn btn-primary btn-sm">Filtrar</button>
      </div>

      <div id="facturas-table-wrap" class="table-wrap audit-folios-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Fecha</th>
              <th>Canal</th>
              <th>Cliente / Tel.</th>
              <th>Método</th>
              <th>Productos</th>
              <th>Total</th>
              <th>Estado / Acción</th>
            </tr>
          </thead>
          <tbody id="facturas-admin-table-body"></tbody>
        </table>
      </div>
    `;

    const scrollWrap = container.querySelector('#facturas-table-wrap');
    const filterToolbar = container.querySelector('#facturas-filter-toolbar');
    tbody = container.querySelector('#facturas-admin-table-body');
    kpiPendientesEl = container.querySelector('#kpi-facturas-count');
    kpiTotalEl = container.querySelector('#kpi-facturas-total');
    estadoSelect = container.querySelector('#facturas-admin-estado');
    searchInput = container.querySelector('#facturas-admin-search');

    pagination = createTablePagination({
      scrollWrap,
      itemLabel: 'facturas',
      defaultPageSize: 50,
      ariaLabel: 'Facturas por página',
      onPageChange: () => renderRows()
    });

    filterToolbar?.appendChild(pagination.pageSizeWrap);
    scrollWrap?.insertAdjacentElement('afterend', pagination.paginationBar);

    estadoSelect?.addEventListener('change', () => reload());
    container.querySelector('#btn-filtrar-facturas-admin')?.addEventListener('click', () => reload());
    container.querySelector('#btn-refresh-facturas-admin')?.addEventListener('click', () => reload());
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
      const data = await fetchFacturasAdmin({
        estado: estadoSelect?.value || 'pendientes',
        q: (searchInput?.value || '').trim()
      });
      rows = Array.isArray(data) ? data : [];
      const totalMonto = rows.reduce((acc, r) => acc + Number(r.subtotal || 0), 0);
      if (kpiPendientesEl) kpiPendientesEl.textContent = String(rows.length);
      if (kpiTotalEl) kpiTotalEl.textContent = formatCurrency(totalMonto);
      pagination?.resetPage();
      renderRows();
    } catch (err) {
      showToast(err?.message || 'Error al cargar bandeja de facturas.', 'error');
    }
  }

  return { reload };
}
