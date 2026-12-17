import {
  downloadCortesExcel,
  ejecutarCorte,
  fetchAuditoriaFoliosRango,
  fetchCortePreviewX,
  fetchCortesHistorial,
  fetchTransferenciasTurno
} from '../api/corteApi.js?v=120';
import { verificarTransferencia } from '../api/folioApi.js?v=120';
import { printCorteByConfig } from '../services/printClient.js?v=120';
import { showToast } from './toast.js?v=120';
import { uiModal } from './uiModal.js?v=120';
import { createDenominacionesCounter } from './denominacionesCounter.js?v=120';
import { openCortePreviewModal, openTicketPreviewModal } from '../utils/ticketPreview.js?v=120';
import { createTablePagination } from '../utils/tablePagination.js?v=120';
import { createBuscarTicketsModal } from './buscarTicketsModal.js?v=120';

function renderCorteSummaryBox(container, corte) {
  container.innerHTML = '';
  const fi = Number(corte.fondoInicial || 0);
  const ent = Number(corte.entradasEfectivo || 0);
  const sal = Number(corte.salidasEfectivo || 0);
  const esp = Number(corte.efectivoEsperado ?? (fi + Number(corte.totalEfectivo || 0) + ent - sal));
  const totMostrador = Number(corte.totalMostrador || 0);
  const totMesa = Number(corte.totalMesa || 0);
  const totDom = Number(corte.totalDomicilio || 0);
  const totFact = Number(corte.totalFacturasExcluidas ?? corte.totalFacturacionDescontada ?? 0);
  const totFormasPago = Number(corte.totalEfectivo || 0) + Number(corte.totalTransferencia || 0) + Number(corte.totalTarjeta || 0);
  const totGralConFact = Number(corte.totalGeneralConFacturas ?? (totMostrador + totMesa + totDom + totFact));
  const lines = [
    `Rango Folios: #${corte.folioInicial} a #${corte.folioFinal}`,
    `Fondo Inicial: $${fi.toFixed(2)} | +Entradas: $${ent.toFixed(2)} | -Salidas: $${sal.toFixed(2)} | Efectivo Esperado: $${esp.toFixed(2)}`,
    `Efectivo: $${Number(corte.totalEfectivo).toFixed(2)} | Transferencia: $${Number(corte.totalTransferencia).toFixed(2)} | Tarjeta: $${Number(corte.totalTarjeta).toFixed(2)}`,
    `TOTAL DE FORMAS DE PAGO: $${totFormasPago.toFixed(2)}`,
    `Mesas: $${totMesa.toFixed(2)}`,
    `Domicilio: $${totDom.toFixed(2)}`,
    `Mostrador: $${totMostrador.toFixed(2)}`,
    `Facturas : $${totFact.toFixed(2)}`,
    `Total Precio Abierto: $${Number(corte.totalPrecioAbierto).toFixed(2)}`,
    `Total General Informativo (Corte + Facturas): $${totGralConFact.toFixed(2)}`,
    `Ventas liquidadas 100% hoy: $${Number(corte.ventasLiquidadasHoy ?? 0).toFixed(2)} | Anticipos hoy: $${Number(corte.anticiposRecibidosHoy ?? 0).toFixed(2)} | Liquidaciones cobradas hoy: $${Number(corte.liquidacionesCobradasHoy ?? 0).toFixed(2)}`,
    `Pagados: ${corte.foliosPagadosCount} | Pendientes (EnRuta/Abierta): ${corte.foliosPendientesCount} | Cancelados: ${corte.foliosCanceladosCount}`
  ];

  for (const text of lines) {
    const p = document.createElement('p');
    p.textContent = text;
    container.appendChild(p);
  }

  const factDescontada = Number(corte.totalFacturacionDescontada || 0);
  if (factDescontada > 0) {
    const facP = document.createElement('p');
    facP.className = 'badge badge-info';
    facP.textContent = `Ventas enviadas a Facturación: -$${factDescontada.toFixed(2)} (descontadas de venta ordinaria)`;
    container.appendChild(facP);
  }

  if (Array.isArray(corte.ventasPorVendedor) && corte.ventasPorVendedor.length > 0) {
    const vendBox = document.createElement('div');
    vendBox.className = 'corte-vendedores-box';
    const vendTitle = document.createElement('h4');
    vendTitle.className = 'corte-vendedores-title';
    vendTitle.textContent = 'Ventas por Empleado';
    const vendTable = document.createElement('table');
    vendTable.className = 'data-table';
    vendTable.innerHTML = '<thead><tr><th>Empleado</th><th>Rol</th><th>Folios</th><th>Total Vendido</th></tr></thead>';
    const vendBody = document.createElement('tbody');
    for (const v of corte.ventasPorVendedor) {
      const tr = document.createElement('tr');
      const cells = [v.nombre, v.rol, String(v.cantidadFolios), `$${Number(v.totalVendido || 0).toFixed(2)}`];
      for (const cVal of cells) {
        const td = document.createElement('td');
        td.textContent = cVal;
        tr.appendChild(td);
      }
      vendBody.appendChild(tr);
    }
    vendTable.appendChild(vendBody);
    vendBox.append(vendTitle, vendTable);
    container.appendChild(vendBox);
  }

  const pendCount = Number(corte.foliosConSaldoPendienteCount ?? 0);
  const pendTotal = Number(corte.saldosPendientesPorCobrar ?? 0);
  if (pendCount > 0 || pendTotal > 0) {
    const alertP = document.createElement('p');
    alertP.className = 'badge badge-pending';
    alertP.textContent = `⚠ Saldos aún pendientes por cobrar: ${pendCount} pedido(s) · $${pendTotal.toFixed(2)}`;
    container.appendChild(alertP);
  }
}

