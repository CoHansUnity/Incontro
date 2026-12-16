import { logoutSession } from '../api/authApi.js?v=116';
import {
  createProducto,
  downloadCurrentCatalogExcel,
  downloadExcelTemplate,
  fetchPriceHistory,
  importExcelFile,
  updateCategoriaOrden,
  updateProducto
} from '../api/catalogoApi.js?v=116';
import { createProductoExtrasAdminModal } from './admin/productoExtrasAdminModal.js?v=116';
import { uiModal } from './uiModal.js?v=116';
import { apiRequest } from '../api/httpClient.js?v=116';
import { syncOrLoadLocalCatalog } from '../api/syncApi.js?v=116';
import { mountAdminClientesPanel } from './clientesView.js?v=116';
import { mountAdminCortesPanel } from './cortesView.js?v=116';
import { renderRevenueDonutChart, renderSalesLineChart } from './dashboardCharts.js?v=116';
import { mountMovimientosView } from './movimientosView.js?v=116';
import { mountSoporteView } from './soporteView.js?v=116';
import { mountTerminalesSection } from './terminalesSection.js?v=116';
import { mountImpresorasSection } from './impresorasSection.js?v=116';
import { mountReportesAdminPanel } from './reportesView.js?v=116';
import { mountCancelacionesAdminPanel } from './admin/cancelacionesAdminView.js?v=116';
import { mountFacturasAdminPanel } from './admin/facturasAdminView.js?v=116';
import { mountAdminUsuariosPanel } from './adminUsuariosView.js?v=116';
import { showToast } from './toast.js?v=116';
import { FOOD_ICON_OPTIONS, createFoodIconSvg } from '../utils/foodIcons.js?v=116';
import { createTablePagination } from '../utils/tablePagination.js?v=116';

