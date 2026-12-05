import { logoutSession } from '../api/authApi.js';
import { cancelarFolio, createFolio, fetchFoliosActivos, liquidarFolio } from '../api/folioApi.js';
import { printFolioTicket } from '../api/printApi.js';
import { syncOrLoadLocalCatalog } from '../api/syncApi.js';
import { sqliteClient } from '../offline/sqliteClient.js';
import { syncQueue } from '../offline/syncQueue.js';
import { CartManager } from './cartManager.js';
import { mountPosCortesPanel } from './cortesView.js';
import { mountSoporteView } from './soporteView.js';
import { showToast } from './toast.js';

function createLocalUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `off-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

export async function renderPosView(container, session, onLogout, onQueueChanged) {
  const response = await fetch('/views/pos.html');
  container.innerHTML = await response.text();

  const syncResult = await syncOrLoadLocalCatalog();
  const categorias = syncResult.snapshot.categorias || [];
  const productos = syncResult.snapshot.productos || [];
  const clientes = syncResult.snapshot.clientes || [];

  const cart = new CartManager();
  let selectedCanal = 'Mostrador';
  let selectedCategoriaId = null;
  let pendingCancelFolioId = null;

  const info = document.getElementById('pos-session-info');
  if (info) {
    info.textContent = `${session.nombre} (${session.rol}) | Catálogo: ${productos.length} productos (${syncResult.fromCache ? 'Modo Offline' : 'Sincronizado'})`;
  }

  document.getElementById('btn-logout-pos')?.addEventListener('click', () => {
    logoutSession();
    onLogout();
  });

  const panelVenta = document.getElementById('pos-panel-venta');
  const panelPendientes = document.getElementById('pos-panel-pendientes');
  const tabVenta = document.getElementById('tab-pos-venta');
  const tabPendientes = document.getElementById('tab-pos-pendientes');

  const btnMostrador = document.getElementById('btn-canal-mostrador');
  const btnDomicilio = document.getElementById('btn-canal-domicilio');
  const domicilioBox = document.getElementById('domicilio-client-box');
  const domicilioSelect = document.getElementById('domicilio-cliente-select');
  const domNombre = document.getElementById('domicilio-nombre');
  const domTel = document.getElementById('domicilio-telefono');
  const domDir = document.getElementById('domicilio-direccion');

  const pillsContainer = document.getElementById('pos-category-pills');
  const gridContainer = document.getElementById('pos-product-grid');
  const cartContainer = document.getElementById('pos-cart-items');
  const subtotalEl = document.getElementById('pos-subtotal');
  const anticipoInput = document.getElementById('pos-anticipo');
  const saldoEl = document.getElementById('pos-saldo');
  const metodoSelect = document.getElementById('pos-metodo-pago');

  const openPriceModal = document.getElementById('open-price-modal');
  const motivoModal = document.getElementById('folio-motivo-modal');
  const foliosBody = document.getElementById('pos-folios-body');

  for (const cli of clientes) {
    const opt = document.createElement('option');
    opt.value = String(cli.id);
    opt.textContent = cli.telefono ? `${cli.nombre} (${cli.telefono})` : cli.nombre;
    domicilioSelect.appendChild(opt);
  }

  domicilioSelect.addEventListener('change', () => {
    const id = Number(domicilioSelect.value);
    const cli = clientes.find((c) => c.id === id);
    if (!cli) return;
    domNombre.value = cli.nombre || '';
    domTel.value = cli.telefono || '';
    domDir.value = cli.direccion || '';
  });

  function setCanal(canal) {
    selectedCanal = canal;
    btnMostrador.classList.toggle('active', canal === 'Mostrador');
    btnDomicilio.classList.toggle('active', canal === 'Domicilio');
    domicilioBox.classList.toggle('hidden', canal !== 'Domicilio');
    updateTotals();
  }

  btnMostrador.addEventListener('click', () => setCanal('Mostrador'));
  btnDomicilio.addEventListener('click', () => setCanal('Domicilio'));

  function renderCategoryPills() {
    pillsContainer.innerHTML = '';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `btn btn-sm ${selectedCategoriaId === null ? 'btn-primary btn-auto' : 'btn-secondary'}`;
    allBtn.textContent = 'Todos';
    allBtn.addEventListener('click', () => {
      selectedCategoriaId = null;
      renderCategoryPills();
      renderProductGrid();
    });
    pillsContainer.appendChild(allBtn);

    for (const cat of categorias) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-sm ${selectedCategoriaId === cat.id ? 'btn-primary btn-auto' : 'btn-secondary'}`;
      btn.textContent = cat.nombre;
      btn.addEventListener('click', () => {
        selectedCategoriaId = cat.id;
        renderCategoryPills();
        renderProductGrid();
      });
      pillsContainer.appendChild(btn);
    }
  }

  function renderProductGrid() {
    gridContainer.innerHTML = '';
    const list = selectedCategoriaId === null
      ? productos
      : productos.filter((p) => p.categoriaId === selectedCategoriaId);

    for (const prod of list) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'product-tile';

      const nameEl = document.createElement('strong');
      nameEl.textContent = prod.nombre;

      const priceEl = document.createElement('span');
      priceEl.textContent = prod.esPrecioAbierto ? 'Precio abierto' : `$${Number(prod.precio).toFixed(2)}`;

      tile.appendChild(nameEl);
      tile.appendChild(priceEl);

      tile.addEventListener('click', () => {
        if (prod.esPrecioAbierto) {
          document.getElementById('op-descripcion').value = prod.nombre;
          document.getElementById('op-monto').value = '';
          openPriceModal.classList.remove('hidden');
          return;
        }
        cart.addCatalogProduct(prod);
        renderCart();
      });

      gridContainer.appendChild(tile);
    }
  }

  function updateTotals() {
    const subtotal = cart.getSubtotal();
    subtotalEl.textContent = `$${subtotal.toFixed(2)}`;

    const rawAnticipo = anticipoInput.value.trim();
    const anticipo = rawAnticipo === ''
      ? (selectedCanal === 'Domicilio' ? 0 : subtotal)
      : Math.min(subtotal, Math.max(0, Number(rawAnticipo) || 0));

    const saldo = Math.max(0, subtotal - anticipo);
    saldoEl.textContent = `$${saldo.toFixed(2)}`;
  }

  function renderCart() {
    cartContainer.innerHTML = '';
    if (!cart.items.length) {
      const empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = 'Agrega productos o un precio abierto.';
      cartContainer.appendChild(empty);
      updateTotals();
      return;
    }

    cart.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'cart-item';

      const label = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.descripcionLibre || item.productoNombre;
      const sub = document.createElement('div');
      sub.textContent = `${item.cantidad} x $${item.precioUnitario.toFixed(2)} = $${item.importe.toFixed(2)}`;
      label.appendChild(title);
      label.appendChild(sub);

      const controls = document.createElement('div');
      controls.className = 'form-inline';

      const minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'btn btn-secondary btn-sm';
      minusBtn.textContent = '-';
      minusBtn.addEventListener('click', () => {
        cart.updateQuantity(idx, -1);
        renderCart();
      });

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'btn btn-secondary btn-sm';
      plusBtn.textContent = '+';
      plusBtn.addEventListener('click', () => {
        cart.updateQuantity(idx, 1);
        renderCart();
      });

      controls.appendChild(minusBtn);
      controls.appendChild(plusBtn);
      row.appendChild(label);
      row.appendChild(controls);
      cartContainer.appendChild(row);
    });

    updateTotals();
  }

  anticipoInput.addEventListener('input', updateTotals);

  document.getElementById('btn-open-price')?.addEventListener('click', () => {
    document.getElementById('op-descripcion').value = '';
    document.getElementById('op-monto').value = '';
    openPriceModal.classList.remove('hidden');
  });

  document.getElementById('btn-close-open-price')?.addEventListener('click', () => {
    openPriceModal.classList.add('hidden');
  });

  document.getElementById('open-price-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const desc = document.getElementById('op-descripcion').value;
    const monto = Number(document.getElementById('op-monto').value);
    if (!monto || monto <= 0) return;
    cart.addOpenPriceItem(desc, monto);
    openPriceModal.classList.add('hidden');
    renderCart();
  });

  document.getElementById('btn-confirm-folio')?.addEventListener('click', async () => {
    if (!cart.items.length) {
      showToast('Agrega al menos un artículo a la comanda.', 'error');
      return;
    }

    const subtotal = cart.getSubtotal();
    const rawAnticipo = anticipoInput.value.trim();
    const anticipo = rawAnticipo === ''
      ? (selectedCanal === 'Domicilio' ? 0 : subtotal)
      : Number(rawAnticipo);

    if (anticipo < 0 || anticipo > subtotal) {
      showToast('El anticipo debe estar entre $0 y el subtotal.', 'error');
      return;
    }

    if (selectedCanal === 'Domicilio' && (!domNombre.value.trim() || !domDir.value.trim())) {
      showToast('En Domicilio debes capturar Nombre y Dirección del cliente.', 'error');
      return;
    }

    const clienteUuid = createLocalUuid();
    const payload = {
      clienteUuid,
      tipoCanal: selectedCanal,
      anticipo,
      metodoPago: metodoSelect.value,
      clienteId: domicilioSelect.value ? Number(domicilioSelect.value) : null,
      clienteNombre: selectedCanal === 'Domicilio' ? domNombre.value.trim() : null,
      clienteTelefono: selectedCanal === 'Domicilio' ? domTel.value.trim() : null,
      clienteDireccion: selectedCanal === 'Domicilio' ? domDir.value.trim() : null,
      detalles: cart.items.map((i) => ({
        productoId: i.productoId,
        descripcionLibre: i.descripcionLibre,
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario
      }))
    };

    let folioForPrint;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const res = await createFolio(payload);
      folioForPrint = res.folio;
      showToast(`Folio #${folioForPrint.numeroFolioConsecutivo} (${folioForPrint.estado}) creado.`, 'success');
    } catch {
      const localId = `OFF-${String(Date.now()).slice(-4)}`;
      const saldoPendiente = Number((subtotal - anticipo).toFixed(2));
      const estado = selectedCanal === 'Domicilio'
        ? (saldoPendiente > 0 ? 'EnRuta' : 'Pagada')
        : (saldoPendiente === 0 ? 'Pagada' : 'Abierta');

      folioForPrint = {
        localId,
        clienteUuid,
        tipoCanal: selectedCanal,
        estado,
        subtotal,
        anticipo,
        saldoPendiente,
        metodoPago: payload.metodoPago,
        fechaCreacion: new Date().toISOString(),
        clienteNombre: payload.clienteNombre,
        clienteTelefono: payload.clienteTelefono,
        clienteDireccion: payload.clienteDireccion,
        detalles: cart.items.map((i) => ({ ...i }))
      };

      await sqliteClient.saveOfflineFolio(folioForPrint);
      await syncQueue.enqueue('Folio', localId, 'CREATE', payload);
      if (onQueueChanged) await onQueueChanged();
      showToast(`Guardado offline como ${localId}. Se sincronizará al recuperar red.`, 'info');
    }

    try {
      await printFolioTicket(folioForPrint, session.nombre);
    } catch {
      showToast('Folio guardado, pero PrintAgent no respondió en puerto 5155.', 'error');
    }

    cart.clear();
    anticipoInput.value = '';
    renderCart();
  });

  async function loadPendingFolios() {
    foliosBody.innerHTML = '';
    let list = [];
    try {
      if (navigator.onLine) {
        list = await fetchFoliosActivos();
      }
    } catch {
      // Fallback to local offline folios
    }

    const offline = await sqliteClient.getOfflineFolios();
    const combined = [...offline, ...list];

    if (!combined.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'No hay folios activos o pendientes.';
      tr.appendChild(td);
      foliosBody.appendChild(tr);
      return;
    }

    for (const f of combined) {
      const tr = document.createElement('tr');
      const folioNum = f.numeroFolioConsecutivo ? `#${f.numeroFolioConsecutivo}` : f.localId;
      const vals = [
        folioNum,
        f.tipoCanal,
        f.estado,
        f.clienteNombre || 'Mostrador',
        `$${Number(f.subtotal).toFixed(2)}`,
        `$${Number(f.anticipo).toFixed(2)}`,
        `$${Number(f.saldoPendiente).toFixed(2)}`
      ];
      for (const v of vals) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      }

      const actionsTd = document.createElement('td');
      actionsTd.className = 'form-inline';

      if (f.id && (f.estado === 'EnRuta' || f.estado === 'Abierta')) {
        const liqBtn = document.createElement('button');
        liqBtn.type = 'button';
        liqBtn.className = 'btn btn-primary btn-sm btn-auto';
        liqBtn.textContent = 'Liquidar';
        liqBtn.addEventListener('click', async () => {
          try {
            await liquidarFolio(f.id, metodoSelect.value, 'Liquidación en caja');
            showToast(`Folio #${f.numeroFolioConsecutivo} liquidado`, 'success');
            await loadPendingFolios();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        actionsTd.appendChild(liqBtn);
      }

      if (f.id && f.estado !== 'Cancelada') {
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary btn-sm';
        cancelBtn.textContent = 'Cancelar';
        cancelBtn.addEventListener('click', () => {
          pendingCancelFolioId = f.id;
          document.getElementById('motivo-modal-subtitle').textContent = `Folio #${f.numeroFolioConsecutivo} (${f.tipoCanal})`;
          document.getElementById('folio-motivo-input').value = '';
          motivoModal.classList.remove('hidden');
        });
        actionsTd.appendChild(cancelBtn);
      }

      tr.appendChild(actionsTd);
      foliosBody.appendChild(tr);
    }
  }

  document.getElementById('btn-close-motivo-modal')?.addEventListener('click', () => {
    motivoModal.classList.add('hidden');
  });

  document.getElementById('folio-motivo-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const motivo = document.getElementById('folio-motivo-input').value.trim();
    if (!motivo || !pendingCancelFolioId) return;
    try {
      await cancelarFolio(pendingCancelFolioId, motivo);
      motivoModal.classList.add('hidden');
      showToast('Folio cancelado y auditado', 'success');
      await loadPendingFolios();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const panelCortes = document.getElementById('pos-panel-cortes');
  const panelSoporte = document.getElementById('pos-panel-soporte');
  const tabCortes = document.getElementById('tab-pos-cortes');
  const tabSoporte = document.getElementById('tab-pos-soporte');

  function showPosPanel(target) {
    for (const p of [panelVenta, panelPendientes, panelCortes, panelSoporte]) {
      p.classList.toggle('hidden', p !== target);
    }
  }

  tabVenta.addEventListener('click', () => showPosPanel(panelVenta));

  tabPendientes.addEventListener('click', async () => {
    showPosPanel(panelPendientes);
    await loadPendingFolios();
  });

  tabCortes?.addEventListener('click', async () => {
    showPosPanel(panelCortes);
    await mountPosCortesPanel(panelCortes);
  });

  tabSoporte?.addEventListener('click', async () => {
    showPosPanel(panelSoporte);
    await mountSoporteView(panelSoporte, false);
  });

  document.getElementById('btn-refresh-folios')?.addEventListener('click', loadPendingFolios);

  renderCategoryPills();
  renderProductGrid();
  renderCart();
}