function createTransferenciasSection(getRange) {
  const section = document.createElement('section');
  section.className = 'stack-md transfer-reconcile-section';

  const header = document.createElement('div');
  header.className = 'toolbar';
  const title = document.createElement('h4');
  title.className = 'card-title';
  title.textContent = 'Desglose de Transferencias (Conciliación)';
  const counter = document.createElement('span');
  counter.className = 'card-subtitle';
  counter.textContent = '0 transferencias';
  header.append(title, counter);

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Folio</th>
        <th>Fecha</th>
        <th>Banco</th>
        <th>Ref. / Rastreo</th>
        <th>Titular</th>
        <th>Total</th>
        <th>Estado</th>
        <th>Acción</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);
  section.append(header, wrap);

  async function reload() {
    tbody.innerHTML = '';
    try {
      const { desde, hasta } = getRange();
      const rows = await fetchTransferenciasTurno(desde, hasta);
      const pendientes = rows.filter((r) => !r.transferenciaVerificada).length;
      counter.textContent = pendientes > 0
        ? `${rows.length} transferencias · ${pendientes} pendiente(s) de validar`
        : `${rows.length} transferencias · Todas confirmadas`;

      if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 8;
        td.textContent = 'No hay pagos por transferencia en el periodo seleccionado.';
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
      }

      for (const r of rows) {
        const tr = document.createElement('tr');
        const cells = [
          `#${r.folioId}`,
          new Date(r.fecha).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }),
          r.bancoTransferencia || 'No especificado',
          r.referenciaTransferencia || 'Sin referencia',
          r.titularTransferencia || '—',
          `$${Number(r.total || 0).toFixed(2)}`
        ];
        for (const text of cells) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        }

        const estadoTd = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = r.transferenciaVerificada ? 'badge badge-ok' : 'badge badge-pending';
        badge.textContent = r.transferenciaVerificada ? 'Confirmada' : 'Pendiente';
        estadoTd.appendChild(badge);
        tr.appendChild(estadoTd);

        const accionTd = document.createElement('td');
        if (!r.transferenciaVerificada) {
          const confirmBtn = document.createElement('button');
          confirmBtn.type = 'button';
          confirmBtn.className = 'btn btn-primary btn-sm';
          confirmBtn.textContent = 'Confirmar';
          confirmBtn.addEventListener('click', async () => {
            confirmBtn.disabled = true;
            try {
              await verificarTransferencia(r.folioId);
              showToast(`Transferencia del folio #${r.folioId} confirmada.`, 'success');
              await reload();
            } catch (err) {
              confirmBtn.disabled = false;
              showToast(err.message || 'No se pudo confirmar la transferencia.', 'error');
            }
          });
          accionTd.appendChild(confirmBtn);
        } else {
          accionTd.textContent = 'Verificada';
        }
        tr.appendChild(accionTd);
        tbody.appendChild(tr);
      }
    } catch (err) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = err.message || 'Error al cargar transferencias.';
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
  }

  return { section, reload };
}

