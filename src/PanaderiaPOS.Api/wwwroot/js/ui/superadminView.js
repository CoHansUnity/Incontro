import { logoutSession } from '../api/authApi.js';
import {
  changeUsuarioCredenciales,
  changeUsuarioEstado,
  changeUsuarioPin,
  createUsuario,
  fetchTerminales,
  fetchUsuarios,
  revocarTerminal,
  updateUsuario
} from '../api/usuariosApi.js';
import { initTerminalesWizard } from './terminalesWizard.js';
import { showToast } from './toast.js';

export async function renderSuperAdminView(container, session, onLogout) {
  const response = await fetch('/views/superadmin.html');
  container.innerHTML = await response.text();

  const info = document.getElementById('superadmin-session-info');
  if (info) {
    info.textContent = `Super Usuario: ${session.nombre} | Expiración: ${session.expiresAtUtc}`;
  }

  let wizardHandle = null;

  document.getElementById('btn-logout-superadmin')?.addEventListener('click', () => {
    wizardHandle?.destroy();
    logoutSession();
    onLogout();
  });

  const tbody = document.getElementById('superadmin-users-body');
  const terminalesBody = document.getElementById('superadmin-terminales-body');
  const roleSelect = document.getElementById('cu-rol');
  const remoteFieldsWrap = document.getElementById('cu-remote-fields');

  function toggleCreateRemoteFields() {
    const rol = roleSelect?.value || 'Cajera';
    const isAdmin = rol === 'Administrador' || rol === 'SuperAdmin';
    remoteFieldsWrap?.classList.toggle('hidden', !isAdmin);
  }

  roleSelect?.addEventListener('change', toggleCreateRemoteFields);
  toggleCreateRemoteFields();

  async function loadUsers() {
    tbody.innerHTML = '';
    try {
      const users = await fetchUsuarios();
      for (const u of users) {
        const tr = document.createElement('tr');
        const remoteText = (u.rol === 'Administrador' || u.rol === 'SuperAdmin')
          ? (u.username ? `${u.username}${u.tienePassword ? ' (Con clave)' : ' (Sin clave)'}` : 'Sin configurar')
          : 'Solo PIN en caja';

        const vals = [
          `#${u.id}`,
          u.nombre,
          u.rol,
          remoteText,
          u.activo ? 'Activo' : 'Inactivo'
        ];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }

        const actionsTd = document.createElement('td');
        actionsTd.className = 'form-inline';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-secondary btn-sm';
        editBtn.textContent = 'Editar Rol/Nombre';
        editBtn.addEventListener('click', async () => {
          const nombre = window.prompt('Nuevo nombre:', u.nombre);
          if (!nombre || !nombre.trim()) return;
          const rol = window.prompt('Rol (Cajera | Administrador | SuperAdmin):', u.rol);
          if (!rol || !rol.trim()) return;
          try {
            await updateUsuario(u.id, { nombre: nombre.trim(), rol: rol.trim() });
            showToast('Usuario actualizado', 'success');
            await loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'btn btn-secondary btn-sm';
        pinBtn.textContent = 'Cambiar PIN';
        pinBtn.addEventListener('click', async () => {
          const newPin = window.prompt(`Nuevo PIN (6-8 dígitos) para ${u.nombre}:`);
          if (!newPin || !newPin.trim()) return;
          try {
            await changeUsuarioPin(u.id, newPin.trim());
            showToast('PIN actualizado', 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        actionsTd.append(editBtn, pinBtn);

        if (u.rol === 'Administrador' || u.rol === 'SuperAdmin') {
          const credBtn = document.createElement('button');
          credBtn.type = 'button';
          credBtn.className = 'btn btn-secondary btn-sm';
          credBtn.textContent = 'Acceso Remoto';
          credBtn.addEventListener('click', async () => {
            const username = window.prompt('Usuario remoto:', u.username || '');
            if (username === null) return;
            const password = window.prompt('Nueva contraseña (mín. 8 caracteres; dejar vacío para conservar actual):', '');
            if (password === null) return;
            try {
              await changeUsuarioCredenciales(u.id, {
                username: username.trim() || null,
                password: password || null
              });
              showToast('Credenciales remotas actualizadas', 'success');
              await loadUsers();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          actionsTd.appendChild(credBtn);
        }

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn btn-primary btn-sm btn-auto';
        toggleBtn.textContent = u.activo ? 'Desactivar' : 'Activar';
        toggleBtn.addEventListener('click', async () => {
          try {
            await changeUsuarioEstado(u.id, !u.activo);
            showToast(`Usuario ${!u.activo ? 'activado' : 'desactivado'}`, 'success');
            await loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        actionsTd.appendChild(toggleBtn);
        tr.appendChild(actionsTd);
        tbody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar usuarios', 'error');
    }
  }

  async function loadTerminales() {
    if (!terminalesBody) return;
    terminalesBody.innerHTML = '';
    try {
      const terminales = await fetchTerminales();
      if (!terminales.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.textContent = 'Aún no hay terminales autorizadas.';
        tr.appendChild(td);
        terminalesBody.appendChild(tr);
        return;
      }

      for (const t of terminales) {
        const tr = document.createElement('tr');
        const lastAccess = t.ultimoAcceso ? new Date(t.ultimoAcceso).toLocaleString('es-MX') : 'Sin uso aún';

        for (const text of [t.nombreTerminal, t.userAgentResumen, t.ipRegistro, lastAccess]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        }

        const statusTd = document.createElement('td');
        const pill = document.createElement('span');
        pill.className = t.activa ? 'terminal-status-active' : 'terminal-status-revoked';
        pill.textContent = t.activa ? 'Activa' : 'Revocada';
        statusTd.appendChild(pill);
        tr.appendChild(statusTd);

        const actionTd = document.createElement('td');
        if (t.activa) {
          const revBtn = document.createElement('button');
          revBtn.type = 'button';
          revBtn.className = 'btn btn-secondary btn-sm';
          revBtn.textContent = 'Revocar Acceso';
          revBtn.addEventListener('click', async () => {
            if (!window.confirm(`¿Revocar el acceso de "${t.nombreTerminal}"?`)) return;
            try {
              await revocarTerminal(t.id);
              showToast(`Terminal "${t.nombreTerminal}" revocada`, 'success');
              await loadTerminales();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          actionTd.appendChild(revBtn);
        } else {
          actionTd.textContent = '—';
        }
        tr.appendChild(actionTd);
        terminalesBody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar terminales', 'error');
    }
  }

  document.getElementById('btn-refresh-terminales')?.addEventListener('click', loadTerminales);

  document.getElementById('create-user-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const nombre = document.getElementById('cu-nombre').value.trim();
    const rol = document.getElementById('cu-rol').value;
    const pin = document.getElementById('cu-pin').value.trim();
    const username = document.getElementById('cu-username')?.value.trim() || null;
    const password = document.getElementById('cu-password')?.value || null;

    try {
      await createUsuario({ nombre, rol, pin, username, password });
      showToast(`Usuario ${nombre} (${rol}) creado`, 'success');
      event.target.reset();
      toggleCreateRemoteFields();
      await loadUsers();
    } catch (err) {
      showToast(err.message || 'No se pudo crear el usuario', 'error');
    }
  });

  wizardHandle = initTerminalesWizard(loadTerminales);
  await Promise.all([loadUsers(), loadTerminales()]);
}
