import {
  createTicketSoporte,
  fetchTicketsSoporte,
  responderTicketSoporte
} from '../api/soporteApi.js?v=57';
import { showToast } from './toast.js?v=57';
import { uiModal } from './uiModal.js?v=57';

export async function mountSoporteView(container, isMaestro = false) {
  container.innerHTML = '';

  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = isMaestro ? 'Bandeja de Tickets de Soporte' : 'Reportar Observación / Soporte';

  const form = document.createElement('form');
  form.className = 'form-inline form-grid-compact';

  const tituloInput = document.createElement('input');
  tituloInput.type = 'text';
  tituloInput.className = 'input-compact';
  tituloInput.placeholder = 'Título breve';
  tituloInput.required = true;

  const folioInput = document.createElement('input');
  folioInput.type = 'number';
  folioInput.className = 'input-compact';
  folioInput.placeholder = 'Folio # (opcional)';

  const descInput = document.createElement('input');
  descInput.type = 'text';
  descInput.className = 'input-compact input-wide';
  descInput.placeholder = 'Describe la observación o ajuste...';
  descInput.required = true;

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary btn-auto';
  submitBtn.textContent = 'Enviar Ticket';

  form.append(tituloInput, folioInput, descInput, submitBtn);

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>ID</th>
        <th>Estado</th>
        <th>Título</th>
        <th>Folio</th>
        <th>Creado Por</th>
        <th>Respuesta</th>
        <th>Acción</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  container.append(title, form, wrap);

  async function loadTickets() {
    tbody.innerHTML = '';
    try {
      const tickets = await fetchTicketsSoporte();
      for (const t of tickets) {
        const tr = document.createElement('tr');
        const vals = [
          `#${t.id}`,
          t.estado,
          t.titulo,
          t.folioRelacionado ? `#${t.folioRelacionado}` : '-',
          t.creadoPor,
          t.respuestaSoporte || 'Pendiente'
        ];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }

        const actionTd = document.createElement('td');
        if (isMaestro && t.estado !== 'Resuelto') {
          const replyBtn = document.createElement('button');
          replyBtn.type = 'button';
          replyBtn.className = 'btn btn-primary btn-sm btn-auto';
          replyBtn.textContent = 'Responder';
          replyBtn.addEventListener('click', async () => {
            const values = await uiModal.form({
              title: `Responder Ticket #${t.id}`,
              subtitle: t.titulo,
              submitText: 'Enviar Respuesta',
              fields: [
                {
                  name: 'respuesta',
                  label: 'Respuesta técnica',
                  type: 'text',
                  placeholder: 'Describe la solución aplicada...',
                  required: true
                },
                {
                  name: 'estado',
                  label: 'Estado del ticket',
                  type: 'select',
                  value: 'Resuelto',
                  options: ['Resuelto', 'EnRevision'],
                  required: true
                }
              ]
            });
            if (!values) return;
            try {
              await responderTicketSoporte(t.id, values.respuesta, values.estado);
              showToast(`Ticket #${t.id} actualizado`, 'success');
              await loadTickets();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          actionTd.appendChild(replyBtn);
        }
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar tickets de soporte', 'error');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await createTicketSoporte({
        titulo: tituloInput.value.trim(),
        descripcion: descInput.value.trim(),
        folioRelacionado: folioInput.value ? Number(folioInput.value) : null
      });
      showToast('Ticket de soporte enviado', 'success');
      form.reset();
      await loadTickets();
    } catch (err) {
      showToast(err.message || 'Error al crear ticket', 'error');
    }
  });

  await loadTickets();
}
