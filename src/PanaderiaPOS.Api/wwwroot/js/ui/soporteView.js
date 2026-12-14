import {
  createTicketSoporte,
  fetchTicketsSoporte,
  marcarTicketVista,
  responderTicketSoporte,
  sincronizarTicketsHub
} from '../api/soporteApi.js?v=114';
import { showToast } from './toast.js?v=114';
import { createTablePagination } from '../utils/tablePagination.js?v=114';

const MODULOS_INCONTRO = [
  'Caja POS',
  'Productos y Precios',
  'Clientes y Mayoristas',
  'Domicilio y Reparto',
  'Cortes X/Z',
  'Reportes Excel',
  'Impresión Térmica',
  'Usuarios y Permisos',
  'Otro'
];

const TIPOS_TICKET = [
  { value: 'Error', icon: '🐞', label: 'Reportar Error', sub: 'Falla o bug en la app' },
  { value: 'Mejora', icon: '🚀', label: 'Solicitar Mejora', sub: 'Nueva función o ajuste' },
  { value: 'Sugerencia', icon: '💡', label: 'Sugerencia', sub: 'Propuesta operativa' },
  { value: 'Otro', icon: '📝', label: 'Otro Asunto', sub: 'Consulta general' }
];

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateTime(val) {
  if (!val) return '-';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('es-MX');
}

function isEvaluated(t) {
  return Boolean(t.fechaEvaluacion || t.fechaRespuesta || t.estado === 'Evaluada' || t.estado === 'Resuelto');
}

function isSeen(t) {
  return Boolean(t.fechaVista) || t.estado === 'Vista' || isEvaluated(t);
}

function tipoBadgeClass(tipo) {
  const norm = String(tipo || '').toLowerCase();
  if (norm === 'error') return 'soporte-badge-error';
  if (norm === 'mejora') return 'soporte-badge-mejora';
  if (norm === 'sugerencia') return 'soporte-badge-sugerencia';
  return 'soporte-badge-otro';
}

function estadoBadgeClass(t) {
  if (isEvaluated(t)) return 'soporte-badge-evaluada';
  if (isSeen(t)) return 'soporte-badge-vista';
  return 'soporte-badge-pendiente';
}

function estadoLabel(t) {
  if (isEvaluated(t)) return t.dictamen ? `Evaluada (${t.dictamen})` : 'Evaluada';
  if (isSeen(t)) return 'Vista';
  return 'Pendiente';
}

function compressImageToJpegDataUrl(fileOrBlob, maxDim = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Error leyendo archivo.'));
    reader.readAsDataURL(fileOrBlob);
  });
}

