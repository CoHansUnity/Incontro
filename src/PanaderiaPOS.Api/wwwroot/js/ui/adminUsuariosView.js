import {
  changeUsuarioEstado,
  changeUsuarioPin,
  createUsuario,
  fetchUsuarios,
  updateUsuario
} from '../api/usuariosApi.js?v=105';
import { showToast } from './toast.js?v=105';
import { uiModal } from './uiModal.js?v=105';
import { createTablePagination } from '../utils/tablePagination.js?v=105';

const TRIVIAL_PINS = new Set([
  '123456', '654321', '012345', '543210', '000000', '111111',
  '222222', '333333', '444444', '555555', '666666', '888888', '999999'
]);

const OPERATIONAL_ROLES = ['Cajera', 'TomaOrdenes', 'Administrador'];

export function mountAdminUsuariosPanel(containerEl) {
  if (!containerEl) return { reload: async () => {} };

  if (!containerEl.dataset.mounted) {
    containerEl.dataset.mounted = 'true';
    containerEl.innerHTML = `
      <div class="stack-md">
        <div class="toolbar">
          <div>
            <h3 class="card-title">Usuarios y Cajeras</h3>
            <p id="admin-users-count" class="card-subtitle">0 activos · 0 inactivos</p>
            <p class="form-hint">Cada empleado activo debe tener un PIN único de 6 a 8 dígitos para confirmar sus ventas en mostrador.</p>
          </div>
          <div id="admin-users-controls" class="sa-header-controls">
            <label class="checkbox-inline">
              <input id="admin-users-show-inactive" type="checkbox" />
              <span>Mostrar inactivos</span>
            </label>
          </div>
        </div>

        <form id="admin-create-user-form" class="form-inline form-grid-compact">
          <input id="au-nombre" type="text" class="input-compact" placeholder="Nombre completo *" required />
          <select id="au-rol" class="input-compact" required>
            <option value="Cajera">Cajera</option>
            <option value="TomaOrdenes">Toma de Órdenes (Piso / Cocina)</option>
            <option value="Administrador">Administrador</option>
          </select>
          <input
            id="au-pin"
            type="password"
            inputmode="numeric"
            minlength="6"
            maxlength="8"
            class="input-compact"
            placeholder="PIN (6-8 dígitos) *"
            required
          />
          <input id="au-username" type="text" class="input-compact" placeholder="Usuario remoto (solo Admin)" disabled />
          <input id="au-password" type="password" minlength="8" class="input-compact" placeholder="Contraseña (mín. 8 car.)" disabled />
          <button type="submit" class="btn btn-primary btn-auto">+ Crear Usuario</button>
        </form>

        <div id="admin-users-scroll-wrap" class="table-wrap audit-folios-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Acceso Remoto</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody id="admin-users-tbody"></tbody>
          </table>
        </div>
      </div>
    `;
  }

  const tbody = containerEl.querySelector('#admin-users-tbody');
  const scrollWrap = containerEl.querySelector('#admin-users-scroll-wrap');
  const controlsWrap = containerEl.querySelector('#admin-users-controls');
  const countEl = containerEl.querySelector('#admin-users-count');
  const showInactiveChk = containerEl.querySelector('#admin-users-show-inactive');
  const form = containerEl.querySelector('#admin-create-user-form');
  const rolSelect = containerEl.querySelector('#au-rol');
  const usernameInput = containerEl.querySelector('#au-username');
  const passwordInput = containerEl.querySelector('#au-password');

  let cachedUsers = [];

  const pagination = createTablePagination({
    scrollWrap,
    itemLabel: 'usuarios',
    defaultPageSize: 50,
    ariaLabel: 'Usuarios por página',
    onPageChange: () => renderTable()
  });

  if (controlsWrap && !controlsWrap.querySelector('.audit-page-size-wrap')) {
    controlsWrap.appendChild(pagination.pageSizeWrap);
  }
  if (scrollWrap?.parentElement && !scrollWrap.parentElement.querySelector('.audit-pagination-bar')) {
    scrollWrap.parentElement.insertBefore(pagination.paginationBar, scrollWrap.nextSibling);
  }

  function syncRemoteFields() {
    const isAdmin = rolSelect?.value === 'Administrador';
    if (usernameInput) usernameInput.disabled = !isAdmin;
    if (passwordInput) passwordInput.disabled = !isAdmin;
    if (!isAdmin) {
      if (usernameInput) usernameInput.value = '';
      if (passwordInput) passwordInput.value = '';
    }
  }

  function renderTable() {
    tbody.innerHTML = '';
    const operational = cachedUsers.filter(
      (u) => String(u.rol || '').toLowerCase() !== 'superadmin'
    );
    const activeCount = operational.filter((u) => u.activo).length;
    const inactiveCount = operational.length - activeCount;

    if (countEl) {
      countEl.textContent = `${activeCount} activo${activeCount === 1 ? '' : 's'} · ${inactiveCount} inactivo${inactiveCount === 1 ? '' : 's'}`;
    }

    const showInactive = Boolean(showInactiveChk?.checked) || activeCount === 0;
    const visible = showInactive ? operational : operational.filter((u) => u.activo);
    const { pageItems } = pagination.paginate(visible);

    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.textContent = 'No hay usuarios registrados.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const u of pageItems) {
      const tr = document.createElement('tr');

      const tdUser = document.createElement('td');
      tdUser.textContent = u.nombre;

      const tdRol = document.createElement('td');
      const rolBadge = document.createElement('span');
      rolBadge.className = 'badge-role';
      rolBadge.textContent = u.rol;
      tdRol.appendChild(rolBadge);

      const tdRemote = document.createElement('td');
      tdRemote.textContent = u.username ? `@${u.username}` : 'Solo PIN en caja';

      const tdState = document.createElement('td');
      const statePill = document.createElement('span');
      statePill.className = `badge-role ${u.activo ? 'badge-state-active' : 'badge-state-inactive'}`;
      statePill.textContent = u.activo ? 'Activo' : 'Inactivo';
      tdState.appendChild(statePill);

      const actionsTd = document.createElement('td');
      const row = document.createElement('div');
      row.className = 'form-inline';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', async () => {
        const values = await uiModal.form({
          title: 'Editar Usuario',
          subtitle: `Actualiza los datos de ${u.nombre}.`,
          submitText: 'Guardar Cambios',
          fields: [
            { name: 'nombre', label: 'Nombre completo', type: 'text', value: u.nombre, required: true },
            {
              name: 'rol',
              label: 'Rol',
              type: 'select',
              value: OPERATIONAL_ROLES.includes(u.rol) ? u.rol : 'Cajera',
              options: OPERATIONAL_ROLES,
              required: true
            },
            {
              name: 'username',
              label: 'Usuario remoto (solo Administrador)',
              type: 'text',
              value: u.username || '',
              placeholder: 'Ej. admin.incontro'
            }
          ],
          validate: (v) => {
            if ((v.rol === 'Cajera' || v.rol === 'TomaOrdenes') && v.username) {
              return `El rol ${v.rol} no admite usuario remoto. Déjalo vacío.`;
            }
            return null;
          }
        });
        if (!values) return;
        try {
          await updateUsuario(u.id, {
            nombre: values.nombre,
            rol: values.rol,
            username: (values.rol === 'Cajera' || values.rol === 'TomaOrdenes') ? null : (values.username || null)
          });
          showToast('Usuario actualizado', 'success');
          await reload();
        } catch (err) {
          showToast(err.message || 'Error al actualizar usuario', 'error');
        }
      });

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'btn btn-secondary btn-sm';
      pinBtn.textContent = 'PIN';
      pinBtn.addEventListener('click', async () => {
        const values = await uiModal.form({
          title: 'Cambiar PIN de Acceso',
          subtitle: `Asigna un nuevo PIN numérico de 6 a 8 dígitos para ${u.nombre}.`,
          submitText: 'Actualizar PIN',
          fields: [
            {
              name: 'pin',
              label: 'Nuevo PIN (6 a 8 dígitos)',
              type: 'password',
              inputMode: 'numeric',
              minLength: 6,
              maxLength: 8,
              placeholder: '••••••',
              required: true
            }
          ],
          validate: (v) => {
            if (!/^\d{6,8}$/.test(v.pin)) {
              return 'El PIN debe contener entre 6 y 8 dígitos numéricos.';
            }
            if (TRIVIAL_PINS.has(v.pin)) {
              return 'El PIN es demasiado simple. Elige otra combinación.';
            }
            return null;
          }
        });
        if (!values) return;
        try {
          await changeUsuarioPin(u.id, values.pin);
          showToast(`PIN actualizado para ${u.nombre}`, 'success');
        } catch (err) {
          showToast(err.message || 'Error al actualizar PIN', 'error');
        }
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      toggleBtn.textContent = u.activo ? 'Desactivar' : 'Activar';
      toggleBtn.addEventListener('click', async () => {
        try {
          await changeUsuarioEstado(u.id, !u.activo);
          showToast(`Usuario ${u.activo ? 'desactivado' : 'activado'}`, 'success');
          await reload();
        } catch (err) {
          showToast(err.message || 'Error al cambiar estado', 'error');
        }
      });

      row.append(editBtn, pinBtn, toggleBtn);
      actionsTd.appendChild(row);
      tr.append(tdUser, tdRol, tdRemote, tdState, actionsTd);
      tbody.appendChild(tr);
    }
  }

  async function reload() {
    tbody.innerHTML = '';
    try {
      const raw = await fetchUsuarios();
      cachedUsers = Array.isArray(raw) ? raw : [];
      renderTable();
    } catch (err) {
      pagination.setEmpty();
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.textContent = `No se pudieron cargar los usuarios: ${err.message || 'Error'}`;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
  }

  if (!containerEl.dataset.listenersBound) {
    containerEl.dataset.listenersBound = 'true';
    rolSelect?.addEventListener('change', syncRemoteFields);
    showInactiveChk?.addEventListener('change', () => {
      pagination.resetPage();
      renderTable();
    });
    form?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nombre = containerEl.querySelector('#au-nombre').value.trim();
      const rol = rolSelect.value;
      const pin = containerEl.querySelector('#au-pin').value.trim();
      const username = usernameInput.value.trim() || null;
      const password = passwordInput.value || null;

      if (!OPERATIONAL_ROLES.includes(rol)) {
        showToast('Rol no permitido en este panel.', 'error');
        return;
      }

      try {
        await createUsuario({ nombre, rol, pin, username, password });
        showToast(`Usuario ${nombre} (${rol}) creado`, 'success');
        form.reset();
        syncRemoteFields();
        await reload();
      } catch (err) {
        showToast(err.message || 'Error al crear usuario', 'error');
      }
    });
  }

  syncRemoteFields();
  return { reload };
}