function createAuditoriaFoliosSection(getRange, { includeSummaryCard = true, includeFoliosTable = true } = {}) {
  const section = document.createElement('section');
  section.className = 'stack-md';

  const card = document.createElement('div');
  card.className = 'audit-summary-card';

  const cardHead = document.createElement('div');
  cardHead.className = 'toolbar';
  const title = document.createElement('h4');
  title.className = 'card-title';
  title.textContent = 'Auditoría de Folios del Día';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'btn btn-secondary btn-sm no-print';
  printBtn.textContent = 'Imprimir / Guardar PDF Corte';
  printBtn.addEventListener('click', () => window.print());
  cardHead.append(title, printBtn);

  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'audit-kpi-grid';

  function makeKpi(labelText, initialValue = '—') {
    const item = document.createElement('div');
    item.className = 'audit-kpi-item';
    const lbl = document.createElement('span');
    lbl.className = 'audit-kpi-label';
    lbl.textContent = labelText;
    const val = document.createElement('strong');
    val.className = 'audit-kpi-value';
    val.textContent = initialValue;
    item.append(lbl, val);
    return { item, val };
  }

  const kpiIni = makeKpi('Folio Inicial');
  const kpiFin = makeKpi('Folio Final');
  const kpiTot = makeKpi('Total Emitidos');
  const kpiSeq = makeKpi('Integridad de Secuencia');
  kpiGrid.append(kpiIni.item, kpiFin.item, kpiTot.item, kpiSeq.item);

  card.append(cardHead, kpiGrid);

  const listHeader = document.createElement('div');
  listHeader.className = 'toolbar';
  const listTitle = document.createElement('h4');
  listTitle.className = 'card-title';
  listTitle.textContent = 'Folios del Periodo (Pulsa una fila para ver detalle)';

  const filtersWrap = document.createElement('div');
  filtersWrap.className = 'audit-filter-pills no-print';
  let activeFilter = 'todos';
  let pageSize = 50;
  let currentPage = 1;
  const filterDefs = [
    { key: 'todos', label: 'Todos' },
    { key: 'cancelados', label: 'Cancelados' },
    { key: 'anticipos', label: 'Anticipos' }
  ];
  const filterButtons = new Map();
  for (const f of filterDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = f.key === activeFilter ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
    btn.textContent = f.label;
    btn.addEventListener('click', () => {
      activeFilter = f.key;
      currentPage = 1;
      for (const [k, b] of filterButtons.entries()) {
        b.className = k === activeFilter ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
      }
      renderRows();
    });
    filterButtons.set(f.key, btn);
    filtersWrap.appendChild(btn);
  }

  const pageSizeWrap = document.createElement('label');
  pageSizeWrap.className = 'audit-page-size-wrap';
  pageSizeWrap.textContent = 'Mostrar:';
  const pageSizeSelect = document.createElement('select');
  pageSizeSelect.className = 'audit-page-size-select';
  pageSizeSelect.setAttribute('aria-label', 'Folios por página');
  for (const optDef of [
    { value: '25', label: '25' },
    { value: '50', label: '50' },
    { value: '100', label: '100' },
    { value: 'all', label: 'Todos' }
  ]) {
    const opt = document.createElement('option');
    opt.value = optDef.value;
    opt.textContent = optDef.label;
    if (optDef.value === '50') opt.selected = true;
    pageSizeSelect.appendChild(opt);
  }
  pageSizeSelect.addEventListener('change', () => {
    pageSize = pageSizeSelect.value === 'all' ? Number.MAX_SAFE_INTEGER : Number(pageSizeSelect.value);
    currentPage = 1;
    renderRows();
  });
  pageSizeWrap.appendChild(pageSizeSelect);
  filtersWrap.appendChild(pageSizeWrap);

  listHeader.append(listTitle, filtersWrap);

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap audit-folios-scroll';
  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Folio</th>
        <th>Fecha</th>
        <th>Cajera</th>
        <th>Cobró</th>
        <th>Cliente / Canal</th>
        <th>Método</th>
        <th>Estado Pago</th>
        <th>Anticipo</th>
        <th>Saldo</th>
        <th>Total</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  const detailDialog = document.createElement('dialog');
  detailDialog.className = 'pos-modal';
  const detailContent = document.createElement('div');
  detailContent.className = 'stack-md';
  detailDialog.appendChild(detailContent);

  function openFolioDetail(f) {
    detailContent.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'pos-modal-header';
    const h3 = document.createElement('h3');
    h3.className = 'pos-modal-title';
    h3.textContent = `Folio #${f.consecutivo} · ${f.estadoPago}`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-secondary btn-sm';
    closeBtn.textContent = 'Cerrar';
    closeBtn.addEventListener('click', () => detailDialog.close?.());
    head.append(h3, closeBtn);

    const meta = document.createElement('p');
    meta.className = 'pos-modal-subtitle';
    meta.textContent = `${new Date(f.fechaCreacion).toLocaleString('es-MX')} · Cajera: ${f.cajera} · ${f.canal}${f.cliente ? ` · Cliente: ${f.cliente}` : ''}`;

    const ul = document.createElement('ul');
    ul.className = 'stack-sm';
    for (const d of f.detalles || []) {
      const li = document.createElement('li');
      li.textContent = `${d.cantidad} × ${d.descripcion} ($${Number(d.precioUnitario).toFixed(2)}) = $${Number(d.importe).toFixed(2)}`;
      ul.appendChild(li);
    }

    const totals = document.createElement('p');
    totals.textContent = `Total: $${Number(f.total).toFixed(2)} | Anticipo: $${Number(f.anticipo).toFixed(2)} | Saldo pendiente: $${Number(f.saldoPendiente).toFixed(2)}`;

    detailContent.append(head, meta, ul, totals);

    if (f.estado === 'Cancelada' || f.estadoPago === 'Cancelado') {
      const cancelBox = document.createElement('div');
      cancelBox.className = 'pos-modal-error';
      cancelBox.textContent = `Cancelado — Motivo: ${f.motivoCancelacion || 'Sin motivo registrado'} · Autorizó: ${f.autorizadoPor || 'N/D'}`;
      detailContent.appendChild(cancelBox);
    }

    const receiptBtn = document.createElement('button');
    receiptBtn.type = 'button';
    receiptBtn.className = 'btn btn-primary btn-sm btn-auto';
    receiptBtn.textContent = 'Ver / Reimprimir Recibo';
    receiptBtn.addEventListener('click', () => {
      detailDialog.close?.();
      openTicketPreviewModal(f);
    });
    detailContent.appendChild(receiptBtn);

    if (typeof detailDialog.showModal === 'function') {
      detailDialog.showModal();
    } else {
      detailDialog.setAttribute('open', '');
    }
  }

  let cachedFolios = [];

  const paginationBar = document.createElement('div');
  paginationBar.className = 'audit-pagination-bar no-print';
  const paginationInfo = document.createElement('span');
  paginationInfo.className = 'audit-pagination-info';
  const paginationControls = document.createElement('div');
  paginationControls.className = 'audit-pagination-controls';
  const btnPrevPage = document.createElement('button');
  btnPrevPage.type = 'button';
  btnPrevPage.className = 'btn btn-secondary btn-sm';
  btnPrevPage.textContent = 'Anterior';
  const pageIndicator = document.createElement('span');
  pageIndicator.className = 'audit-pagination-indicator';
  const btnNextPage = document.createElement('button');
  btnNextPage.type = 'button';
  btnNextPage.className = 'btn btn-secondary btn-sm';
  btnNextPage.textContent = 'Siguiente';

  btnPrevPage.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderRows();
      wrap.scrollTop = 0;
    }
  });
  btnNextPage.addEventListener('click', () => {
    currentPage += 1;
    renderRows();
    wrap.scrollTop = 0;
  });
  paginationControls.append(btnPrevPage, pageIndicator, btnNextPage);
  paginationBar.append(paginationInfo, paginationControls);

  function renderRows() {
    tbody.innerHTML = '';
    const filtered = cachedFolios.filter((f) => {
      if (activeFilter === 'cancelados') return f.estado === 'Cancelada' || f.estadoPago === 'Cancelado';
      if (activeFilter === 'anticipos') return f.estadoPago === 'Anticipo' || Number(f.saldoPendiente) > 0;
      return true;
    });

    const total = filtered.length;
    if (!total) {
      paginationInfo.textContent = 'Mostrando 0 de 0 folios';
      pageIndicator.textContent = 'Página 1 de 1';
      btnPrevPage.disabled = true;
      btnNextPage.disabled = true;

      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 10;
      td.textContent = 'No hay folios en este filtro para el periodo.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const totalPages = pageSize >= total ? 1 : Math.ceil(total / pageSize);
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = (currentPage - 1) * pageSize;
    const endIdx = Math.min(startIdx + pageSize, total);
    const pageRows = filtered.slice(startIdx, endIdx);

    paginationInfo.textContent = `Mostrando ${startIdx + 1}–${endIdx} de ${total} folios`;
    pageIndicator.textContent = `Página ${currentPage} de ${totalPages}`;
    btnPrevPage.disabled = currentPage <= 1;
    btnNextPage.disabled = currentPage >= totalPages;

    for (const f of pageRows) {
      const tr = document.createElement('tr');
      tr.className = 'audit-row-clickable';
      tr.addEventListener('click', () => openFolioDetail(f));

      const cells = [
        `#${f.consecutivo}`,
        new Date(f.fechaCreacion).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }),
        f.cajera,
        f.cobroPor || '—',
        f.cliente ? `${f.cliente} (${f.canal})` : f.canal,
        f.metodoPago || '—',
        f.estadoPago,
        `$${Number(f.anticipo).toFixed(2)}`,
        `$${Number(f.saldoPendiente).toFixed(2)}`,
        `$${Number(f.total).toFixed(2)}`
      ];

      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  async function reload() {
    try {
      const { desde, hasta } = getRange();
      const data = await fetchAuditoriaFoliosRango(desde, hasta);
      kpiIni.val.textContent = data.folioInicial != null ? `#${data.folioInicial}` : '—';
      kpiFin.val.textContent = data.folioFinal != null ? `#${data.folioFinal}` : '—';
      kpiTot.val.textContent = `${data.totalFoliosEmitidos} (Activos: ${data.foliosActivos} · Canc: ${data.foliosCancelados} · -$${Number(data.montoCancelado || 0).toFixed(2)})`;

      kpiSeq.val.innerHTML = '';
      const badge = document.createElement('span');
      if (data.secuenciaIntegra) {
        badge.className = 'badge badge-ok';
        badge.textContent = 'Secuencia íntegra (sin saltos)';
        kpiSeq.val.appendChild(badge);
      } else {
        badge.className = 'badge badge-pending';
        const missingArr = Array.isArray(data.foliosFaltantes) ? data.foliosFaltantes : [];
        const missingCount = missingArr.length;
        const missingList = missingArr.map((n) => `#${n}`).join(', ');
        badge.textContent = missingCount === 1
          ? `1 salto en consecutivo: ${missingList}`
          : `${missingCount} saltos en consecutivo: ${missingList}`;
        kpiSeq.val.appendChild(badge);
        const hint = document.createElement('div');
        hint.className = 'audit-seq-hint';
        hint.textContent = 'Número reservado que no llegó a guardarse (operación revertida o incompleta)';
        kpiSeq.val.appendChild(hint);
      }

      cachedFolios = Array.isArray(data.foliosDelDia) ? data.foliosDelDia : [];
      currentPage = 1;
      renderRows();
    } catch (err) {
      kpiTot.val.textContent = err.message || 'Error al cargar auditoría';
    }
  }

  if (includeSummaryCard) {
    section.append(card);
  }
  if (includeFoliosTable) {
    section.append(listHeader, wrap, paginationBar, detailDialog);
  }
  return { section, reload };
}