export async function mountSoporteView(container, isSuperAdmin = false) {
  let allTickets = [];
  let searchQuery = '';
  let filterTipo = 'Todos';
  let filterEstado = 'Todos';
  let selectedTipo = 'Error';
  let evidenciaDataUrl = null;

  container.innerHTML = `
    <div class="soporte-header">
      <div>
        <h3 class="card-title">Tickets de Soporte y Mejoras</h3>
        <p class="form-hint">Buzón sincronizado con el Hub de Negocio · Reporta fallas, adjunta capturas con Ctrl + V y consulta respuestas.</p>
      </div>
      <div class="soporte-header-actions">
        <button id="btn-soporte-sync" type="button" class="btn btn-secondary btn-sm">🔄 Sincronizar con Hub</button>
        <button id="btn-soporte-new" type="button" class="btn btn-primary btn-sm">+ Nuevo Ticket</button>
      </div>
    </div>

    <div class="soporte-kpi-grid">
      <div class="soporte-kpi-card">
        <span class="soporte-kpi-label">Total Registrados</span>
        <strong id="soporte-kpi-total" class="soporte-kpi-val">0</strong>
      </div>
      <div class="soporte-kpi-card">
        <span class="soporte-kpi-label">Pendientes de Revisar</span>
        <strong id="soporte-kpi-pendientes" class="soporte-kpi-val">0</strong>
      </div>
      <div class="soporte-kpi-card">
        <span class="soporte-kpi-label">Vistos por Soporte</span>
        <strong id="soporte-kpi-vistas" class="soporte-kpi-val">0</strong>
      </div>
      <div class="soporte-kpi-card">
        <span class="soporte-kpi-label">Evaluados / Resueltos</span>
        <strong id="soporte-kpi-evaluadas" class="soporte-kpi-val">0</strong>
      </div>
    </div>

    <div class="soporte-filters">
      <input id="soporte-filter-search" type="search" class="input-compact" placeholder="Buscar por folio, título o palabra clave..." />
      <select id="soporte-filter-tipo" class="input-compact">
        <option value="Todos">Todos los tipos</option>
        <option value="Error">🐞 Error</option>
        <option value="Mejora">🚀 Mejora</option>
        <option value="Sugerencia">💡 Sugerencia</option>
        <option value="Otro">📝 Otro</option>
      </select>
      <select id="soporte-filter-estado" class="input-compact">
        <option value="Todos">Todos los estados</option>
        <option value="Pendiente">Pendientes</option>
        <option value="Vista">Vistos</option>
        <option value="Evaluada">Evaluados / Resueltos</option>
      </select>
      <button id="btn-soporte-clear-filters" type="button" class="btn btn-secondary btn-sm">Limpiar</button>
    </div>

    <div id="soporte-table-wrap" class="table-wrap audit-folios-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Folio / Fecha</th>
            <th>Tipo / Módulo / Prioridad</th>
            <th>Título y Resumen</th>
            <th>Visto</th>
            <th>Evaluación / Dictamen</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody id="soporte-tbody"></tbody>
      </table>
    </div>

    <div id="soporte-create-modal" class="soporte-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="soporte-create-title">
      <div class="soporte-modal-card">
        <div class="soporte-modal-head">
          <div>
            <h3 id="soporte-create-title" class="card-title">Nuevo Ticket de Soporte</h3>
            <p class="form-hint">Se enviará automáticamente al Hub de Negocio con alerta a Telegram.</p>
          </div>
          <button id="btn-soporte-create-close" type="button" class="btn btn-secondary btn-sm">✕ Cerrar</button>
        </div>

        <form id="soporte-create-form" class="form-stack">
          <div class="soporte-tipo-grid" id="soporte-tipo-grid">
            ${TIPOS_TICKET.map((t, idx) => `
              <button type="button" class="soporte-tipo-card ${idx === 0 ? 'active' : ''}" data-tipo="${t.value}">
                <span>${t.icon}</span>
                <strong>${t.label}</strong>
                <small class="form-hint">${t.sub}</small>
              </button>
            `).join('')}
          </div>

          <div class="form-inline form-grid-compact">
            <label class="field-label">
              Módulo
              <select id="soporte-new-modulo" class="input-compact">
                ${MODULOS_INCONTRO.map((m) => `<option value="${m}">${m}</option>`).join('')}
              </select>
            </label>
            <label class="field-label">
              Prioridad
              <select id="soporte-new-prioridad" class="input-compact">
                <option value="Baja">Baja</option>
                <option value="Media" selected>Media</option>
                <option value="Alta">Alta</option>
                <option value="Urgente">Urgente</option>
              </select>
            </label>
            <label class="field-label">
              Folio Venta # (opcional)
              <input id="soporte-new-folio-rel" type="number" min="1" class="input-compact" placeholder="Ej. 1024" />
            </label>
          </div>

          <label class="field-label">
            Título breve
            <input id="soporte-new-titulo" type="text" maxlength="160" class="input-field" placeholder="Ej. Error al imprimir ticket de domicilio" required />
          </label>

          <label class="field-label">
            Descripción detallada
            <textarea id="soporte-new-desc" rows="4" class="input-field" placeholder="Describe los pasos para reproducir la falla o la mejora solicitada..." required></textarea>
          </label>

          <div>
            <span class="field-label">Evidencia visual (Opcional · Ctrl + V)</span>
            <div id="dropPasteZone" class="soporte-drop-zone" tabindex="0">
              <div id="soporte-drop-placeholder">
                <p><strong>Presiona Ctrl + V para pegar captura de pantalla</strong></p>
                <p class="form-hint">O haz clic aquí para seleccionar una imagen desde tu equipo.</p>
              </div>
              <div id="soporte-drop-preview" class="hidden">
                <img id="soporte-preview-img" class="soporte-preview-img" alt="Vista previa de captura" />
                <div>
                  <button id="btn-soporte-remove-img" type="button" class="btn btn-secondary btn-sm">Quitar captura</button>
                </div>
              </div>
              <input id="soporte-file-input" type="file" accept="image/*" class="hidden" />
            </div>
          </div>

          <div class="soporte-header-actions">
            <button id="btn-soporte-submit" type="submit" class="btn btn-primary">Enviar Ticket</button>
            <button id="btn-soporte-cancel" type="button" class="btn btn-secondary">Cancelar</button>
          </div>
        </form>
      </div>
    </div>

    <div id="soporte-detail-modal" class="soporte-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="soporte-detail-title">
      <div class="soporte-modal-card">
        <div class="soporte-modal-head">
          <div>
            <h3 id="soporte-detail-title" class="card-title">Detalle del Ticket</h3>
            <p id="soporte-detail-sub" class="form-hint"></p>
          </div>
          <button id="btn-soporte-detail-close" type="button" class="btn btn-secondary btn-sm">✕ Cerrar</button>
        </div>
        <div id="soporte-detail-body"></div>
      </div>
    </div>
  `;

  const tbody = container.querySelector('#soporte-tbody');
  const tableWrap = container.querySelector('#soporte-table-wrap');
  const filtersBar = container.querySelector('.soporte-filters');
  const pagination = createTablePagination({
    scrollWrap: tableWrap,
    itemLabel: 'tickets',
    defaultPageSize: 50,
    ariaLabel: 'Tickets por página',
    onPageChange: () => renderTable()
  });
  if (filtersBar) {
    filtersBar.appendChild(pagination.pageSizeWrap);
  }
  if (tableWrap?.parentElement) {
    tableWrap.parentElement.insertBefore(pagination.paginationBar, tableWrap.nextSibling);
  }
  const kpiTotal = container.querySelector('#soporte-kpi-total');
  const kpiPend = container.querySelector('#soporte-kpi-pendientes');
  const kpiVistas = container.querySelector('#soporte-kpi-vistas');
  const kpiEval = container.querySelector('#soporte-kpi-evaluadas');

  const createModal = container.querySelector('#soporte-create-modal');
  const detailModal = container.querySelector('#soporte-detail-modal');
  const detailBody = container.querySelector('#soporte-detail-body');
  const detailTitle = container.querySelector('#soporte-detail-title');
  const detailSub = container.querySelector('#soporte-detail-sub');

  const dropZone = container.querySelector('#dropPasteZone');
  const fileInput = container.querySelector('#soporte-file-input');
  const dropPlaceholder = container.querySelector('#soporte-drop-placeholder');
  const dropPreview = container.querySelector('#soporte-drop-preview');
  const previewImg = container.querySelector('#soporte-preview-img');

  function setEvidencePreview(dataUrl) {
    evidenciaDataUrl = dataUrl;
    if (dataUrl) {
      previewImg.src = dataUrl;
      dropPlaceholder.classList.add('hidden');
      dropPreview.classList.remove('hidden');
    } else {
      previewImg.src = '';
      dropPreview.classList.add('hidden');
      dropPlaceholder.classList.remove('hidden');
      fileInput.value = '';
    }
  }

  async function handleImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const compressed = await compressImageToJpegDataUrl(file);
      setEvidencePreview(compressed);
      showToast('Captura adjuntada al ticket.', 'success');
    } catch (err) {
      showToast(err.message || 'No se pudo procesar la imagen', 'error');
    }
  }

  container.querySelectorAll('#soporte-tipo-grid .soporte-tipo-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTipo = btn.dataset.tipo || 'Error';
      container.querySelectorAll('#soporte-tipo-grid .soporte-tipo-card').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });
  });

  dropZone.addEventListener('click', (e) => {
    if (e.target.id === 'btn-soporte-remove-img') return;
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleImageFile(file);
  });

  container.querySelector('#btn-soporte-remove-img').addEventListener('click', (e) => {
    e.stopPropagation();
    setEvidencePreview(null);
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageFile(file);
  });

  createModal.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          handleImageFile(blob);
          break;
        }
      }
    }
  });

  function updateKpis() {
    const total = allTickets.length;
    const evaluadas = allTickets.filter(isEvaluated).length;
    const vistas = allTickets.filter((t) => !isEvaluated(t) && isSeen(t)).length;
    const pendientes = total - evaluadas - vistas;

    kpiTotal.textContent = String(total);
    kpiPend.textContent = String(pendientes);
    kpiVistas.textContent = String(vistas);
    kpiEval.textContent = String(evaluadas);
  }

  function renderTable() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allTickets.filter((t) => {
      if (filterTipo !== 'Todos' && String(t.tipo || 'Error') !== filterTipo) return false;
      if (filterEstado === 'Pendiente' && isSeen(t)) return false;
      if (filterEstado === 'Vista' && (!isSeen(t) || isEvaluated(t))) return false;
      if (filterEstado === 'Evaluada' && !isEvaluated(t)) return false;
      if (q) {
        const hay = `${t.folio || ''} ${t.titulo || ''} ${t.descripcion || ''} ${t.modulo || ''} ${t.usuarioNombre || t.creadoPor || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const { pageItems } = pagination.paginate(filtered);

    tbody.innerHTML = '';
    if (pageItems.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = 'No hay tickets que coincidan con los filtros.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const t of pageItems) {
      const tr = document.createElement('tr');
      const folioLabel = t.folio || `INC-${t.id}`;
      const snippet = String(t.descripcion || '').slice(0, 95);

      tr.innerHTML = `
        <td>
          <strong>${escapeHtml(folioLabel)}</strong>
          <div class="form-hint">${escapeHtml(formatDateTime(t.fechaCreacion))}</div>
        </td>
        <td>
          <span class="soporte-badge ${tipoBadgeClass(t.tipo)}">${escapeHtml(t.tipo || 'Error')}</span>
          <div class="form-hint">${escapeHtml(t.modulo || 'Caja POS')} · ${escapeHtml(t.prioridad || 'Media')}</div>
        </td>
        <td>
          <strong>${escapeHtml(t.titulo)}</strong>
          <div class="form-hint">${escapeHtml(snippet)}${String(t.descripcion || '').length > 95 ? '...' : ''}</div>
        </td>
        <td>
          ${t.fechaVista ? `<strong>${escapeHtml(t.vistoPorNombre || 'Soporte')}</strong><div class="form-hint">${escapeHtml(formatDateTime(t.fechaVista))}</div>` : '<span class="form-hint">Sin ver</span>'}
        </td>
        <td>
          <span class="soporte-badge ${estadoBadgeClass(t)}">${escapeHtml(estadoLabel(t))}</span>
        </td>
        <td>
          <button type="button" class="btn btn-secondary btn-sm btn-view-ticket">Ver Detalle</button>
        </td>
      `;

      tr.querySelector('.btn-view-ticket').addEventListener('click', () => openDetailModal(t));
      tbody.appendChild(tr);
    }
  }

  async function openDetailModal(ticket) {
    let current = ticket;
    if (isSuperAdmin && !ticket.fechaVista) {
      try {
        const res = await marcarTicketVista(ticket.id);
        if (res && res.fechaVista) {
          current = {
            ...ticket,
            estado: res.estado || 'Vista',
            vistoPorNombre: res.vistoPorNombre,
            fechaVista: res.fechaVista
          };
          allTickets = allTickets.map((x) => (x.id === ticket.id ? current : x));
          updateKpis();
          renderTable();
        }
      } catch {
        // No bloquear apertura si falla marcado
      }
    }

    const folioLabel = current.folio || `INC-${current.id}`;
    detailTitle.textContent = `${folioLabel} · ${current.titulo}`;
    detailSub.textContent = `${current.tipo || 'Error'} · ${current.modulo || 'Caja POS'} · Prioridad ${current.prioridad || 'Media'}`;

    const step2Class = current.fechaVista ? 'seen' : 'pending';
    const step3Class = isEvaluated(current) ? 'done' : 'pending';
    const respText = current.respuestaEvaluacion || current.respuestaSoporte || '';

    detailBody.innerHTML = `
      <div class="soporte-timeline">
        <div class="soporte-step done">
          <strong>1. Enviada</strong>
          <div class="form-hint">${escapeHtml(formatDateTime(current.fechaCreacion))}</div>
          <div>${escapeHtml(current.usuarioNombre || current.creadoPor)}</div>
        </div>
        <div class="soporte-step ${step2Class}">
          <strong>2. Vista por Soporte</strong>
          <div class="form-hint">${current.fechaVista ? escapeHtml(formatDateTime(current.fechaVista)) : 'Pendiente de revisión'}</div>
          <div>${escapeHtml(current.vistoPorNombre || 'En cola')}</div>
        </div>
        <div class="soporte-step ${step3Class}">
          <strong>3. Dictamen y Evaluación</strong>
          <div class="form-hint">${current.fechaEvaluacion ? escapeHtml(formatDateTime(current.fechaEvaluacion)) : 'Pendiente de evaluación'}</div>
          <div>${escapeHtml(current.dictamen || (isEvaluated(current) ? 'Resuelto' : 'Sin dictamen'))}</div>
        </div>
      </div>

      <div class="form-stack">
        <div>
          <strong>Descripción</strong>
          <p class="form-hint">${escapeHtml(current.descripcion)}</p>
        </div>

        ${current.evidenciaUrl ? `
          <div>
            <strong>Captura de Pantalla Adjunta</strong>
            <div>
              <a href="${escapeHtml(current.evidenciaUrl)}" target="_blank" rel="noopener">
                <img src="${escapeHtml(current.evidenciaUrl)}" class="soporte-preview-img" alt="Evidencia ${escapeHtml(folioLabel)}" />
              </a>
            </div>
          </div>
        ` : ''}

        ${respText ? `
          <div class="soporte-kpi-card">
            <span class="soporte-kpi-label">Respuesta / Dictamen (${escapeHtml(current.evaluadoPorNombre || 'Soporte')})</span>
            <p>${escapeHtml(respText)}</p>
          </div>
        ` : ''}

        ${isSuperAdmin ? `
          <form id="soporte-eval-form" class="form-stack">
            <div class="form-inline form-grid-compact">
              <label class="field-label">
                Dictamen
                <select id="soporte-eval-dictamen" class="input-compact">
                  <option value="Aprobada">Aprobada</option>
                  <option value="En Desarrollo">En Desarrollo</option>
                  <option value="Implementada">Implementada</option>
                  <option value="Resuelto">Resuelto</option>
                  <option value="Descartada">Descartada</option>
                </select>
              </label>
              <label class="field-label">
                Estado
                <select id="soporte-eval-estado" class="input-compact">
                  <option value="Evaluada">Evaluada</option>
                  <option value="En Desarrollo">En Desarrollo</option>
                  <option value="Resuelto">Resuelto</option>
                </select>
              </label>
            </div>
            <label class="field-label">
              Respuesta / Retroalimentación
              <textarea id="soporte-eval-resp" rows="3" class="input-field" required>${escapeHtml(respText)}</textarea>
            </label>
            <button type="submit" class="btn btn-primary btn-sm">Guardar Dictamen y Sincronizar</button>
          </form>
        ` : ''}
      </div>
    `;

    if (isSuperAdmin) {
      const dictSel = detailBody.querySelector('#soporte-eval-dictamen');
      if (dictSel && current.dictamen) dictSel.value = current.dictamen;
      detailBody.querySelector('#soporte-eval-form')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const dictamen = detailBody.querySelector('#soporte-eval-dictamen').value;
        const estado = detailBody.querySelector('#soporte-eval-estado').value;
        const resp = detailBody.querySelector('#soporte-eval-resp').value.trim();
        try {
          await responderTicketSoporte(current.id, resp, estado, dictamen);
          showToast('Dictamen guardado y sincronizado con el Hub.', 'success');
          detailModal.classList.add('hidden');
          await loadTickets();
        } catch (err) {
          showToast(err.message || 'No se pudo guardar el dictamen', 'error');
        }
      });
    }

    detailModal.classList.remove('hidden');
  }

  async function loadTickets() {
    try {
      allTickets = await fetchTicketsSoporte();
      updateKpis();
      renderTable();
    } catch (err) {
      showToast(err.message || 'Error al cargar tickets de soporte', 'error');
    }
  }

  container.querySelector('#btn-soporte-new').addEventListener('click', () => {
    createModal.classList.remove('hidden');
  });
  container.querySelector('#btn-soporte-create-close').addEventListener('click', () => {
    createModal.classList.add('hidden');
  });
  container.querySelector('#btn-soporte-cancel').addEventListener('click', () => {
    createModal.classList.add('hidden');
  });
  container.querySelector('#btn-soporte-detail-close').addEventListener('click', () => {
    detailModal.classList.add('hidden');
  });

  container.querySelector('#btn-soporte-sync').addEventListener('click', async () => {
    const syncBtn = container.querySelector('#btn-soporte-sync');
    syncBtn.disabled = true;
    try {
      const summary = await sincronizarTicketsHub();
      if (summary.error) {
        showToast(`Hub sin conexión: ${summary.error}`, 'warning');
      } else {
        showToast(`Sincronizado con Hub (Enviados: ${summary.ticketsPushed}, Actualizados: ${summary.ticketsUpdated}).`, 'success');
      }
      await loadTickets();
    } catch (err) {
      showToast(err.message || 'No se pudo sincronizar con el Hub', 'error');
    } finally {
      syncBtn.disabled = false;
    }
  });

  container.querySelector('#soporte-filter-search').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    pagination.resetPage();
    renderTable();
  });
  container.querySelector('#soporte-filter-tipo').addEventListener('change', (e) => {
    filterTipo = e.target.value;
    pagination.resetPage();
    renderTable();
  });
  container.querySelector('#soporte-filter-estado').addEventListener('change', (e) => {
    filterEstado = e.target.value;
    pagination.resetPage();
    renderTable();
  });
  container.querySelector('#btn-soporte-clear-filters').addEventListener('click', () => {
    searchQuery = '';
    filterTipo = 'Todos';
    filterEstado = 'Todos';
    container.querySelector('#soporte-filter-search').value = '';
    container.querySelector('#soporte-filter-tipo').value = 'Todos';
    container.querySelector('#soporte-filter-estado').value = 'Todos';
    pagination.resetPage();
    renderTable();
  });

  container.querySelector('#soporte-create-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const titulo = container.querySelector('#soporte-new-titulo').value.trim();
    const descripcion = container.querySelector('#soporte-new-desc').value.trim();
    const modulo = container.querySelector('#soporte-new-modulo').value;
    const prioridad = container.querySelector('#soporte-new-prioridad').value;
    const folioRaw = container.querySelector('#soporte-new-folio-rel').value;
    const folioRelacionado = folioRaw ? Number(folioRaw) : null;

    const submitBtn = container.querySelector('#btn-soporte-submit');
    submitBtn.disabled = true;
    try {
      const created = await createTicketSoporte({
        titulo,
        descripcion,
        folioRelacionado,
        tipo: selectedTipo,
        modulo,
        prioridad,
        evidenciaUrl: evidenciaDataUrl
      });
      showToast(`Ticket ${created.folio || ''} enviado al Hub.`, 'success');
      ev.target.reset();
      setEvidencePreview(null);
      createModal.classList.add('hidden');
      await loadTickets();
    } catch (err) {
      showToast(err.message || 'No se pudo crear el ticket', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  await loadTickets();
}
