import { fetchAuditoriaFoliosRango } from '../../api/corteApi.js?v=123';
import { downloadExcelFueraConsecutivo } from '../../api/reportesApi.js?v=123';
import { createTablePagination } from '../../utils/tablePagination.js?v=123';
import { showToast } from '../toast.js?v=123';

export function mountNoCapturadosAdminPanel(container) {
  if (!container) return { reload: async () => {} };

  let missingList = [];
  let mounted = false;
  let pagination = null;
  let tbody = null;
  let kpiRangoEl = null;
  let kpiSaltosEl = null;
  let desdeInput = null;
  let hastaInput = null;

  function renderRows() {
    if (!tbody || !pagination) return;
    tbody.innerHTML = '';

    const { pageItems } = pagination.paginate(missingList);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 4;
      td.textContent = 'Secuencia íntegra: no hay folios no capturados (saltos) en el rango.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const rangoText = `${desdeInput?.value || '-'} a ${hastaInput?.value || '-'}`;
    for (const num of pageItems) {
      const tr = document.createElement('tr');

      const numTd = document.createElement('td');
      numTd.innerHTML = `<strong>#${String(num).padStart(4, '0')}</strong>`;
      tr.appendChild(numTd);

      const rangoTd = document.createElement('td');
      rangoTd.textContent = rangoText;
      tr.appendChild(rangoTd);

      const estadoTd = document.createElement('td');
      estadoTd.innerHTML = '<span class="badge badge-pending">Salto fuera de consecutivo</span>';
      tr.appendChild(estadoTd);

      const obsTd = document.createElement('td');
      obsTd.textContent = 'Número reservado que no se guardó (operación cancelada antes de confirmar o revertida).';
      tr.appendChild(obsTd);

      tbody.appendChild(tr);
    }
  }

  function ensureDom() {
    if (mounted) return;
    mounted = true;

    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 15 * 86400000).toISOString().slice(0, 10);

    container.innerHTML = `
      <div class="toolbar">
        <div>
          <h3 class="card-title">Folios No Capturados</h3>
          <p class="card-subtitle">Saltos detectados en la secuencia consecutiva dentro del periodo consultado.</p>
        </div>
        <button id="btn-refresh-no-capturados" type="button" class="btn btn-secondary btn-sm">Actualizar</button>
      </div>

      <div class="kpi-grid-compact" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.75rem;margin-bottom:0.85rem;">
        <div class="kpi-card">
          <span class="kpi-label">Rango de Folios</span>
          <strong id="kpi-nocap-rango" class="kpi-value">—</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Folios No Capturados</span>
          <strong id="kpi-nocap-count" class="kpi-value">0</strong>
        </div>
      </div>

      <div id="nocap-filter-toolbar" class="catalog-filter-toolbar" style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;margin-bottom:0.75rem;">
        <input id="nocap-desde" type="date" class="input-compact" value="${weekAgo}" aria-label="Desde" />
        <input id="nocap-hasta" type="date" class="input-compact" value="${today}" aria-label="Hasta" />
        <button id="btn-filtrar-nocap" type="button" class="btn btn-primary btn-sm">Consultar</button>
        <button id="btn-excel-nocap" type="button" class="btn btn-secondary btn-sm btn-auto">📄 Excel Fuera de Consecutivo / Cancelados</button>
      </div>

      <div id="nocap-table-wrap" class="table-wrap audit-folios-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Folio Faltante</th>
              <th>Periodo Consultado</th>
              <th>Estado</th>
              <th>Observación</th>
            </tr>
          </thead>
          <tbody id="nocap-table-body"></tbody>
        </table>
      </div>
    `;

    const scrollWrap = container.querySelector('#nocap-table-wrap');
    const filterToolbar = container.querySelector('#nocap-filter-toolbar');
    tbody = container.querySelector('#nocap-table-body');
    kpiRangoEl = container.querySelector('#kpi-nocap-rango');
    kpiSaltosEl = container.querySelector('#kpi-nocap-count');
    desdeInput = container.querySelector('#nocap-desde');
    hastaInput = container.querySelector('#nocap-hasta');

    pagination = createTablePagination({
      scrollWrap,
      itemLabel: 'saltos',
      defaultPageSize: 50,
      ariaLabel: 'Folios no capturados por página',
      onPageChange: () => renderRows()
    });

    filterToolbar?.appendChild(pagination.pageSizeWrap);
    scrollWrap?.insertAdjacentElement('afterend', pagination.paginationBar);

    container.querySelector('#btn-filtrar-nocap')?.addEventListener('click', () => reload());
    container.querySelector('#btn-refresh-no-capturados')?.addEventListener('click', () => reload());
    container.querySelector('#btn-excel-nocap')?.addEventListener('click', async () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      try {
        await downloadExcelFueraConsecutivo(desdeInput?.value || todayIso, hastaInput?.value || todayIso);
        showToast('Excel de Fuera de Consecutivo / Cancelados descargado.', 'success');
      } catch (err) {
        showToast(err?.message || 'Error al descargar Excel.', 'error');
      }
    });
  }

  async function reload() {
    ensureDom();
    try {
      const desde = desdeInput?.value || new Date().toISOString().slice(0, 10);
      const hasta = hastaInput?.value || new Date().toISOString().slice(0, 10);
      const data = await fetchAuditoriaFoliosRango(desde, hasta);
      missingList = Array.isArray(data?.foliosFaltantes) ? data.foliosFaltantes : [];
      if (kpiRangoEl) {
        kpiRangoEl.textContent = data?.folioInicial != null && data?.folioFinal != null
          ? `#${data.folioInicial} – #${data.folioFinal}`
          : '—';
      }
      if (kpiSaltosEl) kpiSaltosEl.textContent = String(missingList.length);
      pagination?.resetPage();
      renderRows();
    } catch (err) {
      showToast(err?.message || 'Error al consultar folios no capturados.', 'error');
    }
  }

  return { reload };
}
