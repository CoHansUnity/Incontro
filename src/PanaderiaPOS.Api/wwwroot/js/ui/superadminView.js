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

export async function renderSuperAdminView(container, session, onLogout) {
  const response = await fetch('/views/superadmin.html');
  container.innerHTML = await response.text();

  const info = document.getElementById('superadmin-session-info');
  if (info) {
    info.textContent = `Super Usuario: ${session.nombre} | Expiración: ${session.expiresAtUtc}`;
  }

  document.getElementById('btn-logout-superadmin')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });

  const tbody = document.getElementById('superadmin-users-body');
  const terminalsBody = document.getElementById('superadmin-terminals-body');

  async function loadTerminales() {
    terminalsBody.innerHTML = '';
    try {
      const list = await fetchTerminales();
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
        const vals = [
          t.nombreTerminal,
          t.userAgentResumen || '-',
          t.ipRegistro || '-',
          t.ultimoAcceso ? new Date(t.ultimoAcceso).toLocaleString() : 'Nunca',
          t.activa ? 'Activa' : 'Revocada'
        ];
        for (const v of vals) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }

        const actionTd = document.createElement('td');
        if (t.activa) {
          const revBtn = document.createElement('button');
          revBtn.type = 'button';
          revBtn.className = 'btn btn-secondary btn-sm';
          revBtn.textContent = 'Revocar Acceso';
          revBtn.addEventListener('click', async () => {
            try {
              await revocarTerminal(t.id);
              showToast(`Terminal '${t.nombreTerminal}' revocada`, 'success');
              await loadTerminales();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          actionTd.appendChild(revBtn);
        }
        tr.appendChild(actionTd);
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
      for (const u of users) {
        const tr = document.createElement('tr');
        const vals = [
          `#${u.id}`,
          u.nombre,
          u.rol,
          u.username || '-',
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
        editBtn.textContent = 'Editar';
        editBtn.addEventListener('click', async () => {
          const nombre = window.prompt('Nuevo nombre:', u.nombre);
          if (!nombre || !nombre.trim()) return;
          const rol = window.prompt('Rol (Cajera | Administrador | SuperAdmin):', u.rol);
          if (!rol || !rol.trim()) return;
          const username = rol.trim() === 'Cajera'
            ? null
            : window.prompt('Usuario remoto (opcional):', u.username || '');
          try {
            await updateUsuario(u.id, { nombre: nombre.trim(), rol: rol.trim(), username });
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

        actionsTd.append(editBtn, pinBtn, toggleBtn);
        tr.appendChild(actionsTd);
        tbody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'Error al cargar usuarios', 'error');
    }
  }

  document.getElementById('create-user-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const nombre = document.getElementById('cu-nombre').value.trim();
    const rol = document.getElementById('cu-rol').value;
    const pin = document.getElementById('cu-pin').value.trim();
    const username = document.getElementById('cu-username').value.trim() || null;
    const password = document.getElementById('cu-password').value || null;

    try {
      await createUsuario({ nombre, rol, pin, username, password });
      showToast(`Usuario ${nombre} (${rol}) creado`, 'success');
      event.target.reset();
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
