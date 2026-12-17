import { fetchCortesHistorial } from '../api/corteApi.js?v=120';
import { downloadExcelAdministrativo, downloadExcelFueraConsecutivo, fetchPedidosProduccion } from '../api/reportesApi.js?v=120';
import { openCortePreviewModal } from '../utils/ticketPreview.js?v=120';
import { openEntregarFolioModal } from './entregarFolioModal.js?v=120';
import { showToast } from './toast.js?v=120';
import { createTablePagination } from '../utils/tablePagination.js?v=120';

function fmtMxn(v) {
  return `$${Number(v || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDt(iso) {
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

export async function mountReportesAdminPanel(container) {
  if (!container) return;
  container.innerHTML = '';

  const today = new Date().toISOString().slice(0, 10);

  const header = document.createElement('div');
  header.className = 'toolbar';
  header.innerHTML = `
    <div>
      <h3 class="card-title">Reportes Administrativos</h3>
      <p class="card-subtitle">Historial de Cortes X/Z por turno, control de pedidos/producción y exportación Excel (.xlsx)</p>
    </div>
  `;

  const filterBar = document.createElement('div');
  filterBar.className = 'form-inline';

  const desdeInput = document.createElement('input');
  desdeInput.type = 'date';
  desdeInput.className = 'input-compact';
  desdeInput.value = today;

  const hastaInput = document.createElement('input');
  hastaInput.type = 'date';
  hastaInput.className = 'input-compact';
  hastaInput.value = today;

  const btnConsultar = document.createElement('button');
  btnConsultar.type = 'button';
  btnConsultar.className = 'btn btn-secondary btn-sm';
  btnConsultar.textContent = 'Consultar';

  const btnEntregar = document.createElement('button');
  btnEntregar.type = 'button';
  btnEntregar.className = 'btn btn-secondary btn-sm';
  btnEntregar.textContent = '📦 Entregar Pedido (#Folio)';

  const btnExcel = document.createElement('button');
  btnExcel.type = 'button';
  btnExcel.className = 'btn btn-primary btn-sm btn-auto';
  btnExcel.textContent = '📊 Descargar Excel de Pedidos y Cortes (.xlsx)';

  const btnExcelFuera = document.createElement('button');
  btnExcelFuera.type = 'button';
  btnExcelFuera.className = 'btn btn-secondary btn-sm btn-auto';
  btnExcelFuera.textContent = '📄 Excel Fuera de Consecutivo / Cancelados';

  filterBar.append(desdeInput, hastaInput, btnConsultar, btnEntregar, btnExcel, btnExcelFuera);
  header.appendChild(filterBar);

  // ========================================================
  // BLOQUE 1: Historial de Cortes de Caja (Turnos X y Z)
  // ========================================================
  const cortesSection = document.createElement('section');
  cortesSection.className = 'stack-sm';

  const cortesToolbar = document.createElement('div');
  cortesToolbar.className = 'toolbar';
  const cortesTitle = document.createElement('h4');
  cortesTitle.className = 'card-title';
  cortesTitle.textContent = '1. Historial de Cortes de Caja (Turnos X y Z)';

  const tipoFilterWrap = document.createElement('div');
  tipoFilterWrap.className = 'form-inline';
  let activeTipoFilter = 'ALL';
  const tipoFilterBtns = [
    { key: 'ALL', label: 'Todos' },
    { key: 'X', label: 'Cortes X (Matutino / Vespertino)' },
    { key: 'Z', label: 'Cortes Z (Cierre del Día)' }
  ].map((opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${opt.key === 'ALL' ? 'btn-primary btn-auto' : 'btn-secondary'}`;
    b.textContent = opt.label;
    b.dataset.filter = opt.key;
    b.addEventListener('click', () => {
      activeTipoFilter = opt.key;
      cortesPagination.resetPage();
      for (const btn of tipoFilterBtns) {
        const active = btn.dataset.filter === activeTipoFilter;
        btn.className = `btn btn-sm ${active ? 'btn-primary btn-auto' : 'btn-secondary'}`;
      }
      renderCortesTable();
    });
    tipoFilterWrap.appendChild(b);
    return b;
  });

  cortesToolbar.append(cortesTitle, tipoFilterWrap);

  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'dash-kpi-grid';
  kpiGrid.innerHTML = `
    <article class="dash-kpi-card"><div class="dash-kpi-label">Total Cortes X</div><div id="rep-kpi-cx" class="dash-kpi-value">0</div></article>
    <article class="dash-kpi-card"><div class="dash-kpi-label">Total Cortes Z</div><div id="rep-kpi-cz" class="dash-kpi-value">0</div></article>
    <article class="dash-kpi-card"><div class="dash-kpi-label">Total Ventas</div><div id="rep-kpi-ventas" class="dash-kpi-value">$0.00</div></article>
    <article class="dash-kpi-card"><div class="dash-kpi-label">Diferencia Acumulada</div><div id="rep-kpi-diff" class="dash-kpi-value">$0.00</div></article>
  `;

  const cortesWrap = document.createElement('div');
  cortesWrap.className = 'table-wrap audit-folios-scroll';
  const cortesPagination = createTablePagination({
    scrollWrap: cortesWrap,
    itemLabel: 'cortes',
    defaultPageSize: 50,
    ariaLabel: 'Cortes por página',
    onPageChange: () => renderCortesTable()
  });
  tipoFilterWrap.appendChild(cortesPagination.pageSizeWrap);

  const cortesTable = document.createElement('table');
  cortesTable.className = 'data-table';
  cortesTable.innerHTML = `
    <thead>
      <tr>
        <th># Corte</th>
        <th>Tipo</th>
        <th>Turno</th>
        <th>Fecha y Hora</th>
        <th>Responsable</th>
        <th>Fondo Ini.</th>
        <th>Efectivo</th>
        <th>Tarjeta</th>
        <th>Transferencia</th>
        <th>Diferencia</th>
        <th>Por Cobrar</th>
        <th>Acción</th>
      </tr>
    </thead>
  `;
  const cortesTbody = document.createElement('tbody');
  cortesTable.appendChild(cortesTbody);
  cortesWrap.appendChild(cortesTable);
  cortesSection.append(cortesToolbar, kpiGrid, cortesWrap, cortesPagination.paginationBar);

  // ========================================================
  // BLOQUE 2: Control de Pedidos y Producción
  // ========================================================
  const pedidosSection = document.createElement('section');
  pedidosSection.className = 'stack-sm';
  const pedidosToolbar = document.createElement('div');
  pedidosToolbar.className = 'toolbar';
  const pedidosTitle = document.createElement('h4');
  pedidosTitle.className = 'card-title';
  pedidosTitle.textContent = '2. Control de Pedidos y Producción';

  const pedidosWrap = document.createElement('div');
  pedidosWrap.className = 'table-wrap audit-folios-scroll';
  const pedidosPagination = createTablePagination({
    scrollWrap: pedidosWrap,
    itemLabel: 'pedidos',
    defaultPageSize: 50,
    ariaLabel: 'Pedidos por página',
    onPageChange: () => renderPedidosTable()
  });
  pedidosToolbar.append(pedidosTitle, pedidosPagination.pageSizeWrap);

  const pedidosTable = document.createElement('table');
  pedidosTable.className = 'data-table';
  pedidosTable.innerHTML = `
    <thead>
      <tr>
        <th>#Folio</th>
        <th>Día</th>
        <th>Horario</th>
        <th>Cliente</th>
        <th>Resumen Productos</th>
        <th>Pago</th>
        <th>Tomado por</th>
        <th>Estado Entrega</th>
        <th>Día/Hora Confirmación</th>
        <th>Acción</th>
      </tr>
    </thead>
  `;
  const pedidosTbody = document.createElement('tbody');
  pedidosTable.appendChild(pedidosTbody);
  pedidosWrap.appendChild(pedidosTable);
  pedidosSection.append(pedidosToolbar, pedidosWrap, pedidosPagination.paginationBar);

  container.append(header, cortesSection, pedidosSection);

  let loadedCortes = [];
  let loadedPedidos = [];

  function renderCortesTable() {
    const filtered = activeTipoFilter === 'ALL'
      ? loadedCortes
      : loadedCortes.filter((c) => String(c.tipoCorte || '').toUpperCase() === activeTipoFilter);

    const cx = loadedCortes.filter((c) => c.tipoCorte === 'X').length;
    const cz = loadedCortes.filter((c) => c.tipoCorte === 'Z').length;
    const totalVentas = loadedCortes.reduce((s, c) => s + Number(c.totalEfectivo || 0) + Number(c.totalTarjeta || 0) + Number(c.totalTransferencia || 0), 0);
    const totalDiff = loadedCortes.reduce((s, c) => s + Number(c.diferencia || 0), 0);

    const kpiCx = kpiGrid.querySelector('#rep-kpi-cx');
    const kpiCz = kpiGrid.querySelector('#rep-kpi-cz');
    const kpiV = kpiGrid.querySelector('#rep-kpi-ventas');
    const kpiD = kpiGrid.querySelector('#rep-kpi-diff');
    if (kpiCx) kpiCx.textContent = String(cx);
    if (kpiCz) kpiCz.textContent = String(cz);
    if (kpiV) kpiV.textContent = fmtMxn(totalVentas);
    if (kpiD) kpiD.textContent = fmtMxn(totalDiff);

    const { pageItems } = cortesPagination.paginate(filtered);

    cortesTbody.innerHTML = '';
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 12;
      td.textContent = 'Sin cortes en el periodo seleccionado.';
      tr.appendChild(td);
      cortesTbody.appendChild(tr);
      return;
    }

    for (const c of pageItems) {
      const tr = document.createElement('tr');
      const vals = [
        `#${c.id}`,
        c.tipoCorte,
        c.turnoEtiqueta || '-',
        fmtDt(c.fechaCorte),
        c.usuario,
        fmtMxn(c.fondoInicial),
        fmtMxn(c.totalEfectivo),
        fmtMxn(c.totalTarjeta),
        fmtMxn(c.totalTransferencia),
        fmtMxn(c.diferencia),
        fmtMxn(c.saldosPendientesPorCobrar)
      ];
      for (const v of vals) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      }
      const actionTd = document.createElement('td');
      const btnTicket = document.createElement('button');
      btnTicket.type = 'button';
      btnTicket.className = 'btn btn-secondary btn-sm';
      btnTicket.textContent = 'Ver Ticket';
      btnTicket.addEventListener('click', () => openCortePreviewModal(c));
      actionTd.appendChild(btnTicket);
      tr.appendChild(actionTd);
      cortesTbody.appendChild(tr);
    }
  }

  function renderPedidosTable() {
    pedidosTbody.innerHTML = '';
    const { pageItems } = pedidosPagination.paginate(loadedPedidos);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 10;
      td.textContent = 'Sin pedidos registrados en el periodo seleccionado.';
      tr.appendChild(td);
      pedidosTbody.appendChild(tr);
      return;
    }

    for (const p of pageItems) {
      const tr = document.createElement('tr');
      const prodParts = [];
      if (Number(p.minis) > 0) prodParts.push(`${p.minis} Minis`);
      if (Number(p.grandes) > 0) prodParts.push(`${p.grandes} Grandes`);
      if (Number(p.virginiaMini) > 0) prodParts.push(`${p.virginiaMini} Virginia Mini`);
      if (Number(p.miniBollos) > 0) prodParts.push(`${p.miniBollos} Mini Bollos`);
      if (p.otros) prodParts.push(p.otros);

      const vals = [
        `#${p.numeroFolio}`,
        p.dia,
        p.horario,
        p.nombrePedido,
        prodParts.join(' · ') || '-',
        p.pago,
        p.tomadoPor,
        p.entregado ? 'ENTREGADO' : (p.estado === 'Cancelada' ? 'CANCELADA' : 'PENDIENTE'),
        p.fechaHoraConfirmacionEntrega ? fmtDt(p.fechaHoraConfirmacionEntrega) : '-'
      ];
      for (const v of vals) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      }
      const actionTd = document.createElement('td');
      if (!p.entregado && p.estado !== 'Cancelada') {
        const btnConf = document.createElement('button');
        btnConf.type = 'button';
        btnConf.className = 'btn btn-primary btn-sm btn-auto';
        btnConf.textContent = 'Confirmar Entrega';
        btnConf.addEventListener('click', () => {
          openEntregarFolioModal({
            initialNumero: p.numeroFolio,
            onDelivered: async () => reloadAll()
          });
        });
        actionTd.appendChild(btnConf);
      } else {
        actionTd.textContent = p.entregado ? '✓ Listo' : '-';
      }
      tr.appendChild(actionTd);
      pedidosTbody.appendChild(tr);
    }
  }

  async function reloadAll() {
    const desde = desdeInput.value || today;
    const hasta = hastaInput.value || today;
    try {
      const [cortesRes, pedidosRes] = await Promise.all([
        fetchCortesHistorial(desde, hasta),
        fetchPedidosProduccion(desde, hasta)
      ]);
      loadedCortes = Array.isArray(cortesRes) ? cortesRes : [];
      loadedPedidos = Array.isArray(pedidosRes?.pedidos) ? pedidosRes.pedidos : [];
      cortesPagination.resetPage();
      pedidosPagination.resetPage();
      renderCortesTable();
      renderPedidosTable();
    } catch (err) {
      showToast(err?.message || 'Error al cargar reportes administrativos.', 'error');
    }
  }

  btnConsultar.addEventListener('click', reloadAll);
  btnEntregar.addEventListener('click', () => openEntregarFolioModal({ onDelivered: async () => reloadAll() }));
  btnExcel.addEventListener('click', async () => {
    const desde = desdeInput.value || today;
    const hasta = hastaInput.value || today;
    btnExcel.disabled = true;
    try {
      await downloadExcelAdministrativo(desde, hasta);
      showToast('Excel de Pedidos y Cortes descargado.', 'success');
    } catch (err) {
      showToast(err?.message || 'Error al descargar Excel administrativo.', 'error');
    } finally {
      btnExcel.disabled = false;
    }
  });

  btnExcelFuera.addEventListener('click', async () => {
    const desde = desdeInput.value || today;
    const hasta = hastaInput.value || today;
    btnExcelFuera.disabled = true;
    try {
      await downloadExcelFueraConsecutivo(desde, hasta);
      showToast('Excel de Fuera de Consecutivo / Cancelados descargado.', 'success');
    } catch (err) {
      showToast(err?.message || 'Error al descargar Excel de fuera de consecutivo.', 'error');
    } finally {
      btnExcelFuera.disabled = false;
    }
  });

  await reloadAll();
}