export async function mountPosCortesPanel(container) {
  container.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'toolbar';
  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = 'Cortes de Caja (X / Z)';
  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary btn-sm';
  refreshBtn.textContent = 'Actualizar Vista Previa';
  header.append(title, refreshBtn);

  const summaryBox = document.createElement('div');
  summaryBox.className = 'summary-box';

  const notesInput = document.createElement('input');
  notesInput.type = 'text';
  notesInput.className = 'input-compact input-wide';
  notesInput.placeholder = 'Notas del corte (opcional)';

  const actions = document.createElement('div');
  actions.className = 'form-inline';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.className = 'btn btn-secondary';
  btnX.textContent = 'Ejecutar Corte Parcial (X) e Imprimir';

  const btnZ = document.createElement('button');
  btnZ.type = 'button';
  btnZ.className = 'btn btn-primary btn-auto';
  btnZ.textContent = 'Ejecutar Corte Final (Z) e Imprimir';

  const btnPreviewCorte = document.createElement('button');
  btnPreviewCorte.type = 'button';
  btnPreviewCorte.className = 'btn btn-secondary';
  btnPreviewCorte.textContent = 'Ver / Imprimir Corte 80mm';
  btnPreviewCorte.addEventListener('click', () => {
    if (!currentPreview) {
      showToast('Aún no hay datos de corte cargados.', 'error');
      return;
    }
    openCortePreviewModal(currentPreview);
  });

  const arqueoCard = document.createElement('section');
  arqueoCard.className = 'cortes-arqueo-card stack-sm';
  const arqueoTitle = document.createElement('h4');
  arqueoTitle.className = 'card-title';
  arqueoTitle.textContent = 'Arqueo de Fondo de Salida (Efectivo Físico)';
  const arqueoDenomWrap = document.createElement('div');
  const arqueoDiffBadge = document.createElement('span');
  arqueoDiffBadge.className = 'arqueo-diff-badge is-exact';
  arqueoDiffBadge.textContent = 'Cuadre Exacto ($0.00)';

  arqueoCard.append(arqueoTitle, arqueoDenomWrap, arqueoDiffBadge);

  const pendingWarnBanner = document.createElement('div');
  pendingWarnBanner.id = 'cortes-por-cobrar-banner';
  pendingWarnBanner.className = 'op-panel op-panel-warn hidden';
  const pendingWarnText = document.createElement('div');
  pendingWarnText.className = 'op-panel-title';
  const btnGoPorCobrar = document.createElement('button');
  btnGoPorCobrar.type = 'button';
  btnGoPorCobrar.className = 'btn btn-secondary btn-sm';
  btnGoPorCobrar.textContent = 'Ir a Por Cobrar';
  btnGoPorCobrar.addEventListener('click', () => {
    const posBtn = document.getElementById('btn-pending-balances');
    if (posBtn) {
      posBtn.click();
    } else {
      showToast('Abre Caja POS y presiona "Por Cobrar" para liquidar los folios pendientes.', 'info');
    }
  });
  pendingWarnBanner.append(pendingWarnText, btnGoPorCobrar);

  const turnoSelect = document.createElement('select');
  turnoSelect.className = 'input-compact';
  const defaultTurno = new Date().getHours() < 15 ? 'Matutino' : 'Vespertino';
  for (const optVal of ['Matutino', 'Vespertino']) {
    const opt = document.createElement('option');
    opt.value = optVal;
    opt.textContent = `Turno ${optVal}`;
    if (optVal === defaultTurno) opt.selected = true;
    turnoSelect.appendChild(opt);
  }

  actions.append(turnoSelect, notesInput, btnX, btnZ, btnPreviewCorte);
  const today = new Date().toISOString().slice(0, 10);
  const transferencias = createTransferenciasSection(() => ({ desde: today, hasta: today }));
  const auditoria = createAuditoriaFoliosSection(() => ({ desde: today, hasta: today }));
  container.append(header, summaryBox, arqueoCard, pendingWarnBanner, actions, auditoria.section, transferencias.section);

  let currentPreview = null;

  function updatePendingWarnBanner(preview) {
    const count = Number(preview?.foliosConSaldoPendienteCount ?? 0);
    const total = Number(preview?.saldosPendientesPorCobrar ?? 0);
    const domCount = Number(preview?.pendientesDomicilioCount ?? 0);
    const valCount = Number(preview?.foliosPendientesValidacion ?? 0);
    const parts = [];
    if (count > 0) {
      const domNote = domCount > 0 ? ` (incluyendo ${domCount} reparto(s) a domicilio)` : '';
      parts.push(`Hay ${count} pedido(s) Por Cobrar ($${total.toFixed(2)}) sin liquidar en caja${domNote}.`);
    }
    if (valCount > 0) {
      parts.push(`Hay ${valCount} orden(es) de Toma de Órdenes pendientes de validar pago en caja.`);
    }
    if (parts.length > 0) {
      pendingWarnText.textContent = `⚠ Atención: ${parts.join(' ')}`;
      pendingWarnBanner.classList.remove('hidden');
    } else {
      pendingWarnBanner.classList.add('hidden');
    }
  }

  function updateArqueoDiff(contado) {
    const esperado = Number(currentPreview?.efectivoEsperado ?? 0);
    const diff = Math.round((Number(contado || 0) - esperado) * 100) / 100;
    if (Math.abs(diff) < 0.005) {
      arqueoDiffBadge.className = 'arqueo-diff-badge is-exact';
      arqueoDiffBadge.textContent = `Cuadre Exacto (Esperado: $${esperado.toFixed(2)})`;
    } else if (diff > 0) {
      arqueoDiffBadge.className = 'arqueo-diff-badge is-surplus';
      arqueoDiffBadge.textContent = `Sobrante: +$${diff.toFixed(2)} (Esperado: $${esperado.toFixed(2)})`;
    } else {
      arqueoDiffBadge.className = 'arqueo-diff-badge is-shortage';
      arqueoDiffBadge.textContent = `Faltante: -$${Math.abs(diff).toFixed(2)} (Esperado: $${esperado.toFixed(2)})`;
    }
  }

  const arqueoCounter = createDenominacionesCounter(arqueoDenomWrap, {
    label: 'Fondo de Salida Contado ($)',
    initialTotal: 0,
    onChange: (val) => updateArqueoDiff(val)
  });

  async function loadPreview() {
    try {
      currentPreview = await fetchCortePreviewX();
      renderCorteSummaryBox(summaryBox, currentPreview);
      updatePendingWarnBanner(currentPreview);
      arqueoCounter.setTotal(Number(currentPreview?.efectivoEsperado ?? 0));
      updateArqueoDiff(arqueoCounter.getTotal());
    } catch (err) {
      summaryBox.textContent = err.message || 'No se pudo calcular el corte.';
    }
    await Promise.allSettled([auditoria.reload(), transferencias.reload()]);
  }

  let isExecutingCut = false;

  async function runCut(tipo) {
    if (isExecutingCut) return;
    const pendCount = Number(currentPreview?.foliosConSaldoPendienteCount ?? 0);
    const pendTotal = Number(currentPreview?.saldosPendientesPorCobrar ?? 0);
    if (pendCount > 0) {
      const ok = await uiModal.confirm({
        title: `Saldos Por Cobrar sin liquidar ($${pendTotal.toFixed(2)})`,
        message: `Hay ${pendCount} pedido(s) Por Cobrar ($${pendTotal.toFixed(2)}) aún sin liquidar en caja. ¿Deseas generar el Corte ${tipo} de todas formas?`,
        confirmText: `Sí, generar Corte ${tipo}`,
        cancelText: 'Volver y liquidar'
      });
      if (!ok) return;
    }

    isExecutingCut = true;
    const origBtnXText = btnX.textContent;
    const origBtnZText = btnZ.textContent;
    btnX.disabled = true;
    btnZ.disabled = true;
    if (tipo === 'Z') {
      btnZ.textContent = 'Procesando Corte Z...';
    } else {
      btnX.textContent = 'Procesando Corte X...';
    }

    try {
      const fondoSalidaContado = arqueoCounter.getTotal();
      const desgloseCierreJson = arqueoCounter.getBreakdownJson();
      const mantenerFondoSiguienteTurno = false;
      const turnoEtiqueta = tipo === 'Z' ? 'Cierre del Día' : (turnoSelect.value || defaultTurno);
      const res = await ejecutarCorte(tipo, notesInput.value.trim(), {
        fondoSalidaContado,
        desgloseCierreJson,
        mantenerFondoSiguienteTurno,
        turnoEtiqueta
      });
      if (tipo === 'Z') {
        try { localStorage.removeItem('incontro_turno_local'); } catch {}
        window.dispatchEvent(new CustomEvent('incontro:corte-z-completado'));
      }
      if (res?.ticketDocument && res?.corte) {
        res.corte.ticketDocument = res.ticketDocument;
      }
      currentPreview = res.corte;
      renderCorteSummaryBox(summaryBox, res.corte);
      updatePendingWarnBanner(res.corte);
      if (res.advertenciaPendientes) {
        showToast(res.advertenciaPendientes, 'error');
      } else {
        showToast(`Corte ${tipo} #${res.corte.id} guardado`, 'success');
      }
      try {
        const printRes = await printCorteByConfig(res.corte);
        if (!printRes?.printed) {
          showToast(printRes?.reason || 'Corte guardado, pero la impresora térmica no respondió.', 'error');
        }
      } catch {
        showToast('Corte guardado, pero la impresora térmica no respondió.', 'error');
      }
      notesInput.value = '';
      await Promise.allSettled([auditoria.reload(), transferencias.reload()]);
    } catch (err) {
      showToast(err.message || 'Error al ejecutar corte', 'error');
    } finally {
      isExecutingCut = false;
      btnX.disabled = false;
      btnZ.disabled = false;
      btnX.textContent = origBtnXText;
      btnZ.textContent = origBtnZText;
    }
  }

  refreshBtn.addEventListener('click', loadPreview);
  btnX.addEventListener('click', () => runCut('X'));
  btnZ.addEventListener('click', () => runCut('Z'));

  await loadPreview();
}

