import { logoutSession } from '../api/authApi.js?v=119';
import { checkServerHealth } from '../api/syncApi.js?v=119';
import {
  changeUsuarioAutorizaDescuentos,
  changeUsuarioEstado,
  changeUsuarioPin,
  createUsuario,
  deleteUsuario,
  fetchLicenciaPolicy,
  fetchUsuarios,
  updateLicenciaPolicy,
  updateUsuario
} from '../api/usuariosApi.js?v=119';
import { syncQueue } from '../offline/syncQueue.js?v=119';
import { mountTerminalesSection, normalizeListResponse } from './terminalesSection.js?v=119';
import { mountImpresorasSection } from './impresorasSection.js?v=119';
import { mountSoporteView } from './soporteView.js?v=119';
import { showToast } from './toast.js?v=119';
import { uiModal } from './uiModal.js?v=119';
import { createTablePagination } from '../utils/tablePagination.js?v=119';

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

  if (sameDay) return `Expira hoy, ${timeStr}`;
  const dateStr = exp.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
  return `Expira ${dateStr}, ${timeStr}`;
}

function getRoleBadgeClass(rol) {
  if (rol === 'SuperAdmin') return 'badge-role badge-role-super';
  if (rol === 'Administrador') return 'badge-role badge-role-admin';
  return 'badge-role badge-role-cajera';
}

