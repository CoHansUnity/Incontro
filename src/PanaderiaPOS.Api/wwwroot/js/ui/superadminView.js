import { logoutSession } from '../api/authApi.js';
import {
  changeUsuarioEstado,
  changeUsuarioPin,
  createUsuario,
  fetchTerminales,
  fetchUsuarios,
  revocarTerminal,
  updateUsuario
} from '../api/usuariosApi.js';
import { createTerminalesWizard } from './terminalesWizard.js';
import { showToast } from './toast.js';
import { uiModal } from './uiModal.js';

const TRIVIAL_PINS = new Set([
  '123456', '654321', '012345', '543210', '000000', '111111',
  '222222', '333333', '444444', '555555', '666666', '888888', '999999'
]);

function formatSessionExpiration(isoDate) {
  if (!isoDate) return 'Sesión activa';
  const exp = new Date(isoDate);
  if (Number.isNaN(exp.getTime())) return 'Sesión activa';

  const now = new Date();
  const sameDay = exp.toDateString() === now.toDateString();
  const timeStr = exp.toLocaleTimeString('es-MX', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  if (sameDay) return `Sesión activa hasta hoy, ${timeStr}`;
  const dateStr = exp.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
  return `Sesión activa hasta ${dateStr}, ${timeStr}`;
}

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
    return { icon: '🔧', label: 'Cliente API / Prueba' };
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

  const icon = os === 'Android' || os === 'iPad' || os === 'iPhone' ? '📱' : '💻';
  return { icon, label: `${os} · ${browser}` };
}

function getRoleBadgeClass(rol) {
  if (rol === 'SuperAdmin') return 'badge-role badge-role-super';
  if (rol === 'Administrador') return 'badge-role badge-role-admin';
  return 'badge-role badge-role-cajera';
}