export async function mountAdminCortesPanel(container) {
  container.innerHTML = '';

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 15 * 86400000).toISOString().slice(0, 10);

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = 'Cortes e Historial (X / Z)';

  const controls = document.createElement('div');
  controls.className = 'form-inline';
  const desdeInput = document.createElement('input');
  desdeInput.type = 'date';
  desdeInput.className = 'input-compact';
  desdeInput.value = weekAgo;

  const hastaInput = document.createElement('input');
  hastaInput.type = 'date';
  hastaInput.className = 'input-compact';
  hastaInput.value = today;

  const filterBtn = document.createElement('button');
  filterBtn.type = 'button';
  filterBtn.className = 'btn btn-secondary btn-sm';
  filterBtn.textContent = 'Consultar';

  const excelBtn = document.createElement('button');
  excelBtn.type = 'button';
  excelBtn.className = 'btn btn-primary btn-sm btn-auto';
  excelBtn.textContent = 'Descargar Excel Estadístico (.xlsx)';

  const adminBuscarBtn = document.createElement('button');
  adminBuscarBtn.id = 'btn-admin-buscar-tickets';
  adminBuscarBtn.type = 'button';
  adminBuscarBtn.className = 'btn btn-secondary btn-sm';
  adminBuscarBtn.textContent = 'Buscar / Auditar Tickets';
  const adminBuscarModal = createBuscarTicketsModal();
  adminBuscarBtn.addEventListener('click', () => {
    adminBuscarModal.open({ desde: desdeInput.value, hasta: hastaInput.value });
  });

  controls.append(desdeInput, hastaInput, filterBtn, adminBuscarBtn, excelBtn);
  toolbar.append(title, controls);

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap audit-folios-scroll';
  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Tipo</th>
        <th>Fecha</th>
        <th>Folios</th>
        <th>Mostrador</th>
        <th>Domicilio</th>
        <th>Efectivo</th>
        <th>Transf/Tarj</th>
        <th>Usuario</th>
        <th>Acciones</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  let cachedHistorial = [];
  const historialPagination = createTablePagination({
    scrollWrap: wrap,
    itemLabel: 'cortes',
    defaultPageSize: 50,
    ariaLabel: 'Cortes por página',
    onPageChange: () => renderHistorialRows()
  });
  controls.insertBefore(historialPagination.pageSizeWrap, filterBtn);

  const transferencias = createTransferenciasSection(() => ({
    desde: desdeInput.value,
    hasta: hastaInput.value
  }));
  const auditoria = createAuditoriaFoliosSection(() => ({
    desde: desdeInput.value,
    hasta: hastaInput.value
  }), { includeSummaryCard: false, includeFoliosTable: true });
  container.append(toolbar, auditoria.section, wrap, historialPagination.paginationBar, transferencias.section);

  function renderHistorialRows() {
    tbody.innerHTML = '';
    const { pageItems } = historialPagination.paginate(cachedHistorial);
    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 9;
      td.textContent = 'No hay cortes registrados en el rango seleccionado.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    for (const r of pageItems) {
      const tr = document.createElement('tr');
      const vals = [
        r.tipoCorte,
        new Date(r.fechaCorte).toLocaleString(),
        `#${r.folioInicial}-#${r.folioFinal}`,
        `$${Number(r.totalMostrador).toFixed(2)}`,
        `$${Number(r.totalDomicilio).toFixed(2)}`,
        `$${Number(r.totalEfectivo).toFixed(2)}`,
        `$${(Number(r.totalTransferencia) + Number(r.totalTarjeta)).toFixed(2)}`,
        r.usuario
      ];
      for (const v of vals) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      }
      const actionTd = document.createElement('td');
      const viewCorteBtn = document.createElement('button');
      viewCorteBtn.type = 'button';
      viewCorteBtn.className = 'btn btn-secondary btn-sm';
      viewCorteBtn.textContent = 'Ver / Imprimir Corte 80mm';
      viewCorteBtn.addEventListener('click', () => openCortePreviewModal(r));
      actionTd.appendChild(viewCorteBtn);
      tr.appendChild(actionTd);
      tbody.appendChild(tr);
    }
  }

  async function loadHistorial() {
    tbody.innerHTML = '';
    historialPagination.resetPage();
    try {
      const rows = await fetchCortesHistorial(desdeInput.value, hastaInput.value);
      cachedHistorial = Array.isArray(rows) ? rows : [];
      renderHistorialRows();
    } catch (err) {
      cachedHistorial = [];
      historialPagination.setEmpty();
      showToast(err.message || 'Error al cargar historial de cortes', 'error');
    }
    await Promise.allSettled([auditoria.reload(), transferencias.reload()]);
  }

  filterBtn.addEventListener('click', loadHistorial);
  excelBtn.addEventListener('click', async () => {
    try {
      await downloadCortesExcel(desdeInput.value, hastaInput.value);
      showToast('Excel estadístico descargado', 'success');
    } catch (err) {
      showToast(err.message || 'Error al descargar Excel', 'error');
    }
  });

  await loadHistorial();
}

