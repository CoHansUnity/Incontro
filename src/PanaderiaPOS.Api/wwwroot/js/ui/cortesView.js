import {
  downloadCortesExcel,
  ejecutarCorte,
  fetchCortePreviewX,
  fetchCortesHistorial,
  fetchTransferenciasTurno
} from '../api/corteApi.js?v=31';
import { verificarTransferencia } from '../api/folioApi.js?v=31';
import { printCorteTicket } from '../api/printApi.js?v=31';
import { showToast } from './toast.js?v=31';

function renderCorteSummaryBox(container, corte) {
  container.innerHTML = '';
  const lines = [
    `Rango Folios: #${corte.folioInicial} a #${corte.folioFinal}`,
    `Mostrador: $${Number(corte.totalMostrador).toFixed(2)} | Domicilio: $${Number(corte.totalDomicilio).toFixed(2)}`,
    `Efectivo: $${Number(corte.totalEfectivo).toFixed(2)} | Transferencia: $${Number(corte.totalTransferencia).toFixed(2)} | Tarjeta: $${Number(corte.totalTarjeta).toFixed(2)}`,
    `Total Precio Abierto: $${Number(corte.totalPrecioAbierto).toFixed(2)}`,
    `Pagados: ${corte.foliosPagadosCount} | Pendientes (EnRuta/Abierta): ${corte.foliosPendientesCount} | Cancelados: ${corte.foliosCanceladosCount}`
  ];

  for (const text of lines) {
    const p = document.createElement('p');
    p.textContent = text;
    container.appendChild(p);
  }
}

function createTransferenciasSection(getRange) {
  const section = document.createElement('section');
  section.className = 'stack-md transfer-reconcile-section';

  const header = document.createElement('div');
  header.className = 'toolbar';
  const title = document.createElement('h4');
  title.className = 'card-title';
  title.textContent = 'Desglose de Transferencias (ConciliaciÃ³n)';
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
        <th>AcciÃ³n</th>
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
        ? `${rows.length} transferencias Â· ${pendientes} pendiente(s) de validar`
        : `${rows.length} transferencias Â· Todas confirmadas`;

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
          r.titularTransferencia || 'â€”',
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

  actions.append(notesInput, btnX, btnZ);
  const today = new Date().toISOString().slice(0, 10);
  const transferencias = createTransferenciasSection(() => ({ desde: today, hasta: today }));
  container.append(header, summaryBox, actions, transferencias.section);

  let currentPreview = null;

  async function loadPreview() {
    try {
      currentPreview = await fetchCortePreviewX();
      renderCorteSummaryBox(summaryBox, currentPreview);
    } catch (err) {
      summaryBox.textContent = err.message || 'No se pudo calcular el corte.';
    }
    await transferencias.reload();
  }

  async function runCut(tipo) {
    try {
      const res = await ejecutarCorte(tipo, notesInput.value.trim());
      currentPreview = res.corte;
      renderCorteSummaryBox(summaryBox, res.corte);
      if (res.advertenciaPendientes) {
        showToast(res.advertenciaPendientes, 'error');
      } else {
        showToast(`Corte ${tipo} #${res.corte.id} guardado`, 'success');
      }
      try {
        await printCorteTicket(res.corte);
      } catch {
        showToast('Corte guardado, pero PrintAgent no respondiÃ³ en puerto 5155.', 'error');
      }
      notesInput.value = '';
      await transferencias.reload();
    } catch (err) {
      showToast(err.message || 'Error al ejecutar corte', 'error');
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
  excelBtn.textContent = 'Descargar Excel EstadÃ­stico (.xlsx)';

  controls.append(desdeInput, hastaInput, filterBtn, excelBtn);
  toolbar.append(title, controls);

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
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
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);
  const transferencias = createTransferenciasSection(() => ({
    desde: desdeInput.value,
    hasta: hastaInput.value
  }));
  container.append(toolbar, wrap, transferencias.section);

  async function loadHistorial() {
    tbody.innerHTML = '';
    try {
      const rows = await fetchCortesHistorial(desdeInput.value, hastaInput.value);
      if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 8;
        td.textContent = 'No hay cortes registrados en el rango seleccionado.';
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        for (const r of rows) {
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
          tbody.appendChild(tr);
        }
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar historial de cortes', 'error');
    }
    await transferencias.reload();
  }

  filterBtn.addEventListener('click', loadHistorial);
  excelBtn.addEventListener('click', async () => {
    try {
      await downloadCortesExcel(desdeInput.value, hastaInput.value);
      showToast('Excel estadÃ­stico descargado', 'success');
    } catch (err) {
      showToast(err.message || 'Error al descargar Excel', 'error');
    }
  });

  await loadHistorial();
}
