import { logoutSession } from '../api/authApi.js?v=27';
import {
  createProducto,
  downloadExcelTemplate,
  fetchPriceHistory,
  importExcelFile
} from '../api/catalogoApi.js?v=27';
import { syncOrLoadLocalCatalog } from '../api/syncApi.js?v=27';
import { mountAdminCortesPanel } from './cortesView.js?v=27';
import { mountMovimientosView } from './movimientosView.js?v=27';
import { mountSoporteView } from './soporteView.js?v=27';
import { mountTerminalesSection } from './terminalesSection.js?v=27';
import { showToast } from './toast.js?v=27';

function renderCatalogRows(tbody, productos, onOpenHistory) {
  tbody.innerHTML = '';

  if (!productos.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.textContent = 'Sin productos que coincidan con el filtro.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const prod of productos) {
    const tr = document.createElement('tr');

    const cells = [
      prod.codigo,
      prod.nombre,
      prod.categoriaNombre,
      prod.destinoImpresion,
      `$${Number(prod.precio).toFixed(2)}`
    ];

    for (const val of cells) {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    }

    const actionTd = document.createElement('td');
    const historyBtn = document.createElement('button');
    historyBtn.type = 'button';
    historyBtn.className = 'btn btn-secondary btn-sm';
    historyBtn.textContent = 'Historial';
    historyBtn.addEventListener('click', () => onOpenHistory(prod));
    actionTd.appendChild(historyBtn);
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

  const p = document.createElement('p');
  p.textContent = `Creados: ${summary.productosCreados} | Actualizados: ${summary.productosActualizados} | Precios modificados: ${summary.preciosModificados} | Clientes procesados: ${summary.clientesProcesados}`;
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
  const response = await fetch('/views/admin.html', { cache: 'no-cache' });
  container.innerHTML = await response.text();

  const info = document.getElementById('admin-session-info');
  if (info) {
    info.textContent = `Maestro: ${session.nombre} | Expiración: ${session.expiresAtUtc}`;
  }

  document.getElementById('btn-logout-admin')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });

  const statsEl = document.getElementById('catalog-stats');
  const searchInput = document.getElementById('catalog-search-input');
  const tbody = document.getElementById('catalog-table-body');
  const categorySelect = document.getElementById('qp-categoria');
  const modal = document.getElementById('price-history-modal');
  const modalSubtitle = document.getElementById('modal-history-subtitle');
  const historyBody = document.getElementById('price-history-body');

  let allProductos = [];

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

  function applyFilter() {
    const q = (searchInput?.value || '').trim().toLowerCase();
    const filtered = !q
      ? allProductos
      : allProductos.filter((p) =>
          p.codigo.toLowerCase().includes(q) ||
          p.nombre.toLowerCase().includes(q) ||
          p.categoriaNombre.toLowerCase().includes(q));
    renderCatalogRows(tbody, filtered, openPriceHistory);
  }

  async function refreshCatalog() {
    const result = await syncOrLoadLocalCatalog();
    allProductos = result.snapshot.productos || [];
    populateCategorySelect(categorySelect, result.snapshot.categorias || []);
    if (statsEl) {
      statsEl.textContent = `${allProductos.length} productos | ${result.snapshot.clientes?.length || 0} clientes (${result.fromCache ? 'Caché local' : 'Sincronizado'})`;
    }
    applyFilter();
  }

  document.getElementById('btn-close-history-modal')?.addEventListener('click', () => {
    modal?.classList.add('hidden');
  });

  searchInput?.addEventListener('input', applyFilter);

  document.getElementById('btn-download-template')?.addEventListener('click', async () => {
    try {
      await downloadExcelTemplate();
      showToast('Plantilla Excel descargada', 'success');
    } catch (err) {
      showToast(err.message || 'Error al descargar plantilla', 'error');
    }
  });

  document.getElementById('excel-upload-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fileInput = document.getElementById('excel-file-input');
    const file = fileInput?.files?.[0];
    if (!file) return;

    try {
      const summary = await importExcelFile(file);
      renderImportSummary(document.getElementById('excel-import-result'), summary);
      showToast('Importación Excel completada', 'success');
      fileInput.value = '';
      await refreshCatalog();
    } catch (err) {
      showToast(err.message || 'Error al importar Excel', 'error');
    }
  });

  document.getElementById('quick-product-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const codigo = document.getElementById('qp-codigo').value.trim();
    const nombre = document.getElementById('qp-nombre').value.trim();
    const precio = Number(document.getElementById('qp-precio').value);
    const categoriaId = Number(categorySelect.value);
    const esPrecioAbierto = document.getElementById('qp-abierto').checked;

    if (!categoriaId) {
      showToast('Importa o crea al menos una categoría primero.', 'error');
      return;
    }

    try {
      await createProducto({ codigo, nombre, precio, categoriaId, esPrecioAbierto, activo: true });
      showToast('Producto agregado', 'success');
      event.target.reset();
      await refreshCatalog();
    } catch (err) {
      showToast(err.message || 'Error al crear producto', 'error');
    }
  });

  const panelCortes = document.getElementById('admin-panel-cortes');
  const panelMovimientos = document.getElementById('admin-panel-movimientos');
  const panelSoporte = document.getElementById('admin-panel-soporte');
  const panelTerminales = document.getElementById('admin-panel-terminales');
  const catalogCards = Array.from(container.querySelectorAll('section.panel-grid > article.card')).slice(0, 2);

  const tabMap = {
    catalogos: document.getElementById('tab-admin-catalogos'),
    cortes: document.getElementById('tab-admin-cortes'),
    movimientos: document.getElementById('tab-admin-movimientos'),
    soporte: document.getElementById('tab-admin-soporte'),
    terminales: document.getElementById('tab-admin-terminales')
  };

  function showAdminSection(target) {
    const showCatalogs = target === 'catalogos';
    for (const c of catalogCards) c.classList.toggle('hidden', !showCatalogs && c !== catalogCards[0]);
    panelCortes?.classList.toggle('hidden', target !== 'cortes');
    panelMovimientos?.classList.toggle('hidden', target !== 'movimientos');
    panelSoporte?.classList.toggle('hidden', target !== 'soporte');
    panelTerminales?.classList.toggle('hidden', target !== 'terminales');

    for (const [key, btn] of Object.entries(tabMap)) {
      if (!btn) continue;
      const isActive = key === target;
      btn.classList.toggle('btn-primary', isActive);
      btn.classList.toggle('btn-auto', isActive);
      btn.classList.toggle('btn-secondary', !isActive);
    }
  }

  let terminalesCtrl = { reload: async () => {} };
  try {
    terminalesCtrl = mountTerminalesSection(panelTerminales);
  } catch (err) {
    console.error('[adminView] Error montando sección de terminales:', err);
  }

  tabMap.catalogos?.addEventListener('click', () => showAdminSection('catalogos'));
  tabMap.cortes?.addEventListener('click', async () => {
    showAdminSection('cortes');
    await mountAdminCortesPanel(panelCortes);
  });
  tabMap.movimientos?.addEventListener('click', async () => {
    showAdminSection('movimientos');
    await mountMovimientosView(panelMovimientos);
  });
  tabMap.soporte?.addEventListener('click', async () => {
    showAdminSection('soporte');
    await mountSoporteView(panelSoporte, true);
  });
  tabMap.terminales?.addEventListener('click', async () => {
    showAdminSection('terminales');
    await terminalesCtrl.reload();
  });

  await Promise.allSettled([refreshCatalog(), terminalesCtrl.reload()]);
}
