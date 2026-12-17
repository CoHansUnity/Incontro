import {
  createCliente,
  downloadClientesTemplate,
  fetchClientes,
  importClientesExcel,
  updateCliente
} from '../api/clientesApi.js?v=118';
import { showToast } from './toast.js?v=118';
import { attachTenDigitPhoneMask } from '../utils/phoneMask.js?v=118';
import { createTablePagination } from '../utils/tablePagination.js?v=118';

export function mountAdminClientesPanel(containerEl, { onCountChange } = {}) {
  if (!containerEl) {
    return { reload: async () => {} };
  }

  containerEl.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'stack-md';

  const header = document.createElement('div');
  header.className = 'toolbar';
  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = 'Directorio de Clientes';
  const subtitle = document.createElement('p');
  subtitle.className = 'card-subtitle';
  subtitle.textContent = '0 activos · 0 inactivos';
  titleWrap.append(title, subtitle);

  const excelActions = document.createElement('div');
  excelActions.className = 'form-inline';

  const templateBtn = document.createElement('button');
  templateBtn.id = 'btn-download-clientes-template';
  templateBtn.type = 'button';
  templateBtn.className = 'btn btn-secondary btn-sm btn-auto';
  templateBtn.textContent = 'Descargar Plantilla (.xlsx)';

  const excelForm = document.createElement('form');
  excelForm.id = 'clientes-excel-form';
  excelForm.className = 'form-inline';

  const fileInput = document.createElement('input');
  fileInput.id = 'clientes-excel-file';
  fileInput.type = 'file';
  fileInput.accept = '.xlsx';
  fileInput.className = 'hidden';

  const pickExcelBtn = document.createElement('button');
  pickExcelBtn.id = 'btn-pick-clientes-excel';
  pickExcelBtn.type = 'button';
  pickExcelBtn.className = 'btn btn-primary btn-sm btn-auto';
  pickExcelBtn.textContent = 'Importar Excel (.xlsx)';

  excelForm.append(fileInput, pickExcelBtn);
  excelActions.append(templateBtn, excelForm);
  header.append(titleWrap, excelActions);

  // Formulario Alta / Edición
  const form = document.createElement('form');
  form.id = 'admin-cliente-form';
  form.className = 'stack-md';

  const formTitle = document.createElement('h4');
  formTitle.className = 'card-subtitle';
  formTitle.textContent = 'Registrar Nuevo Cliente';

  const row1 = document.createElement('div');
  row1.className = 'form-inline';

  const nombreInput = document.createElement('input');
  nombreInput.type = 'text';
  nombreInput.required = true;
  nombreInput.maxLength = 120;
  nombreInput.placeholder = 'Nombre completo *';

  const telefonoWrap = document.createElement('div');
  telefonoWrap.className = 'phone-field-wrap';

  const telefonoInput = document.createElement('input');
  telefonoInput.type = 'tel';
  telefonoInput.setAttribute('inputmode', 'numeric');
  telefonoInput.setAttribute('autocomplete', 'tel');
  telefonoInput.required = true;
  telefonoInput.maxLength = 10;
  telefonoInput.placeholder = 'Teléfono 10 dígitos *';

  const telefonoHint = document.createElement('div');
  telefonoHint.className = 'phone-digit-hint is-incomplete';
  telefonoWrap.append(telefonoInput, telefonoHint);
  const syncAdminTelMask = attachTenDigitPhoneMask(telefonoInput, telefonoHint);

  const emailInput = document.createElement('input');
  emailInput.type = 'email';
  emailInput.maxLength = 120;
  emailInput.placeholder = 'Email (opcional)';

  const rfcInput = document.createElement('input');
  rfcInput.type = 'text';
  rfcInput.maxLength = 20;
  rfcInput.placeholder = 'RFC (opcional)';

  row1.append(nombreInput, telefonoWrap, emailInput, rfcInput);

  const row2 = document.createElement('div');
  row2.className = 'form-inline';

  const direccionInput = document.createElement('input');
  direccionInput.type = 'text';
  direccionInput.maxLength = 250;
  direccionInput.placeholder = 'Dirección de entrega';

  const referenciasInput = document.createElement('input');
  referenciasInput.type = 'text';
  referenciasInput.maxLength = 250;
  referenciasInput.placeholder = 'Referencias de entrega (portón, color, entre calles...)';

  const notasInput = document.createElement('input');
  notasInput.type = 'text';
  notasInput.maxLength = 300;
  notasInput.placeholder = 'Notas adicionales';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary btn-sm btn-auto';
  submitBtn.textContent = 'Guardar Cliente';

  const cancelEditBtn = document.createElement('button');
  cancelEditBtn.type = 'button';
  cancelEditBtn.className = 'btn btn-secondary btn-sm btn-auto hidden';
  cancelEditBtn.textContent = 'Cancelar';

  row2.append(direccionInput, referenciasInput, notasInput, submitBtn, cancelEditBtn);
  form.append(formTitle, row1, row2);

  // Barra de búsqueda y filtro
  const filterBar = document.createElement('div');
  filterBar.className = 'toolbar clientes-filter-bar';

  const searchInput = document.createElement('input');
  searchInput.id = 'admin-clientes-search';
  searchInput.type = 'search';
  searchInput.className = 'clientes-search-input';
  searchInput.placeholder = 'Buscar cliente por nombre, teléfono o RFC...';

  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'form-inline';
  const showInactiveChk = document.createElement('input');
  showInactiveChk.type = 'checkbox';
  showInactiveChk.checked = false;
  const toggleText = document.createElement('span');
  toggleText.textContent = 'Mostrar inactivos';
  toggleLabel.append(showInactiveChk, toggleText);

  // Tabla
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap audit-folios-scroll';
  const pagination = createTablePagination({
    scrollWrap: wrap,
    itemLabel: 'clientes',
    defaultPageSize: 50,
    ariaLabel: 'Clientes por página',
    onPageChange: () => renderTable()
  });

  filterBar.append(searchInput, toggleLabel, pagination.pageSizeWrap);

  const table = document.createElement('table');
  table.className = 'data-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Nombre</th>
        <th>Teléfono</th>
        <th>Dirección / Referencias</th>
        <th>Email / RFC</th>
        <th>Pedidos</th>
        <th>Estado</th>
        <th>Acciones</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  root.append(header, form, filterBar, wrap, pagination.paginationBar);
  containerEl.appendChild(root);

  let editingClient = null;
  let cachedClientes = [];

  function resetForm() {
    editingClient = null;
    form.reset();
    syncAdminTelMask();
    formTitle.textContent = 'Registrar Nuevo Cliente';
    submitBtn.textContent = 'Guardar Cliente';
    cancelEditBtn.classList.add('hidden');
  }

  function startEdit(cliente) {
    editingClient = cliente;
    nombreInput.value = cliente.nombre || '';
    telefonoInput.value = cliente.telefono || '';
    syncAdminTelMask();
    direccionInput.value = cliente.direccion || '';
    referenciasInput.value = cliente.referenciasEntrega || '';
    emailInput.value = cliente.email || '';
    rfcInput.value = cliente.rfc || '';
    notasInput.value = cliente.notas || '';
    formTitle.textContent = `Editando Cliente #${cliente.id}`;
    submitBtn.textContent = 'Actualizar Cliente';
    cancelEditBtn.classList.remove('hidden');
    nombreInput.focus();
  }

  function renderTable() {
    tbody.innerHTML = '';
    const activos = cachedClientes.filter((c) => c.activo !== false).length;
    const inactivos = cachedClientes.length - activos;
    subtitle.textContent = `${activos} activos · ${inactivos} inactivos`;
    if (typeof onCountChange === 'function') {
      onCountChange(activos);
    }

    const q = searchInput.value.trim().toLowerCase();
    const visibleRows = cachedClientes.filter((c) => {
      if (!showInactiveChk.checked && c.activo === false) return false;
      if (!q) return true;
      const hay = `${c.nombre || ''} ${c.telefono || ''} ${c.rfc || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const { pageItems } = pagination.paginate(visibleRows);

    if (!pageItems.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent = 'No hay clientes que coincidan con el filtro.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const c of pageItems) {
        const tr = document.createElement('tr');

        const nameTd = document.createElement('td');
        nameTd.textContent = c.nombre;

        const telTd = document.createElement('td');
        telTd.textContent = c.telefono || '—';

        const dirTd = document.createElement('td');
        const dirParts = [c.direccion, c.referenciasEntrega].filter(Boolean);
        dirTd.textContent = dirParts.length ? dirParts.join(' · ') : '—';

        const fiscalTd = document.createElement('td');
        const fiscalParts = [c.email, c.rfc].filter(Boolean);
        fiscalTd.textContent = fiscalParts.length ? fiscalParts.join(' · ') : '—';

        const ordersTd = document.createElement('td');
        ordersTd.textContent = String(c.pedidosCount ?? 0);

        const statusTd = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = c.activo !== false ? 'badge badge-ok' : 'badge badge-off';
        badge.textContent = c.activo !== false ? 'Activo' : 'Inactivo';
        statusTd.appendChild(badge);

        const actionsTd = document.createElement('td');
        actionsTd.className = 'form-inline';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-secondary btn-sm';
        editBtn.textContent = 'Editar';
        editBtn.addEventListener('click', () => startEdit(c));

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn btn-secondary btn-sm';
        toggleBtn.textContent = c.activo !== false ? 'Desactivar' : 'Activar';
        toggleBtn.addEventListener('click', async () => {
          toggleBtn.disabled = true;
          try {
            await updateCliente(c.id, {
              nombre: c.nombre,
              telefono: c.telefono || '',
              direccion: c.direccion || '',
              referenciasEntrega: c.referenciasEntrega || '',
              email: c.email || '',
              rfc: c.rfc || '',
              notas: c.notas || '',
              activo: c.activo === false
            });
            showToast(
              c.activo !== false ? 'Cliente desactivado.' : 'Cliente activado.',
              'success'
            );
            await reload();
          } catch (err) {
            toggleBtn.disabled = false;
            showToast(err.message || 'No se pudo actualizar el estado del cliente.', 'error');
          }
        });

        actionsTd.append(editBtn, toggleBtn);
        tr.append(nameTd, telTd, dirTd, fiscalTd, ordersTd, statusTd, actionsTd);
        tbody.appendChild(tr);
      }
  }

  async function reload() {
    tbody.innerHTML = '';
    try {
      cachedClientes = await fetchClientes('', true);
      renderTable();
    } catch (err) {
      pagination.setEmpty();
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.textContent = err.message || 'Error al cargar clientes.';
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
  }

  cancelEditBtn.addEventListener('click', resetForm);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const cleanTel = syncAdminTelMask();
    const payload = {
      nombre: nombreInput.value.trim(),
      telefono: cleanTel,
      direccion: direccionInput.value.trim(),
      referenciasEntrega: referenciasInput.value.trim(),
      email: emailInput.value.trim(),
      rfc: rfcInput.value.trim(),
      notas: notasInput.value.trim(),
      activo: editingClient ? editingClient.activo !== false : true
    };

    if (!payload.nombre || payload.telefono.length !== 10) {
      showToast('Nombre y teléfono válido de 10 dígitos son obligatorios.', 'error');
      telefonoInput.focus();
      return;
    }

    submitBtn.disabled = true;
    try {
      if (editingClient) {
        await updateCliente(editingClient.id, payload);
        showToast('Cliente actualizado.', 'success');
      } else {
        await createCliente(payload);
        showToast('Cliente registrado.', 'success');
      }
      resetForm();
      await reload();
    } catch (err) {
      showToast(err.message || 'Error al guardar cliente.', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  searchInput.addEventListener('input', () => {
    pagination.resetPage();
    renderTable();
  });

  showInactiveChk.addEventListener('change', () => {
    pagination.resetPage();
    renderTable();
  });

  templateBtn.addEventListener('click', async () => {
    try {
      await downloadClientesTemplate();
      showToast('Plantilla de clientes descargada.', 'success');
    } catch (err) {
      showToast(err.message || 'No se pudo descargar la plantilla.', 'error');
    }
  });

  pickExcelBtn.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    pickExcelBtn.disabled = true;
    try {
      const summary = await importClientesExcel(file);
      showToast(
        `Importación: ${summary.insertados} nuevos, ${summary.actualizados} actualizados, ${summary.omitidos} omitidos.`,
        'success'
      );
      await reload();
    } catch (err) {
      showToast(err.message || 'Error al importar Excel de clientes.', 'error');
    } finally {
      pickExcelBtn.disabled = false;
    }
  });

  return { reload };
}