export async function renderSuperAdminView(container, session, onLogout, onNavigate) {
  container.classList.add('app-main-fluid');

  const response = await fetch('/views/superadmin.html', { cache: 'no-cache' });
  container.innerHTML = await response.text();

  const profileNameEl = document.getElementById('superadmin-profile-name');
  const info = document.getElementById('superadmin-session-info');
  if (profileNameEl) profileNameEl.textContent = session?.nombre || 'Super Usuario';
  if (info) {
    info.textContent = `${session?.rol || 'SuperAdmin'} · ${formatSessionExpiration(session?.expiresAtUtc)}`;
  }

  document.getElementById('btn-logout-superadmin')?.addEventListener('click', () => {
    container.classList.remove('app-main-fluid');
    logoutSession();
    onLogout();
  });

  const tbody = document.getElementById('superadmin-users-body');
  const usersScrollWrap = document.getElementById('sa-users-scroll-wrap');
  const usersHeaderControls = document.getElementById('sa-users-header-controls');
  const usersCountPill = document.getElementById('sa-users-count');
  const showInactiveCheck = document.getElementById('sa-show-inactive');
  const dynamicTitle = document.getElementById('sa-dynamic-title');

  const tabUsersBtn = document.getElementById('tab-sa-usuarios');
  const tabTerminalsBtn = document.getElementById('tab-sa-terminales');
  const tabImpresorasBtn = document.getElementById('tab-sa-impresoras');
  const tabHaBtn = document.getElementById('tab-sa-ha');
  const tabSoporteBtn = document.getElementById('tab-sa-soporte');
  const tabUsersCount = document.getElementById('sa-tab-users-count');
  const tabTerminalsCount = document.getElementById('sa-tab-terminals-count');

  const kpiUsersEl = document.getElementById('sa-kpi-users');
  const kpiTerminalsEl = document.getElementById('sa-kpi-terminals');
  const kpiNodeEl = document.getElementById('sa-kpi-node');
  const kpiQueueEl = document.getElementById('sa-kpi-queue');

  const panelUsuarios = document.getElementById('sa-panel-usuarios');
  const panelTerminales = document.getElementById('sa-panel-terminales');
  const panelImpresoras = document.getElementById('sa-panel-impresoras');
  const panelHa = document.getElementById('sa-panel-ha');
  const panelSoporte = document.getElementById('sa-panel-soporte');

  let cachedUsers = [];

  const sectionTitles = {
    usuarios: 'Usuarios y Roles',
    terminales: 'Dispositivos Autorizados',
    impresoras: 'Impresoras Térmicas',
    ha: 'Estado HA y Nodos',
    soporte: 'Tickets de Soporte'
  };

  function showSaTab(tab) {
    panelUsuarios?.classList.toggle('hidden', tab !== 'usuarios');
    panelTerminales?.classList.toggle('hidden', tab !== 'terminales');
    panelImpresoras?.classList.toggle('hidden', tab !== 'impresoras');
    panelHa?.classList.toggle('hidden', tab !== 'ha');
    panelSoporte?.classList.toggle('hidden', tab !== 'soporte');

    tabUsersBtn?.classList.toggle('active', tab === 'usuarios');
    tabTerminalsBtn?.classList.toggle('active', tab === 'terminales');
    tabImpresorasBtn?.classList.toggle('active', tab === 'impresoras');
    tabHaBtn?.classList.toggle('active', tab === 'ha');
    tabSoporteBtn?.classList.toggle('active', tab === 'soporte');

    if (dynamicTitle && sectionTitles[tab]) {
      dynamicTitle.textContent = sectionTitles[tab];
    }
  }

  async function loadHaDiagnostics(fromUserClick = false) {
    const refreshBtn = document.getElementById('btn-sa-refresh-ha');
    const statusEl = document.getElementById('ha-nodoa-status');
    const dbEl = document.getElementById('ha-nodoa-db');
    const nodeNameEl = document.getElementById('ha-nodoa-name');
    const queueEl = document.getElementById('ha-local-queue');
    const swVerEl = document.getElementById('ha-sw-version');
    const lastCheckedEl = document.getElementById('ha-last-checked');
    const dbUsageEl = document.getElementById('ha-db-usage');
    const diskFreeEl = document.getElementById('ha-disk-free');
    const totalFoliosEl = document.getElementById('ha-total-folios');
    const dbAlertEl = document.getElementById('ha-db-alert');

    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Actualizando...';
    }

    try {
      try {
        const pending = await syncQueue.getPendingCount();
        if (kpiQueueEl) kpiQueueEl.textContent = String(pending);
        if (queueEl) queueEl.textContent = `${pending} pendiente${pending === 1 ? '' : 's'}`;
      } catch {
        if (kpiQueueEl) kpiQueueEl.textContent = '0';
      }

      if (swVerEl) {
        try {
          const swResp = await fetch('/sw.js', { cache: 'no-store' });
          if (swResp.ok) {
            const swText = await swResp.text();
            const m = swText.match(/panaderia-pos-shell-(v\d+)/i);
            if (m?.[1]) swVerEl.textContent = m[1];
          }
        } catch {
          // Mantiene versión actual en pantalla
        }
      }

      if (!navigator.onLine) {
        if (kpiNodeEl) kpiNodeEl.textContent = 'Offline';
        if (statusEl) statusEl.textContent = 'Sin conexión';
        if (nodeNameEl) nodeNameEl.textContent = 'Modo Local';
        if (lastCheckedEl) {
          lastCheckedEl.textContent = `Última verificación: ${new Date().toLocaleTimeString('es-MX')} (Sin conexión)`;
        }
        if (fromUserClick) {
          showToast('Sin conexión a internet. Mostrando estado local.', 'warning');
        }
        return;
      }

      try {
        const health = await checkServerHealth();
        const nodeLabel = health?.node || 'NODO-A (Principal)';
        if (kpiNodeEl) kpiNodeEl.textContent = nodeLabel.replace(/\s*\(.*\)/, '');
        if (statusEl) statusEl.textContent = '200 OK (En línea)';
        if (dbEl) dbEl.textContent = health?.database || 'PanaderiaPOS_DB';
        if (nodeNameEl) nodeNameEl.textContent = nodeLabel;

        const dbSizeMb = Number(health?.dbSizeMb ?? 0);
        const dbMaxMb = Number(health?.dbMaxMb ?? 10240);
        const dbPct = Number(health?.dbUsagePercent ?? 0);
        if (dbUsageEl) {
          dbUsageEl.textContent = `${dbSizeMb.toFixed(1)} MB / ${dbMaxMb.toLocaleString('es-MX')} MB (${dbPct.toFixed(2)}%)`;
        }
        if (diskFreeEl) {
          diskFreeEl.textContent = `${Number(health?.diskFreeGb ?? 0).toFixed(2)} GB libres`;
        }
        if (totalFoliosEl) {
          totalFoliosEl.textContent = `${Number(health?.totalFolios ?? 0).toLocaleString('es-MX')} tickets`;
        }
        dbAlertEl?.classList.toggle('hidden', dbPct < 75);

        const verifiedAt = new Date().toLocaleTimeString('es-MX');
        if (lastCheckedEl) {
          lastCheckedEl.textContent = `Última verificación: ${verifiedAt}`;
        }
        if (fromUserClick) {
          showToast(`Diagnóstico HA actualizado (${verifiedAt}).`, 'success');
        }
      } catch (err) {
        if (kpiNodeEl) kpiNodeEl.textContent = 'Sin respuesta';
        if (statusEl) statusEl.textContent = 'No responde';
        if (lastCheckedEl) {
          lastCheckedEl.textContent = `Última verificación fallida: ${new Date().toLocaleTimeString('es-MX')}`;
        }
        if (fromUserClick) {
          showToast(err?.message || 'Error al consultar el diagnóstico de Nodo A.', 'error');
        }
      }
    } finally {
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.textContent = 'Actualizar diagnóstico';
      }
    }
  }

  let terminalesCtrl = { reload: async () => {} };
  try {
    terminalesCtrl = mountTerminalesSection(panelTerminales, {
      onCountChange: (activeCount) => {
        if (tabTerminalsCount) tabTerminalsCount.textContent = String(activeCount);
        if (kpiTerminalsEl) kpiTerminalsEl.textContent = String(activeCount);
      }
    });
  } catch (err) {
    console.error('[superadminView] Error montando sección de terminales:', err);
  }

  tabUsersBtn?.addEventListener('click', () => showSaTab('usuarios'));
  tabTerminalsBtn?.addEventListener('click', async () => {
    showSaTab('terminales');
    await terminalesCtrl.reload();
  });
  tabImpresorasBtn?.addEventListener('click', async () => {
    showSaTab('impresoras');
    await mountImpresorasSection(panelImpresoras);
  });
  tabHaBtn?.addEventListener('click', async () => {
    showSaTab('ha');
    await loadHaDiagnostics();
  });
  tabSoporteBtn?.addEventListener('click', async () => {
    showSaTab('soporte');
    await mountSoporteView(panelSoporte, true);
  });

  document.getElementById('btn-sa-refresh-ha')?.addEventListener('click', () => loadHaDiagnostics(true));
  document.getElementById('btn-sa-to-admin')?.addEventListener('click', () => {
    container.classList.remove('app-main-fluid');
    onNavigate?.('admin');
  });
  document.getElementById('btn-sa-to-pos')?.addEventListener('click', () => {
    container.classList.remove('app-main-fluid');
    onNavigate?.('pos');
  });
  document.getElementById('btn-sa-quick-pair')?.addEventListener('click', () => {
    panelTerminales?.querySelector('.js-open-pairing-wizard')?.click();
  });

  const rolSelect = document.getElementById('cu-rol');
  const usernameField = document.getElementById('cu-username-field');
  const passwordField = document.getElementById('cu-password-field');
  const usernameInput = document.getElementById('cu-username');
  const passwordInput = document.getElementById('cu-password');

  function syncRemoteFieldsState() {
    const isRemoteCapable = rolSelect.value === 'Administrador' || rolSelect.value === 'SuperAdmin';
    const hideRemote = rolSelect.value === 'TomaOrdenes';
    usernameInput.disabled = !isRemoteCapable;
    passwordInput.disabled = !isRemoteCapable;
    usernameField.classList.toggle('hidden', hideRemote);
    passwordField.classList.toggle('hidden', hideRemote);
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

  const usersPagination = createTablePagination({
    scrollWrap: usersScrollWrap,
    itemLabel: 'usuarios',
    defaultPageSize: 50,
    ariaLabel: 'Usuarios por página',
    onPageChange: () => renderUsersTable()
  });

  if (usersHeaderControls) {
    usersHeaderControls.appendChild(usersPagination.pageSizeWrap);
  }
  if (usersScrollWrap?.parentElement) {
    usersScrollWrap.parentElement.insertBefore(
      usersPagination.paginationBar,
      usersScrollWrap.nextSibling
    );
  }

  function renderUsersTable() {
    tbody.innerHTML = '';
    const activeCount = cachedUsers.filter((u) => u.activo).length;
    const inactiveCount = cachedUsers.length - activeCount;

    if (usersCountPill) {
      usersCountPill.textContent = `${activeCount} activo${activeCount === 1 ? '' : 's'} · ${inactiveCount} inactivo${inactiveCount === 1 ? '' : 's'}`;
    }
    if (tabUsersCount) tabUsersCount.textContent = String(activeCount);
    if (kpiUsersEl) kpiUsersEl.textContent = String(activeCount);

    const showInactive = Boolean(showInactiveCheck?.checked) || activeCount === 0;
    const visibleUsers = showInactive ? cachedUsers : cachedUsers.filter((u) => u.activo);
    const { pageItems } = usersPagination.paginate(visibleUsers);

    if (!pageItems.length) {
      const emptyTr = document.createElement('tr');
      const emptyTd = document.createElement('td');
      emptyTd.colSpan = 5;
      emptyTd.textContent = 'No hay usuarios registrados.';
      emptyTr.appendChild(emptyTd);
      tbody.appendChild(emptyTr);
      return;
    }

    for (const u of pageItems) {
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
                options: ['Cajera', 'TomaOrdenes', 'Administrador', 'SuperAdmin'],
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

        const discBtn = document.createElement('button');
        discBtn.type = 'button';
        discBtn.className = `btn-sa-action ${u.puedeAutorizarDescuentos ? 'btn-sa-ok' : ''}`;
        discBtn.textContent = u.puedeAutorizarDescuentos ? 'Desc: Autorizado' : 'Autorizar Desc.';
        discBtn.addEventListener('click', async () => {
          const nextPerm = !u.puedeAutorizarDescuentos;
          try {
            await changeUsuarioAutorizaDescuentos(u.id, nextPerm);
            showToast(
              nextPerm
                ? `${u.nombre} autorizado para descuentos.`
                : `Permiso de descuentos retirado a ${u.nombre}.`,
              'success'
            );
            await loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        actionsRow.append(editBtn, pinBtn, discBtn, toggleBtn);

        const isCurrentUser = (session?.id && u.id === session.id) || (session?.nombre && u.nombre === session.nombre);
        if (!isCurrentUser) {
          const deleteBtn = document.createElement('button');
          deleteBtn.type = 'button';
          deleteBtn.className = 'btn-sa-action btn-sa-danger';
          deleteBtn.textContent = 'Eliminar';
          deleteBtn.addEventListener('click', async () => {
            const confirmed = await uiModal.confirm({
              title: 'Eliminar Usuario',
              message: `¿Eliminar permanentemente a '${u.nombre}' (${u.rol})? Esta acción es permanente y solo procede si el usuario no tiene historial en caja.`,
              confirmText: 'Sí, Eliminar',
              cancelText: 'Cancelar',
              danger: true
            });
            if (!confirmed) return;
            try {
              await deleteUsuario(u.id);
              showToast(`Usuario '${u.nombre}' eliminado`, 'success');
              await loadUsers();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
          actionsRow.appendChild(deleteBtn);
        }

        actionsTd.appendChild(actionsRow);

        tr.append(tdUser, tdRol, tdRemote, tdState, actionsTd);
        tbody.appendChild(tr);
    }
  }

  async function loadUsers() {
    tbody.innerHTML = '';
    const loadingTr = document.createElement('tr');
    const loadingTd = document.createElement('td');
    loadingTd.colSpan = 5;
    loadingTd.textContent = 'Cargando registros...';
    loadingTr.appendChild(loadingTd);
    tbody.appendChild(loadingTr);

    try {
      const raw = await fetchUsuarios();
      cachedUsers = normalizeListResponse(raw, ['usuarios', 'Usuarios']);
      renderUsersTable();
    } catch (err) {
      const msg = err.message || 'Error al cargar usuarios';
      tbody.innerHTML = '';
      const errTr = document.createElement('tr');
      const errTd = document.createElement('td');
      errTd.colSpan = 5;
      errTd.textContent = `No se pudieron cargar los usuarios: ${msg}`;
      errTr.appendChild(errTd);
      tbody.appendChild(errTr);
      showToast(msg, 'error');
    }
  }

  showInactiveCheck?.addEventListener('change', () => {
    usersPagination.resetPage();
    renderUsersTable();
  });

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

  async function loadLicenciaPolicy() {
    const estadoEl = document.getElementById('lic-estado');
    const diasEl = document.getElementById('lic-dias');
    const msgEl = document.getElementById('lic-mensaje');
    const actEl = document.getElementById('lic-actualizado');
    const hubEl = document.getElementById('lic-hub-status');
    if (!estadoEl || !diasEl || !msgEl) return;

    try {
      const policy = await fetchLicenciaPolicy();
      estadoEl.value = policy.estadoLicencia || 'Activa';
      diasEl.value = String(policy.diasVigenciaOffline ?? 7);
      msgEl.value = policy.mensajeBloqueo || '';
      if (actEl) {
        actEl.textContent = policy.actualizadoUtc
          ? new Date(policy.actualizadoUtc).toLocaleString('es-MX')
          : '-';
      }
      if (hubEl) {
        const billingMap = {
          current: 'Al corriente',
          due_soon: 'Por vencer',
          overdue: 'Pago vencido',
          suspended: 'Suspendida'
        };
        const cobroLabel = billingMap[policy.estadoCobroHub] || policy.estadoCobroHub || 'Pendiente de sync';
        const venc = policy.proximoVencimientoHub ? ` · Próximo vencimiento: ${policy.proximoVencimientoHub}` : '';
        hubEl.textContent = policy.ultimoSyncHubUtc
          ? `Conectado al Hub · Cobro: ${cobroLabel}${venc}`
          : 'Sin sincronizar con el Hub';
      }
    } catch {
      if (actEl) actEl.textContent = 'No disponible';
      if (hubEl) hubEl.textContent = 'Sin enlace con el Hub';
    }
  }

  document.getElementById('licencia-policy-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const estadoEl = document.getElementById('lic-estado');
    const diasEl = document.getElementById('lic-dias');
    const msgEl = document.getElementById('lic-mensaje');
    const saveBtn = document.getElementById('btn-save-licencia');
    if (!estadoEl || !diasEl || !msgEl) return;

    const dias = Number.parseInt(diasEl.value, 10);
    if (!Number.isFinite(dias) || dias < 1 || dias > 30) {
      showToast('Los días de vigencia offline deben estar entre 1 y 30.', 'error');
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    try {
      const updated = await updateLicenciaPolicy({
        estadoLicencia: estadoEl.value,
        diasVigenciaOffline: dias,
        mensajeBloqueo: msgEl.value.trim()
      });
      const actEl = document.getElementById('lic-actualizado');
      if (actEl && updated.actualizadoUtc) {
        actEl.textContent = new Date(updated.actualizadoUtc).toLocaleString('es-MX');
      }
      showToast('Política de licencia offline actualizada.', 'success');
    } catch (err) {
      showToast(err.message || 'No se pudo guardar la política de licencia', 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  await Promise.allSettled([loadUsers(), terminalesCtrl.reload(), loadHaDiagnostics(), loadLicenciaPolicy()]);
}
