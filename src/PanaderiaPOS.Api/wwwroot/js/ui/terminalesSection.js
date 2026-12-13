import { deleteTerminal, fetchTerminales, revocarTerminal } from '../api/usuariosApi.js?v=108';
import { createTerminalesWizard } from './terminalesWizard.js?v=108';
import { showToast } from './toast.js?v=108';
import { uiModal } from './uiModal.js?v=108';
import { createTablePagination } from '../utils/tablePagination.js?v=108';

function formatShortDate(isoDate) {
  if (!isoDate) return 'Sin accesos aún';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Sin accesos aún';
  const datePart = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }).replace('.', '');
  const timePart = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${datePart} · ${timePart}`;
}

function parseUserAgent(ua) {
  const raw = ua || '';
  if (!raw || /powershell|curl|invoke-restmethod|python/i.test(raw)) {
    return { icon: '\u{1F527}', label: 'Cliente API / Prueba' };
  }

  let os = 'Equipo';
  if (/ipad/i.test(raw)) os = 'iPad';
  else if (/iphone/i.test(raw)) os = 'iPhone';
  else if (/android/i.test(raw)) os = 'Android';
  else if (/windows/i.test(raw)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(raw)) os = 'Mac';
  else if (/linux/i.test(raw)) os = 'Linux';

  let browser = 'Navegador';
  if (/edg\//i.test(raw)) browser = 'Edge';
  else if (/chrome|crios/i.test(raw)) browser = 'Chrome';
  else if (/safari/i.test(raw) && !/chrome/i.test(raw)) browser = 'Safari';
  else if (/firefox/i.test(raw)) browser = 'Firefox';

  const icon = os === 'Android' || os === 'iPad' || os === 'iPhone' ? '\u{1F4F1}' : '\u{1F4BB}';
  return { icon, label: `${os} · ${browser}` };
}

function ensureWizardModal() {
  let existing = document.getElementById('pairing-wizard-modal');
  if (existing) return existing;

  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div id="pairing-wizard-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="wiz-title">
      <div class="card wizard-modal-card">
        <div class="toolbar">
          <h3 id="wiz-title" class="card-title">Vincular Nuevo Dispositivo</h3>
          <button id="btn-wiz-close" type="button" class="btn btn-secondary btn-sm">Cerrar</button>
        </div>

        <div class="wizard-steps-bar">
          <span id="wiz-pill-1" class="wizard-step-pill active">1. Equipo</span>
          <span id="wiz-pill-2" class="wizard-step-pill">2. Código y QR</span>
          <span id="wiz-pill-3" class="wizard-step-pill">3. Listo</span>
        </div>

        <div id="wizard-step-1">
          <div class="form-group">
            <label for="wiz-device-name">Nombre del dispositivo</label>
            <input id="wiz-device-name" type="text" class="input-compact" placeholder="Ej. Tablet Mostrador 1" />
          </div>
          <div class="wizard-type-toggle">
            <button id="wiz-type-pos" type="button" class="btn btn-secondary btn-sm">Tablet de Caja</button>
            <button id="wiz-type-admin" type="button" class="btn btn-secondary btn-sm">Móvil Administración</button>
          </div>
          <button id="btn-wiz-generate" type="button" class="btn btn-primary">
            Generar Código y QR
          </button>
        </div>

        <div id="wizard-step-2" class="hidden">
          <div class="wizard-code-box">
            <div>Código temporal de vinculación</div>
            <div id="wiz-code-display" class="wizard-code-big">INC-XXXX</div>
            <small id="wiz-countdown">Válido por 30:00</small>
          </div>
          <div id="wiz-qr-container" class="wizard-qr-wrap"></div>
          <button id="btn-wiz-copy-link" type="button" class="btn btn-secondary">Copiar Enlace Directo</button>
          <p class="card-subtitle">Esperando confirmación del dispositivo en vivo...</p>
        </div>

        <div id="wizard-step-3" class="hidden">
          <div class="wizard-success-box">
            <h3>¡Dispositivo vinculado y listo para operar!</h3>
            <p id="wiz-success-name"></p>
          </div>
          <button id="btn-wiz-done" type="button" class="btn btn-primary">Finalizar</button>
        </div>
      </div>
    </div>
  `;
  const modalEl = wrapper.firstElementChild;
  document.body.appendChild(modalEl);
  return modalEl;
}