function formatCurrency(amount) {
  return `$${Number(amount || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatSessionExpiration(isoDate) {
  if (!isoDate) return 'Sesión activa';
  const exp = new Date(isoDate);
  if (Number.isNaN(exp.getTime())) return 'Sesión activa';

  const now = new Date();
  const sameDay = exp.toDateString() === now.toDateString();
  const timeStr = exp.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true });
  if (sameDay) return `Expira hoy, ${timeStr}`;
  const dateStr = exp.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
  return `Expira ${dateStr}, ${timeStr}`;
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'IN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function setDeltaPill(el, pct) {
  if (!el) return;
  const val = Number(pct || 0);
  el.className = `dash-delta-pill ${val > 0 ? 'up' : val < 0 ? 'down' : 'flat'}`;
  const prefix = val > 0 ? '+' : '';
  el.textContent = `${prefix}${val.toFixed(1)}%`;
}

function renderCatalogRows(tbody, productos, onOpenHistory, onEditProducto, onOpenExtras) {
  tbody.innerHTML = '';

  if (!productos.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.textContent = 'Sin productos que coincidan con el filtro.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const prod of productos) {
    const tr = document.createElement('tr');

    const codeTd = document.createElement('td');
    codeTd.textContent = prod.codigo;
    tr.appendChild(codeTd);

    const nameTd = document.createElement('td');
    const nameWrap = document.createElement('div');
    nameWrap.className = 'catalog-product-cell';
    nameWrap.appendChild(createFoodIconSvg(prod, 'catalog-row-icon'));
    const nameSpan = document.createElement('span');
    nameSpan.textContent = prod.nombre;
    nameWrap.appendChild(nameSpan);
    nameTd.appendChild(nameWrap);
    tr.appendChild(nameTd);

    const catTd = document.createElement('td');
    catTd.textContent = prod.categoriaNombre;
    tr.appendChild(catTd);

    const destTd = document.createElement('td');
    destTd.textContent = prod.destinoImpresion;
    tr.appendChild(destTd);

    const priceTd = document.createElement('td');
    priceTd.className = 'catalog-price-cell';
    priceTd.textContent = `$${Number(prod.precio).toFixed(2)}`;
    tr.appendChild(priceTd);

    const statusTd = document.createElement('td');
    statusTd.className = 'catalog-status-cell';
    const activeBadge = document.createElement('span');
    const isActive = prod.activo !== false;
    activeBadge.className = isActive ? 'catalog-badge-activo' : 'catalog-badge-inactivo';
    activeBadge.textContent = isActive ? 'Activo' : 'Inactivo';
    statusTd.appendChild(activeBadge);
    if (prod.tieneExtras) {
      const extrasPill = document.createElement('span');
      extrasPill.className = 'catalog-badge-extras';
      extrasPill.textContent = 'Extras';
      statusTd.appendChild(extrasPill);
    }
    tr.appendChild(statusTd);

    const actionTd = document.createElement('td');
    const actionWrap = document.createElement('div');
    actionWrap.className = 'catalog-actions-cell';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => onEditProducto(prod));

    const extrasBtn = document.createElement('button');
    extrasBtn.type = 'button';
    extrasBtn.className = 'btn btn-secondary btn-sm btn-config-extras';
    const extrasCount = Array.isArray(prod.extras) ? prod.extras.length : 0;
    extrasBtn.textContent = extrasCount > 0 ? `Extras (${extrasCount})` : 'Extras';
    extrasBtn.addEventListener('click', () => onOpenExtras(prod));

    const historyBtn = document.createElement('button');
    historyBtn.type = 'button';
    historyBtn.className = 'btn btn-secondary btn-sm';
    historyBtn.textContent = 'Historial';
    historyBtn.addEventListener('click', () => onOpenHistory(prod));

    actionWrap.append(editBtn, extrasBtn, historyBtn);
    actionTd.appendChild(actionWrap);
    tr.appendChild(actionTd);

    tbody.appendChild(tr);
  }
}

function populateCategorySelect(selectEl, categorias) {
  selectEl.innerHTML = '';
  for (const cat of categorias) {
    const opt = document.createElement('option');
    opt.value = String(cat.id);
    opt.textContent = `${cat.nombre} (${cat.destinoImpresion})`;
    selectEl.appendChild(opt);
  }
}

function renderImportSummary(container, summary) {
  container.classList.remove('hidden');
  container.innerHTML = '';

  const act = summary.actualizados ?? summary.productosActualizados ?? 0;
  const precios = summary.preciosActualizados ?? summary.preciosModificados ?? 0;
  const creados = summary.creados ?? summary.productosCreados ?? 0;
  const sinCambios = summary.sinCambios ?? 0;
  const extAct = summary.extrasActualizados ?? 0;
  const extCreados = summary.extrasCreados ?? 0;

  const p = document.createElement('p');
  p.textContent = `Importación completada: ${act} productos actualizados (${precios} cambios de precio), ${creados} nuevos, ${sinCambios} sin cambios`
    + (extCreados > 0 || extAct > 0 ? ` | Extras: ${extCreados} nuevos, ${extAct} actualizados` : '')
    + (summary.clientesProcesados ? ` | Clientes procesados: ${summary.clientesProcesados}` : '');
  container.appendChild(p);

  if (summary.erroresFila?.length) {
    const ul = document.createElement('ul');
    for (const err of summary.erroresFila) {
      const li = document.createElement('li');
      li.textContent = err;
      ul.appendChild(li);
    }
    container.appendChild(ul);
  }
}

export async function renderAdminView(container, session, onLogout) {
  container.classList.add('app-main-fluid');

  const response = await fetch('/views/admin.html', { cache: 'no-cache' });
  container.innerHTML = await response.text();

  const profileNameEl = document.getElementById('admin-profile-name');
  const profileMetaEl = document.getElementById('admin-profile-meta');
  if (profileNameEl) profileNameEl.textContent = session?.nombre || 'Administrador';
  if (profileMetaEl) {
    profileMetaEl.textContent = `${session?.rol || 'Administrador'} · ${formatSessionExpiration(session?.expiresAtUtc)}`;
  }

  document.getElementById('btn-logout-admin')?.addEventListener('click', () => {
    container.classList.remove('app-main-fluid');
    logoutSession();
    onLogout();
  });

  // Dashboard elements
  const lineChartEl = document.getElementById('dash-line-chart');
  const donutChartEl = document.getElementById('dash-donut-chart');
  const ingresosDeltaEl = document.getElementById('dash-ingresos-delta');
  const ordenesValEl = document.getElementById('kpi-ordenes-val');
  const ordenesDeltaEl = document.getElementById('kpi-ordenes-delta');
  const ordenesBarEl = document.getElementById('kpi-ordenes-bar');
  const ticketValEl = document.getElementById('kpi-ticket-val');
  const ticketDeltaEl = document.getElementById('kpi-ticket-delta');
  const ticketBarEl = document.getElementById('kpi-ticket-bar');
  const employeesListEl = document.getElementById('dash-top-employees');
  const productsListEl = document.getElementById('dash-top-products');
  const periodBtns = Array.from(container.querySelectorAll('.dash-period-btn'));

  let currentPeriodo = 'hoy';

  async function loadDashboard(periodo = currentPeriodo) {
    currentPeriodo = periodo;
    for (const b of periodBtns) {
      b.classList.toggle('active', b.dataset.periodo === periodo);
    }

    if (lineChartEl) lineChartEl.innerHTML = '<div class="dash-empty">Cargando métricas...</div>';

    try {
      const data = await apiRequest(`/api/admin/dashboard?periodo=${encodeURIComponent(periodo)}`, { method: 'GET' });
      const res = data?.resumen || {};
      const ing = res.ingresosTotales || { valor: 0, variacionPct: 0 };
      const ord = res.totalOrdenes || { valor: 0, variacionPct: 0 };
      const tick = res.ticketPromedio || { valor: 0, variacionPct: 0 };

      if (ingresosDeltaEl) {
        const sign = Number(ing.variacionPct) > 0 ? '+' : '';
        ingresosDeltaEl.textContent = `${sign}${Number(ing.variacionPct || 0).toFixed(1)}% vs periodo previo`;
      }

      if (ordenesValEl) ordenesValEl.textContent = String(ord.valor || 0);
      setDeltaPill(ordenesDeltaEl, ord.variacionPct);
      if (ordenesBarEl) ordenesBarEl.style.width = `${Math.min(100, Math.max(8, Number(ord.valor || 0) * 4))}%`;

      if (ticketValEl) ticketValEl.textContent = formatCurrency(tick.valor || 0);
      setDeltaPill(ticketDeltaEl, tick.variacionPct);
      if (ticketBarEl) ticketBarEl.style.width = `${Math.min(100, Math.max(8, Number(tick.valor || 0) / 5))}%`;

      renderSalesLineChart(lineChartEl, data?.serieTemporal || []);
      renderRevenueDonutChart(donutChartEl, data?.desgloseCanal, ing.valor || 0);

      // Mejores empleados
      if (employeesListEl) {
        employeesListEl.innerHTML = '';
        const emps = data?.mejoresEmpleados || [];
        if (!emps.length) {
          employeesListEl.innerHTML = '<div class="dash-empty">Sin ventas por personal en este periodo.</div>';
        } else {
          for (const emp of emps) {
            const row = document.createElement('div');
            row.className = 'dash-rank-item';
            row.innerHTML = `
              <div class="dash-rank-left">
                <span class="dash-avatar">${getInitials(emp.nombre)}</span>
                <div>
                  <div class="dash-item-title">${emp.nombre}</div>
                  <div class="dash-item-sub">${emp.rol} · ${emp.totalOrdenes} órd.</div>
                </div>
              </div>
              <div class="dash-item-value">${formatCurrency(emp.totalVentas)}</div>
            `;
            employeesListEl.appendChild(row);
          }
        }
      }

      // Productos más vendidos
      if (productsListEl) {
        productsListEl.innerHTML = '';
        const prods = data?.productosTop || [];
        if (!prods.length) {
          productsListEl.innerHTML = '<div class="dash-empty">Sin productos vendidos en este periodo.</div>';
        } else {
          for (const prod of prods) {
            const row = document.createElement('div');
            row.className = 'dash-rank-item';
            row.innerHTML = `
              <div class="dash-rank-left">
                <span class="dash-cat-pill">${prod.categoria}</span>
                <div>
                  <div class="dash-item-title">${prod.nombre}</div>
                  <div class="dash-item-sub">${formatCurrency(prod.totalVendido)}</div>
                </div>
              </div>
              <div class="dash-item-value">${Number(prod.cantidadVendida || 0)} pzas</div>
            `;
            productsListEl.appendChild(row);
          }
        }
      }
    } catch (err) {
      const msg = err.message || 'No se pudieron cargar las métricas';
      if (lineChartEl) lineChartEl.innerHTML = `<div class="dash-empty">${msg}</div>`;
      showToast(msg, 'error');
    }
  }

  for (const btn of periodBtns) {
    btn.addEventListener('click', () => loadDashboard(btn.dataset.periodo || 'hoy'));
  }

  // Catálogo & Excel
  const statsEl = document.getElementById('catalog-stats');
  const searchInput = document.getElementById('catalog-search-input');
  const catalogTableWrap = document.getElementById('catalog-table-wrap');
  const tbody = document.getElementById('catalog-table-body');
  const categorySelect = document.getElementById('qp-categoria');
  const modal = document.getElementById('price-history-modal');
  const modalSubtitle = document.getElementById('modal-history-subtitle');
  const historyBody = document.getElementById('price-history-body');
  const excelInput = document.getElementById('excel-file-input');
  const excelFileLabel = document.getElementById('excel-selected-filename');

  let allProductos = [];
  const extrasAdminModal = createProductoExtrasAdminModal({
    getAllProductos: () => allProductos,
    onExtrasChanged: () => refreshCatalog()
  });

  const catalogPagination = createTablePagination({
    scrollWrap: catalogTableWrap,
    itemLabel: 'productos',
    defaultPageSize: 50,
    ariaLabel: 'Productos por página',
    onPageChange: () => applyFilter(false)
  });

  const filterToolbar = document.querySelector('#admin-panel-catalogos .catalog-filter-toolbar');
  if (filterToolbar) {
    filterToolbar.appendChild(catalogPagination.pageSizeWrap);
  }

  if (catalogTableWrap?.parentElement) {
    catalogTableWrap.parentElement.insertBefore(
      catalogPagination.paginationBar,
      catalogTableWrap.nextSibling
    );
  }

  document.getElementById('btn-pick-excel')?.addEventListener('click', () => excelInput?.click());
  excelInput?.addEventListener('change', () => {
    const file = excelInput.files?.[0];
    if (excelFileLabel) {
      excelFileLabel.textContent = file ? file.name : 'Ningún archivo seleccionado';
    }
  });

  async function openPriceHistory(prod) {
    modalSubtitle.textContent = `${prod.codigo} — ${prod.nombre} (Precio actual: $${Number(prod.precio).toFixed(2)})`;
    historyBody.innerHTML = '';
    modal.classList.remove('hidden');

    try {
      const rows = await fetchPriceHistory(prod.id);
      if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.textContent = 'Sin cambios de precio registrados.';
        tr.appendChild(td);
        historyBody.appendChild(tr);
        return;
      }

      for (const row of rows) {
        const tr = document.createElement('tr');
        const vals = [
          `$${Number(row.precioAnterior).toFixed(2)}`,
          `$${Number(row.precioNuevo).toFixed(2)}`,
          new Date(row.fechaCambio).toLocaleString(),
          row.usuario
        ];
        for (const val of vals) {
          const td = document.createElement('td');
          td.textContent = val;
          tr.appendChild(td);
        }
        historyBody.appendChild(tr);
      }
    } catch (err) {
      showToast(err.message || 'No se pudo cargar el historial de precios', 'error');
    }
  }

  let allCategorias = [];
  const categoryFilterSelect = document.getElementById('catalog-category-filter');

  async function openEditProducto(prod) {
    const catOpts = allCategorias.map((c) => ({ value: String(c.id), label: `${c.nombre} (${c.destinoImpresion})` }));
    const values = await uiModal.form({
      title: `Editar Producto · ${prod.codigo}`,
      subtitle: 'Los cambios de precio se registran automáticamente en el historial.',
      submitText: 'Guardar Cambios',
      fields: [
        { name: 'nombre', label: 'Nombre del producto', type: 'text', value: prod.nombre, required: true },
        { name: 'precio', label: 'Precio ($)', type: 'number', value: String(Number(prod.precio || 0).toFixed(2)), step: '0.01', min: '0', required: true },
        { name: 'categoriaId', label: 'Categoría', type: 'select', value: String(prod.categoriaId), options: catOpts, required: true },
        { name: 'areaImpresion', label: 'Área de impresión', type: 'select', value: prod.destinoImpresion || 'Cocina', options: ['Cocina', 'Barra'], required: true },
        { name: 'tieneExtras', label: '¿Este producto lleva extras?', type: 'select', value: prod.tieneExtras ? 'true' : 'false', options: [{ value: 'false', label: 'No' }, { value: 'true', label: 'Sí' }] }
      ]
    });
    if (!values) return;
    try {
      await updateProducto(prod.id, {
        codigo: prod.codigo || '',
        nombre: values.nombre.trim(),
        precio: Number(values.precio),
        categoriaId: Number(values.categoriaId),
        esPrecioAbierto: Boolean(prod.esPrecioAbierto),
        activo: prod.activo !== false,
        icono: prod.icono || null,
        areaImpresion: values.areaImpresion,
        tieneExtras: values.tieneExtras === 'true'
      });
      showToast('Producto actualizado correctamente.', 'success');
      await refreshCatalog();
    } catch (err) {
      showToast(err?.message || 'No se pudo actualizar el producto.', 'error');
    }
  }

  function applyFilter(resetPage = true) {
    if (resetPage) catalogPagination.resetPage();
    const q = (searchInput?.value || '').trim().toLowerCase();
    const catIdFilter = categoryFilterSelect?.value ? Number(categoryFilterSelect.value) : null;
    const filtered = allProductos.filter((p) => {
      if (catIdFilter && Number(p.categoriaId) !== catIdFilter) return false;
      if (!q) return true;
      return (
        p.codigo.toLowerCase().includes(q) ||
        p.nombre.toLowerCase().includes(q) ||
        p.categoriaNombre.toLowerCase().includes(q)
      );
    });
    const { pageItems } = catalogPagination.paginate(filtered);
    renderCatalogRows(tbody, pageItems, openPriceHistory, openEditProducto, (prod) => extrasAdminModal.open(prod));
  }

  function renderCategoryOrderEditor(categorias = []) {
    const orderContainer = document.getElementById('admin-categorias-order-list');
    if (!orderContainer) return;
    orderContainer.innerHTML = '';

    const sorted = [...categorias].sort((a, b) => {
      const diff = Number(a.orden ?? 100) - Number(b.orden ?? 100);
      return diff !== 0 ? diff : String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
    });

    for (const cat of sorted) {
      const row = document.createElement('div');
      row.className = 'form-inline';

      const lbl = document.createElement('span');
      lbl.textContent = cat.nombre;

      const numInput = document.createElement('input');
      numInput.type = 'number';
      numInput.min = '1';
      numInput.max = '999';
      numInput.className = 'input-compact denom-qty-input';
      numInput.value = String(cat.orden ?? 100);

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-secondary btn-sm';
      saveBtn.textContent = 'Guardar';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          await updateCategoriaOrden(cat.id, numInput.value);
          showToast(`Orden de ${cat.nombre} actualizado.`, 'success');
          await refreshCatalog();
        } catch (err) {
          showToast(err.message || 'No se pudo actualizar el orden.', 'error');
        } finally {
          saveBtn.disabled = false;
        }
      });

      row.append(numInput, lbl, saveBtn);
      orderContainer.appendChild(row);
    }
  }

  async function refreshCatalog() {
    const result = await syncOrLoadLocalCatalog();
    allProductos = result.snapshot.productos || [];
    const cats = result.snapshot.categorias || [];
    allCategorias = cats;
    populateCategorySelect(categorySelect, cats);
    if (categoryFilterSelect) {
      const prevCat = categoryFilterSelect.value;
      categoryFilterSelect.innerHTML = '<option value="">Todas las categorías</option>';
      for (const c of cats) {
        const opt = document.createElement('option');
        opt.value = String(c.id);
        opt.textContent = c.nombre;
        categoryFilterSelect.appendChild(opt);
      }
      if (prevCat) categoryFilterSelect.value = prevCat;
    }
    renderCategoryOrderEditor(cats);
    if (statsEl) {
      statsEl.textContent = `${allProductos.length} productos | ${result.snapshot.clientes?.length || 0} clientes (${result.fromCache ? 'Caché local' : 'Sincronizado'})`;
    }
    applyFilter(false);
  }

  document.getElementById('btn-close-history-modal')?.addEventListener('click', () => {
    modal?.classList.add('hidden');
  });

  searchInput?.addEventListener('input', () => applyFilter(true));
  categoryFilterSelect?.addEventListener('change', () => applyFilter(true));

  document.getElementById('btn-download-template')?.addEventListener('click', async () => {
    try {
      await downloadExcelTemplate();
      showToast('Plantilla Excel descargada', 'success');
    } catch (err) {
      showToast(err.message || 'Error al descargar plantilla', 'error');
    }
  });

  document.getElementById('btn-download-catalog-excel')?.addEventListener('click', async () => {
    try {
      await downloadCurrentCatalogExcel();
      showToast('Catálogo vigente descargado en Excel.', 'success');
    } catch (err) {
      showToast(err.message || 'Error al descargar catálogo actual', 'error');
    }
  });

  document.getElementById('excel-upload-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = excelInput?.files?.[0];
    if (!file) {
      showToast('Selecciona primero un archivo Excel (.xlsx).', 'error');
      return;
    }

    try {
      const summary = await importExcelFile(file);
      const summaryEl = document.getElementById('excel-import-result');
      renderImportSummary(summaryEl, summary);
      const act = summary.actualizados ?? summary.productosActualizados ?? 0;
      const precios = summary.preciosActualizados ?? summary.preciosModificados ?? 0;
      const creados = summary.creados ?? summary.productosCreados ?? 0;
      const sinCambios = summary.sinCambios ?? 0;
      showToast(`Importación completada: ${act} actualizados (${precios} precios), ${creados} nuevos, ${sinCambios} sin cambios`, 'success');
      excelInput.value = '';
      if (excelFileLabel) excelFileLabel.textContent = 'Ningún archivo seleccionado';
      await refreshCatalog();
    } catch (err) {
      showToast(err.message || 'Error al importar Excel', 'error');
    }
  });

  const iconHiddenInput = document.getElementById('qp-icono');
  const iconPickerEl = document.getElementById('qp-icon-picker');

  function setSelectedProductIcon(key = '') {
    if (iconHiddenInput) iconHiddenInput.value = key;
    if (!iconPickerEl) return;
    iconPickerEl.querySelectorAll('.icon-picker-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.iconKey || '') === key);
    });
  }

  if (iconPickerEl) {
    iconPickerEl.innerHTML = '';
    for (const opt of FOOD_ICON_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'icon-picker-btn';
      btn.dataset.iconKey = opt.key;
      if (opt.key) {
        btn.appendChild(createFoodIconSvg(opt.key, 'icon-picker-svg'));
      }
      const label = document.createElement('span');
      label.textContent = opt.label;
      btn.appendChild(label);
      btn.addEventListener('click', () => setSelectedProductIcon(opt.key));
      iconPickerEl.appendChild(btn);
    }
    setSelectedProductIcon('');
  }

  document.getElementById('quick-product-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const codigo = document.getElementById('qp-codigo').value.trim();
    const nombre = document.getElementById('qp-nombre').value.trim();
    const precio = Number(document.getElementById('qp-precio').value);
    const categoriaId = Number(categorySelect.value);
    const esPrecioAbierto = document.getElementById('qp-abierto').checked;
    const tieneExtras = Boolean(document.getElementById('qp-tiene-extras')?.checked);
    const icono = iconHiddenInput?.value?.trim() || null;

    if (!categoriaId) {
      showToast('Importa o crea al menos una categoría primero.', 'error');
      return;
    }

    try {
      await createProducto({ codigo, nombre, precio, categoriaId, esPrecioAbierto, activo: true, icono, tieneExtras });
      showToast('Producto agregado', 'success');
      event.target.reset();
      setSelectedProductIcon('');
      await refreshCatalog();
    } catch (err) {
      showToast(err.message || 'Error al crear producto', 'error');
    }
  });

  // Navegación Sidebar
  const panelDashboard = document.getElementById('admin-panel-dashboard');
  const panelCatalogos = document.getElementById('admin-panel-catalogos');
  const panelClientes = document.getElementById('admin-panel-clientes');
  const panelCortes = document.getElementById('admin-panel-cortes');
  const panelReportes = document.getElementById('admin-panel-reportes');
  const panelCancelaciones = document.getElementById('admin-panel-cancelaciones');
  const panelFacturas = document.getElementById('admin-panel-facturas');
  const panelMovimientos = document.getElementById('admin-panel-movimientos');
  const panelUsuarios = document.getElementById('admin-panel-usuarios');
  const panelSoporte = document.getElementById('admin-panel-soporte');
  const panelTerminales = document.getElementById('admin-panel-terminales');
  const panelImpresoras = document.getElementById('admin-panel-impresoras');
  const clientesBadge = document.getElementById('admin-nav-clients-badge');
  const terminalsBadge = document.getElementById('admin-nav-terminals-badge');

  const panels = {
    dashboard: panelDashboard,
    catalogos: panelCatalogos,
    clientes: panelClientes,
    cortes: panelCortes,
    reportes: panelReportes,
    cancelaciones: panelCancelaciones,
    facturas: panelFacturas,
    movimientos: panelMovimientos,
    usuarios: panelUsuarios,
    soporte: panelSoporte,
    terminales: panelTerminales,
    impresoras: panelImpresoras
  };

  const tabMap = {
    dashboard: document.getElementById('tab-admin-dashboard'),
    catalogos: document.getElementById('tab-admin-catalogos'),
    clientes: document.getElementById('tab-admin-clientes'),
    cortes: document.getElementById('tab-admin-cortes'),
    reportes: document.getElementById('tab-admin-reportes'),
    cancelaciones: document.getElementById('tab-admin-cancelaciones'),
    facturas: document.getElementById('tab-admin-facturas'),
    movimientos: document.getElementById('tab-admin-movimientos'),
    usuarios: document.getElementById('tab-admin-usuarios'),
    soporte: document.getElementById('tab-admin-soporte'),
    terminales: document.getElementById('tab-admin-terminales'),
    impresoras: document.getElementById('tab-admin-impresoras')
  };

  function showAdminSection(target) {
    for (const [key, panelEl] of Object.entries(panels)) {
      panelEl?.classList.toggle('hidden', key !== target);
    }
    for (const [key, btn] of Object.entries(tabMap)) {
      btn?.classList.toggle('active', key === target);
    }
  }

  let clientesCtrl = { reload: async () => {} };
  try {
    clientesCtrl = mountAdminClientesPanel(panelClientes, {
      onCountChange: (activeCount) => {
        if (clientesBadge) clientesBadge.textContent = String(activeCount);
      }
    });
  } catch (err) {
    console.error('[adminView] Error montando sección de clientes:', err);
  }

  let terminalesCtrl = { reload: async () => {} };
  try {
    terminalesCtrl = mountTerminalesSection(panelTerminales, {
      onCountChange: (activeCount) => {
        if (terminalsBadge) terminalsBadge.textContent = String(activeCount);
      }
    });
  } catch (err) {
    console.error('[adminView] Error montando sección de terminales:', err);
  }

  let cancelacionesCtrl = { reload: async () => {} };
  try {
    cancelacionesCtrl = mountCancelacionesAdminPanel(panelCancelaciones);
  } catch (err) {
    console.error('[adminView] Error montando sección de cancelaciones:', err);
  }

  let facturasCtrl = { reload: async () => {} };
  try {
    facturasCtrl = mountFacturasAdminPanel(panelFacturas);
  } catch (err) {
    console.error('[adminView] Error montando sección de facturas:', err);
  }

  let usuariosCtrl = { reload: async () => {} };
  try {
    usuariosCtrl = mountAdminUsuariosPanel(panelUsuarios);
  } catch (err) {
    console.error('[adminView] Error montando sección de usuarios:', err);
  }

  tabMap.dashboard?.addEventListener('click', async () => {
    showAdminSection('dashboard');
    await loadDashboard(currentPeriodo);
  });
  tabMap.catalogos?.addEventListener('click', async () => {
    showAdminSection('catalogos');
    await refreshCatalog();
  });
  tabMap.clientes?.addEventListener('click', async () => {
    showAdminSection('clientes');
    await clientesCtrl.reload();
  });
  tabMap.cortes?.addEventListener('click', async () => {
    showAdminSection('cortes');
    await mountAdminCortesPanel(panelCortes);
  });
  tabMap.reportes?.addEventListener('click', async () => {
    showAdminSection('reportes');
    await mountReportesAdminPanel(panelReportes);
  });
  tabMap.cancelaciones?.addEventListener('click', async () => {
    showAdminSection('cancelaciones');
    await cancelacionesCtrl.reload();
  });
  tabMap.facturas?.addEventListener('click', async () => {
    showAdminSection('facturas');
    await facturasCtrl.reload();
  });
  tabMap.soporte?.addEventListener('click', async () => {
    showAdminSection('soporte');
    await mountSoporteView(panelSoporte, true);
  });
  tabMap.usuarios?.addEventListener('click', async () => {
    showAdminSection('usuarios');
    await usuariosCtrl.reload();
  });
  tabMap.terminales?.addEventListener('click', async () => {
    showAdminSection('terminales');
    await terminalesCtrl.reload();
  });
  tabMap.impresoras?.addEventListener('click', async () => {
    showAdminSection('impresoras');
    await mountImpresorasSection(panelImpresoras);
  });

  showAdminSection('dashboard');
  await Promise.allSettled([
    loadDashboard('hoy'),
    refreshCatalog(),
    clientesCtrl.reload(),
    terminalesCtrl.reload()
  ]);
}