export async function mountAuditoriaFoliosAdminPanel(container) {
  container.innerHTML = '';

  const hoy = new Date().toLocaleDateString('en-CA');
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';

  const titleWrap = document.createElement('div');
  titleWrap.innerHTML = `
    <h2 style="margin:0;">Auditoría de Folios del Día</h2>
    <p class="subtitle" style="margin:2px 0 0;">Control de secuencia, folios emitidos e integridad de numeración.</p>
  `;

  const controls = document.createElement('div');
  controls.className = 'toolbar-actions';

  const desdeInput = document.createElement('input');
  desdeInput.type = 'date';
  desdeInput.className = 'input-sm';
  desdeInput.value = hoy;

  const hastaInput = document.createElement('input');
  hastaInput.type = 'date';
  hastaInput.className = 'input-sm';
  hastaInput.value = hoy;

  const filterBtn = document.createElement('button');
  filterBtn.type = 'button';
  filterBtn.className = 'btn btn-secondary';
  filterBtn.textContent = 'Actualizar';

  controls.append(desdeInput, hastaInput, filterBtn);
  toolbar.append(titleWrap, controls);

  const auditoria = createAuditoriaFoliosSection(
    () => ({ desde: desdeInput.value, hasta: hastaInput.value }),
    { includeSummaryCard: true, includeFoliosTable: true }
  );

  container.append(toolbar, auditoria.section);
  filterBtn.addEventListener('click', () => auditoria.reload());
  await auditoria.reload();
}