export function normalizeListResponse(payload, candidateKeys = []) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  const keys = [...candidateKeys, 'items', 'Items', 'data', 'Data'];
  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

export function mountTerminalesSection(hostEl, { onCountChange } = {}) {
  if (!hostEl) return { reload: async () => {} };

  if (!hostEl.dataset.mounted) {
    hostEl.dataset.mounted = 'true';
    hostEl.innerHTML = `
      <div class="sa-section-header">
        <div>
          <div class="sa-section-title-group">
            <h2 class="sa-section-title">Terminales Autorizadas</h2>
            <span class="sa-count-pill js-terminals-count">0 activas · 0 revocadas</span>
          </div>
          <p class="sa-subtitle">Dispositivos habilitados para acceso rápido con PIN</p>
        </div>
        <div class="sa-actions-row">
          <label class="checkbox-inline">
            <input type="checkbox" class="js-show-revoked" />
            <span>Mostrar revocadas</span>
          </label>
          <button type="button" class="btn-sa-primary btn-auto js-open-pairing-wizard">
            + Vincular Nuevo Dispositivo
          </button>
        </div>
      </div>

      <div class="table-wrap audit-folios-scroll js-terminals-scroll">
        <table class="sa-table">
          <thead>
            <tr>
              <th>Terminal</th>
              <th>Navegador / SO</th>
              <th>IP Registro</th>
              <th>Último Acceso</th>
              <th>Estado</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody class="js-terminals-body"></tbody>
        </table>
      </div>
    `;
  }

  const terminalsScroll = hostEl.querySelector('.js-terminals-scroll');
  const terminalsBody = hostEl.querySelector('.js-terminals-body');
  const terminalsCountPill = hostEl.querySelector('.js-terminals-count');
  const showRevokedCheck = hostEl.querySelector('.js-show-revoked');
  const openBtn = hostEl.querySelector('.js-open-pairing-wizard');
  const actionsRow = hostEl.querySelector('.sa-actions-row');

  let cachedTerminales = [];

  const terminalsPagination = createTablePagination({
    scrollWrap: terminalsScroll,
    itemLabel: 'terminales',
    defaultPageSize: 50,
    ariaLabel: 'Terminales por página',
    onPageChange: () => renderTerminalesTable()
  });

  if (actionsRow) {
    actionsRow.insertBefore(terminalsPagination.pageSizeWrap, openBtn || null);
  }
  if (terminalsScroll?.parentElement) {
    terminalsScroll.parentElement.insertBefore(
      terminalsPagination.paginationBar,
      terminalsScroll.nextSibling
    );
  }

  function renderTerminalesTable() {
    terminalsBody.innerHTML = '';
    const activeCount = cachedTerminales.filter((t) => t.activa).length;
    const revokedCount = cachedTerminales.length - activeCount;

    if (terminalsCountPill) {
      terminalsCountPill.textContent = `${activeCount} activa${activeCount === 1 ? '' : 's'} · ${revokedCount} revocada${revokedCount === 1 ? '' : 's'}`;
    }
    if (typeof onCountChange === 'function') {
      onCountChange(activeCount);
    }

    const showRevoked = Boolean(showRevokedCheck?.checked) || activeCount === 0;
    const visibleList = showRevoked ? cachedTerminales : cachedTerminales.filter((t) => t.activa);
    const { pageItems } = terminalsPagination.paginate(visibleList);

    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = 'No hay terminales autorizadas aún.';
      tr.appendChild(td);
      terminalsBody.appendChild(tr);
      return;
    }

    for (const t of pageItems) {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      tdName.dataset.label = 'Terminal';
      tdName.textContent = t.nombreTerminal;

      const tdUa = document.createElement('td');
      tdUa.dataset.label = 'Navegador / SO';
      const parsedUa = parseUserAgent(t.userAgentResumen);
      const uaSpan = document.createElement('span');
      uaSpan.className = 'ua-summary';
      uaSpan.title = t.userAgentResumen || 'Sin User-Agent registrado';
      uaSpan.textContent = `${parsedUa.icon} ${parsedUa.label}`;
      tdUa.appendChild(uaSpan);

      const tdIp = document.createElement('td');
      tdIp.dataset.label = 'IP Registro';
      tdIp.textContent = t.ipRegistro || '-';

      const tdLast = document.createElement('td');
      tdLast.dataset.label = 'Último Acceso';
      tdLast.textContent = formatShortDate(t.ultimoAcceso);

      const tdState = document.createElement('td');
      tdState.dataset.label = 'Estado';
      const statePill = document.createElement('span');
      statePill.className = `badge-role ${t.activa ? 'badge-state-active' : 'badge-state-inactive'}`;
      statePill.textContent = t.activa ? 'Activa' : 'Revocada';
      tdState.appendChild(statePill);

      const actionTd = document.createElement('td');
      actionTd.dataset.label = 'Acción';
      if (t.activa) {
        const revBtn = document.createElement('button');
        revBtn.type = 'button';
        revBtn.className = 'btn-sa-action btn-sa-danger';
        revBtn.textContent = 'Revocar Acceso';
        revBtn.addEventListener('click', async () => {
          const confirmed = await uiModal.confirm({
            title: 'Revocar Terminal',
            message: `¿Revocar el acceso rápido con PIN para '${t.nombreTerminal}'? El dispositivo ya no podrá iniciar sesión con PIN hasta vincularse de nuevo.`,
            confirmText: 'Sí, Revocar Acceso',
            cancelText: 'Cancelar',
            danger: true
          });
          if (!confirmed) return;
          try {
            await revocarTerminal(t.id);
            showToast(`Terminal '${t.nombreTerminal}' revocada`, 'success');
            await loadTerminales();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        actionTd.appendChild(revBtn);
      } else {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-sa-action btn-sa-danger';
        delBtn.textContent = 'Eliminar';
        delBtn.addEventListener('click', async () => {
          const confirmed = await uiModal.confirm({
            title: 'Eliminar Dispositivo',
            message: `¿Eliminar permanentemente '${t.nombreTerminal}'? Esta acción es permanente y solo procede si el dispositivo no tiene ventas o cortes registrados.`,
            confirmText: 'Sí, Eliminar',
            cancelText: 'Cancelar',
            danger: true
          });
          if (!confirmed) return;
          try {
            await deleteTerminal(t.id);
            showToast(`Dispositivo '${t.nombreTerminal}' eliminado`, 'success');
            await loadTerminales();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        actionTd.appendChild(delBtn);
      }

      tr.append(tdName, tdUa, tdIp, tdLast, tdState, actionTd);
      terminalsBody.appendChild(tr);
    }
  }

  async function loadTerminales() {
    terminalsBody.innerHTML = '';
    const loadingTr = document.createElement('tr');
    const loadingTd = document.createElement('td');
    loadingTd.colSpan = 6;
    loadingTd.textContent = 'Cargando registros...';
    loadingTr.appendChild(loadingTd);
    terminalsBody.appendChild(loadingTr);

    try {
      const raw = await fetchTerminales();
      cachedTerminales = normalizeListResponse(raw, ['terminales', 'Terminales']);
      renderTerminalesTable();
    } catch (err) {
      terminalsPagination.setEmpty();
      const msg = err.message || 'Error al cargar terminales';
      terminalsBody.innerHTML = '';
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = `No se pudieron cargar las terminales: ${msg}`;
      tr.appendChild(td);
      terminalsBody.appendChild(tr);
      showToast(msg, 'error');
    }
  }

  if (!hostEl.dataset.revokedFilterBound) {
    hostEl.dataset.revokedFilterBound = 'true';
    showRevokedCheck?.addEventListener('change', () => {
      terminalsPagination.resetPage();
      renderTerminalesTable();
    });
  }

  if (!hostEl.dataset.wizardBound) {
    hostEl.dataset.wizardBound = 'true';
    try {
      const wizardModal = ensureWizardModal();
      const wizard = createTerminalesWizard(wizardModal, loadTerminales);
      openBtn?.addEventListener('click', () => wizard.open());
    } catch (err) {
      console.error('[terminalesSection] Error inicializando asistente:', err);
    }
  }

  return { reload: loadTerminales };
}
