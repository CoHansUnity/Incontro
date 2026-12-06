import { createMovimientoInterno, fetchMovimientosInternos } from '../api/corteApi.js?v=31';
import { showToast } from './toast.js?v=31';

export async function mountMovimientosView(container) {
  container.innerHTML = '';

  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = 'Control Interno (Exclusivo Maestro)';

  const form = document.createElement('form');
  form.className = 'form-inline form-grid-compact';

  const concepto = document.createElement('input');
  concepto.type = 'text';
  concepto.className = 'input-compact';
  concepto.placeholder = 'Concepto';
  concepto.required = true;

  const tipo = document.createElement('select');
  tipo.className = 'input-compact';
  for (const t of ['Bono', 'HoraExtra', 'PagoSocio', 'Otro']) {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = t;
    tipo.appendChild(opt);
  }

  const monto = document.createElement('input');
  monto.type = 'number';
  monto.step = '0.01';
  monto.min = '0';
  monto.className = 'input-compact';
  monto.placeholder = 'Monto ($)';
  monto.required = true;

  const beneficiario = document.createElement('input');
  beneficiario.type = 'text';
  beneficiario.className = 'input-compact';
  beneficiario.placeholder = 'Beneficiario';
  beneficiario.required = true;

  const notas = document.createElement('input');
  notas.type = 'text';
  notas.className = 'input-compact';
  notas.placeholder = 'Notas (opcional)';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary btn-auto';
  submitBtn.textContent = 'Registrar Movimiento';

  form.append(concepto, tipo, monto, beneficiario, notas, submitBtn);

  const totalsBox = document.createElement('div');
  totalsBox.className = 'summary-box';

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Fecha</th>
        <th>Tipo</th>
        <th>Concepto</th>
        <th>Beneficiario</th>
        <th>Monto</th>
        <th>Notas</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  container.append(title, form, totalsBox, wrap);

  async function loadData() {
    tbody.innerHTML = '';
    try {
      const data = await fetchMovimientosInternos(monthAgo, today);
      const totalsText = data.totalesPorTipo?.length
        ? data.totalesPorTipo.map((t) => `${t.tipo}: $${Number(t.total).toFixed(2)}`).join(' | ')
        : 'Sin movimientos en los Ãºltimos 30 dÃ­as.';
      totalsBox.textContent = `Totales por tipo: ${totalsText}`;

      for (const m of data.movimientos || []) {
        const tr = document.createElement('tr');
        const vals = [
          new Date(m.fechaHora).toLocaleString(),
          m.tipo,
          m.concepto,
          m.beneficiario,
          `$${Number(m.monto).toFixed(2)}`,
          m.notas || ''
        ];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar movimientos internos', 'error');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await createMovimientoInterno({
        concepto: concepto.value.trim(),
        tipo: tipo.value,
        monto: Number(monto.value),
        beneficiario: beneficiario.value.trim(),
        notas: notas.value.trim()
      });
      showToast('Movimiento interno registrado', 'success');
      form.reset();
      await loadData();
    } catch (err) {
      showToast(err.message || 'Error al registrar movimiento', 'error');
    }
  });

  await loadData();
}
