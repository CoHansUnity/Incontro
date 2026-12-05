import { logoutSession } from '../api/authApi.js';
import {
  changeUsuarioEstado,
  changeUsuarioPin,
  createUsuario,
  fetchUsuarios,
  updateUsuario
} from '../api/usuariosApi.js';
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
          const newPin = window.prompt(`Nuevo PIN (4-8 dígitos) para ${u.nombre}:`);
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

    try {
      await createUsuario({ nombre, rol, pin });
      showToast(`Usuario ${nombre} (${rol}) creado`, 'success');
      event.target.reset();
      await loadUsers();
    } catch (err) {
      showToast(err.message || 'No se pudo crear el usuario', 'error');
    }
  });

  await loadUsers();
}