export async function renderSuperAdminView(container, session, onLogout) {
  container.classList.add('app-main-fluid');

  const response = await fetch('/views/superadmin.html');
  container.innerHTML = await response.text();

  const info = document.getElementById('superadmin-session-info');
  if (info) {
    info.textContent = `${session.nombre} · ${formatSessionExpiration(session.expiresAtUtc)}`;
  }

  document.getElementById('btn-logout-superadmin')?.addEventListener('click', () => {
    container.classList.remove('app-main-fluid');
    logoutSession();
    onLogout();
  });

  const tbody = document.getElementById('superadmin-users-body');
  const terminalsBody = document.getElementById('superadmin-terminals-body');
  const usersCountPill = document.getElementById('sa-users-count');
  const terminalsCountPill = document.getElementById('sa-terminals-count');

  const rolSelect = document.getElementById('cu-rol');
  const usernameField = document.getElementById('cu-username-field');
  const passwordField = document.getElementById('cu-password-field');
  const usernameInput = document.getElementById('cu-username');
  const passwordInput = document.getElementById('cu-password');

  function syncRemoteFieldsState() {
    const isRemoteCapable = rolSelect.value === 'Administrador' || rolSelect.value === 'SuperAdmin';
    usernameInput.disabled = !isRemoteCapable;
    passwordInput.disabled = !isRemoteCapable;
    usernameField.classList.toggle('sa-field-disabled', !isRemoteCapable);
    passwordField.classList.toggle('sa-field-disabled', !isRemoteCapable);
    usernameField.classList.toggle('sa-field-remote-active', isRemoteCapable);
    passwordField.classList.toggle('sa-field-remote-active', isRemoteCapable);
    if (!isRemoteCapable) {
      usernameInput.value = '';
      passwordInput.value = '';
    }
  }

  rolSelect?.addEventListener('change', syncRemoteFieldsState);
  syncRemoteFieldsState();

  async function loadTerminales() {
    terminalsBody.innerHTML = '';
    try {
      const list = await fetchTerminales();
      const activeCount = list.filter((t) => t.activa).length;
      if (terminalsCountPill) {
        terminalsCountPill.textContent = `${activeCount} activa${activeCount === 1 ? '' : 's'}`;
      }

      if (!list.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.textContent = 'No hay terminales autorizadas aún.';
        tr.appendChild(td);
        terminalsBody.appendChild(tr);
        return;
      }

      for (const t of list) {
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
          actionTd.textContent = '—';
        }

        tr.append(tdName, tdUa, tdIp, tdLast, tdState, actionTd);
        terminalsBody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar terminales', 'error');
    }
  }

  async function loadUsers() {
    tbody.innerHTML = '';
    try {
      const users = await fetchUsuarios();
      if (usersCountPill) {
        usersCountPill.textContent = `${users.length} usuario${users.length === 1 ? '' : 's'}`;
      }

      for (const u of users) {
        const tr = document.createElement('tr');

        const tdUser = document.createElement('td');
        tdUser.dataset.label = 'Usuario';
        tdUser.textContent = u.nombre;

        const tdRol = document.createElement('td');
        tdRol.dataset.label = 'Rol';
        const rolBadge = document.createElement('span');
        rolBadge.className = getRoleBadgeClass(u.rol);
        rolBadge.textContent = u.rol;
        tdRol.appendChild(rolBadge);

        const tdRemote = document.createElement('td');
        tdRemote.dataset.label = 'Acceso Remoto';
        const remSpan = document.createElement('span');
        if (u.username) {
          remSpan.className = 'sa-remote-handle';
          remSpan.textContent = `@${u.username}`;
        } else {
          remSpan.className = 'sa-remote-pin-only';
          remSpan.textContent = 'Solo PIN en caja';
        }
        tdRemote.appendChild(remSpan);

        const tdState = document.createElement('td');
        tdState.dataset.label = 'Estado';
        const statePill = document.createElement('span');
        statePill.className = `badge-role ${u.activo ? 'badge-state-active' : 'badge-state-inactive'}`;
        statePill.textContent = u.activo ? 'Activo' : 'Inactivo';
        tdState.appendChild(statePill);

        const actionsTd = document.createElement('td');
        actionsTd.dataset.label = 'Acciones';
        const actionsRow = document.createElement('div');
        actionsRow.className = 'sa-actions-row';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn-sa-action';
        editBtn.textContent = 'Editar';
        editBtn.addEventListener('click', async () => {
          const values = await uiModal.form({
            title: 'Editar Usuario',
            subtitle: `Actualiza los datos y rol de ${u.nombre}.`,
            submitText: 'Guardar Cambios',
            fields: [
              { name: 'nombre', label: 'Nombre completo', type: 'text', value: u.nombre, required: true },
              {
                name: 'rol',
                label: 'Rol del sistema',
                type: 'select',
                value: u.rol,
                options: ['Cajera', 'Administrador', 'SuperAdmin'],
                required: true
              },
              {
                name: 'username',
                label: 'Usuario remoto (solo Admin / SuperAdmin)',
                type: 'text',
                value: u.username || '',
                placeholder: 'Ej. admin.incontro'
              }
            ],
            validate: (v) => {
              if (v.rol === 'Cajera' && v.username) {
                return 'El rol Cajera no admite usuario remoto. Déjalo vacío.';
              }
              return null;
            }
          });
          if (!values) return;
          try {
            await updateUsuario(u.id, {
              nombre: values.nombre,
              rol: values.rol,
              username: values.rol === 'Cajera' ? null : (values.username || null)
            });
            showToast('Usuario actualizado', 'success');
            await loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'btn-sa-action';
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
                return 'Por seguridad, no se permiten secuencias triviales como 123456 o 000000.';
              }
              return null;
            }
          });
          if (!values) return;
          try {
            await changeUsuarioPin(u.id, values.pin);
            showToast('PIN actualizado', 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = `btn-sa-action ${u.activo ? 'btn-sa-danger' : ''}`;
        toggleBtn.textContent = u.activo ? 'Desactivar' : 'Activar';
        toggleBtn.addEventListener('click', async () => {
          const nextState = !u.activo;
          const confirmed = await uiModal.confirm({
            title: nextState ? 'Activar Usuario' : 'Desactivar Usuario',
            message: nextState
              ? `¿Reactivar el acceso de '${u.nombre}' (${u.rol})?`
              : `¿Desactivar el acceso de '${u.nombre}' (${u.rol})? No podrá iniciar sesión hasta reactivarse.`,
            confirmText: nextState ? 'Activar' : 'Sí, Desactivar',
            danger: !nextState
          });
          if (!confirmed) return;
          try {
            await changeUsuarioEstado(u.id, nextState);
            showToast(`Usuario ${nextState ? 'activado' : 'desactivado'}`, 'success');
            await loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        actionsRow.append(editBtn, pinBtn, toggleBtn);
        actionsTd.appendChild(actionsRow);

        tr.append(tdUser, tdRol, tdRemote, tdState, actionsTd);
        tbody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar usuarios', 'error');
    }
  }

  document.getElementById('create-user-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const nombre = document.getElementById('cu-nombre').value.trim();
    const rol = rolSelect.value;
    const pin = document.getElementById('cu-pin').value.trim();
    const username = usernameInput.value.trim() || null;
    const password = passwordInput.value || null;

    try {
      await createUsuario({ nombre, rol, pin, username, password });
      showToast(`Usuario ${nombre} (${rol}) creado`, 'success');
      event.target.reset();
      syncRemoteFieldsState();
      await loadUsers();
    } catch (err) {
      showToast(err.message || 'No se pudo crear el usuario', 'error');
    }
  });

  const wizardModal = document.getElementById('pairing-wizard-modal');
  const wizard = createTerminalesWizard(wizardModal, loadTerminales);
  document.getElementById('btn-open-pairing-wizard')?.addEventListener('click', () => wizard.open());

  await Promise.all([loadUsers(), loadTerminales()]);
}
