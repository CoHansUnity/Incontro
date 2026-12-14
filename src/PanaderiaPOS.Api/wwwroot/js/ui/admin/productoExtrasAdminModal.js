import {
  getProductoExtras,
  createProductoExtra,
  updateProductoExtra,
  deleteProductoExtra,
  copyProductoExtras
} from '../../api/catalogoApi.js?v=113';
import { showToast } from '../toast.js?v=113';

export function createProductoExtrasAdminModal({ getAllProductos, onExtrasChanged }) {
  const modal = document.getElementById('admin-producto-extras-modal');
  const subtitleEl = document.getElementById('admin-extras-modal-subtitle');
  const closeBtn = document.getElementById('btn-close-admin-extras-modal');
  const addForm = document.getElementById('admin-extra-add-form');
  const nombreInput = document.getElementById('admin-extra-nombre');
  const precioInput = document.getElementById('admin-extra-precio');
  const gratisChk = document.getElementById('admin-extra-gratis');
  const cantidadChk = document.getElementById('admin-extra-permite-cantidad');
  const copySelect = document.getElementById('admin-extras-copy-select');
  const copyBtn = document.getElementById('btn-admin-extras-copy');
  const tbody = document.getElementById('admin-extras-table-body');

  let currentProducto = null;
  let currentExtras = [];

  function syncGratisInput() {
    if (!gratisChk || !precioInput) return;
    if (gratisChk.checked) {
      precioInput.value = '0.00';
      precioInput.disabled = true;
    } else {
      precioInput.disabled = false;
    }
  }

  gratisChk?.addEventListener('change', syncGratisInput);

  function closeModal() {
    modal?.classList.add('hidden');
    currentProducto = null;
  }

  closeBtn?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  function populateCopySelect() {
    if (!copySelect || !currentProducto) return;
    const all = (getAllProductos?.() || []).filter((p) =>
      p.id !== currentProducto.id && (p.tieneExtras || (p.extras && p.extras.length > 0))
    );
    copySelect.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = all.length > 0
      ? '-- Seleccionar producto con extras --'
      : '-- Sin otros productos con extras --';
    copySelect.appendChild(defaultOpt);

    for (const p of all) {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = p.nombre;
      copySelect.appendChild(opt);
    }
  }

  function renderExtrasRows() {
    if (!tbody) return;
    tbody.innerHTML = '';

    if (currentExtras.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'text-muted';
      td.textContent = 'Sin extras configurados para este producto.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const extra of currentExtras) {
      const tr = document.createElement('tr');

      const tdNombre = document.createElement('td');
      tdNombre.textContent = extra.nombre;

      const tdCosto = document.createElement('td');
      const badge = document.createElement('span');
      if (extra.esGratis || Number(extra.precio) <= 0) {
        badge.className = 'extra-badge-gratis';
        badge.textContent = 'GRATIS';
      } else {
        badge.className = 'extra-badge-costo';
        badge.textContent = `+$${Number(extra.precio).toFixed(2)}`;
      }
      tdCosto.appendChild(badge);

      const tdCant = document.createElement('td');
      tdCant.textContent = extra.permiteCantidad ? 'Sí (x1, x2...)' : 'Única';

      const tdEstado = document.createElement('td');
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `btn btn-sm ${extra.activo ? 'btn-primary' : 'btn-secondary'}`;
      toggleBtn.textContent = extra.activo ? 'Activo' : 'Inactivo';
      toggleBtn.addEventListener('click', async () => {
        try {
          await updateProductoExtra(currentProducto.id, extra.id, {
            nombre: extra.nombre,
            precio: Number(extra.precio),
            permiteCantidad: Boolean(extra.permiteCantidad),
            orden: Number(extra.orden || 0),
            activo: !extra.activo
          });
          await loadAndRender();
          await onExtrasChanged?.();
        } catch (err) {
          showToast(err.message || 'No se pudo actualizar estado del extra', 'error');
        }
      });
      tdEstado.appendChild(toggleBtn);

      const tdAcciones = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Eliminar';
      delBtn.addEventListener('click', async () => {
        try {
          await deleteProductoExtra(currentProducto.id, extra.id);
          showToast('Extra eliminado', 'success');
          await loadAndRender();
          await onExtrasChanged?.();
        } catch (err) {
          showToast(err.message || 'No se pudo eliminar extra', 'error');
        }
      });
      tdAcciones.appendChild(delBtn);

      tr.append(tdNombre, tdCosto, tdCant, tdEstado, tdAcciones);
      tbody.appendChild(tr);
    }
  }

  async function loadAndRender() {
    if (!currentProducto) return;
    currentExtras = await getProductoExtras(currentProducto.id);
    renderExtrasRows();
  }

  addForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentProducto) return;
    const nombre = (nombreInput?.value || '').trim();
    const esGratis = Boolean(gratisChk?.checked);
    const precio = esGratis ? 0 : Number(precioInput?.value || 0);
    const permiteCantidad = Boolean(cantidadChk?.checked);

    if (!nombre) {
      showToast('Escribe el nombre del extra.', 'error');
      return;
    }
    if (Number.isNaN(precio) || precio < 0) {
      showToast('El costo no puede ser negativo.', 'error');
      return;
    }

    try {
      await createProductoExtra(currentProducto.id, {
        nombre,
        precio,
        permiteCantidad,
        orden: currentExtras.length + 1,
        activo: true
      });
      showToast('Extra agregado', 'success');
      addForm.reset();
      syncGratisInput();
      await loadAndRender();
      await onExtrasChanged?.();
    } catch (err) {
      showToast(err.message || 'No se pudo agregar el extra', 'error');
    }
  });

  copyBtn?.addEventListener('click', async () => {
    if (!currentProducto) return;
    const origenId = Number(copySelect?.value || 0);
    if (!origenId) {
      showToast('Selecciona un producto origen primero.', 'info');
      return;
    }
    try {
      const res = await copyProductoExtras(currentProducto.id, origenId);
      showToast(`Se copiaron ${res?.copiedCount ?? 0} extra(s)`, 'success');
      await loadAndRender();
      await onExtrasChanged?.();
    } catch (err) {
      showToast(err.message || 'No se pudieron copiar extras', 'error');
    }
  });

  async function open(producto) {
    currentProducto = producto;
    if (subtitleEl) {
      subtitleEl.textContent = `${producto.nombre} · ${producto.categoriaNombre || ''}`.trim();
    }
    addForm?.reset();
    syncGratisInput();
    populateCopySelect();
    modal?.classList.remove('hidden');
    try {
      await loadAndRender();
    } catch (err) {
      showToast(err.message || 'No se pudieron cargar los extras', 'error');
    }
  }

  return { open, close: closeModal };
}
