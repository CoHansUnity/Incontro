import { createCafeMixPesoModal, isCafeKgProduct } from './cafeMixPesoModal.js?v=122';

export function createModifiersModal({
  productos,
  categorias,
  categoriaNameMap,
  cart,
  renderCart,
  formatMxn
}) {
  // === MODIFICADOR DE REFRESCOS ===
  const refrescoModal = document.getElementById('refresco-modifier-modal');
  const refrescoSizeGrid = document.getElementById('refresco-size-grid');
  const refrescoFlavorGrid = document.getElementById('refresco-flavor-grid');
  const refrescoNoteInput = document.getElementById('refresco-note-input');
  const refrescoSummary = document.getElementById('refresco-selection-summary');
  const btnAddRefrescoToCart = document.getElementById('btn-add-refresco-to-cart');

  let refrescoSelectedSizeProd = null;
  let refrescoSelectedFlavor = null;

  function isRefrescoModifierProduct(prod) {
    if (!prod || prod.esPrecioAbierto) return false;
    return /^REFRESCO\b/i.test(String(prod.nombre || '').trim());
  }

  function getRefrescoSizeProducts() {
    return productos
      .filter((p) => p.activo !== false && isRefrescoModifierProduct(p))
      .sort((a, b) => Number(a.precio || 0) - Number(b.precio || 0));
  }

  function getRefrescoFlavors() {
    const cat = categorias.find((c) => String(c.nombre || '').trim().toUpperCase() === 'SABORES REFRESCO');
    if (!cat) return [];
    return productos
      .filter((p) => p.activo !== false && p.categoriaId === cat.id)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  function updateRefrescoSummary() {
    const ready = Boolean(refrescoSelectedSizeProd && refrescoSelectedFlavor);
    if (btnAddRefrescoToCart) btnAddRefrescoToCart.disabled = !ready;
    if (!refrescoSummary) return;
    if (!refrescoSelectedSizeProd) {
      refrescoSummary.textContent = 'Selecciona un tamaño de refresco';
      return;
    }
    if (!refrescoSelectedFlavor) {
      refrescoSummary.textContent = `${refrescoSelectedSizeProd.nombre} (${formatMxn(refrescoSelectedSizeProd.precio)}) · Falta elegir sabor`;
      return;
    }
    const note = (refrescoNoteInput?.value || '').trim();
    refrescoSummary.textContent = `${refrescoSelectedSizeProd.nombre} (${formatMxn(refrescoSelectedSizeProd.precio)}) · Sabor: ${refrescoSelectedFlavor}${note ? ` · Nota: ${note}` : ''}`;
  }

  function renderRefrescoSizeButtons() {
    if (!refrescoSizeGrid) return;
    refrescoSizeGrid.innerHTML = '';
    for (const sp of getRefrescoSizeProducts()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pizza-size-btn ${refrescoSelectedSizeProd?.id === sp.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${sp.nombre.replace(/^REFRESCO\s+/i, '')}</span><span class="pizza-size-price">${formatMxn(sp.precio)}</span>`;
      btn.addEventListener('click', () => {
        refrescoSelectedSizeProd = sp;
        renderRefrescoSizeButtons();
        updateRefrescoSummary();
      });
      refrescoSizeGrid.appendChild(btn);
    }
  }

  function renderRefrescoFlavorButtons() {
    if (!refrescoFlavorGrid) return;
    refrescoFlavorGrid.innerHTML = '';
    const flavors = getRefrescoFlavors();
    if (!flavors.length) {
      const p = document.createElement('p');
      p.className = 'card-subtitle';
      p.textContent = 'No hay sabores activos en la categoría SABORES REFRESCO.';
      refrescoFlavorGrid.appendChild(p);
      return;
    }
    for (const fl of flavors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pizza-flavor-btn ${refrescoSelectedFlavor === fl.nombre ? 'active' : ''}`;
      btn.textContent = fl.nombre;
      btn.addEventListener('click', () => {
        refrescoSelectedFlavor = fl.nombre;
        renderRefrescoFlavorButtons();
        updateRefrescoSummary();
      });
      refrescoFlavorGrid.appendChild(btn);
    }
  }

  function openRefrescoModifierModal(prod) {
    if (!refrescoModal) return;
    refrescoSelectedSizeProd = prod;
    refrescoSelectedFlavor = null;
    if (refrescoNoteInput) refrescoNoteInput.value = '';
    renderRefrescoSizeButtons();
    renderRefrescoFlavorButtons();
    updateRefrescoSummary();
    if (!refrescoModal.open) refrescoModal.showModal();
  }

  refrescoNoteInput?.addEventListener('input', updateRefrescoSummary);
  document.getElementById('btn-close-refresco-modal')?.addEventListener('click', () => refrescoModal?.close());
  document.getElementById('btn-cancel-refresco-modal')?.addEventListener('click', () => refrescoModal?.close());
  refrescoModal?.addEventListener('click', (e) => { if (e.target === refrescoModal) refrescoModal.close(); });
  btnAddRefrescoToCart?.addEventListener('click', () => {
    if (!refrescoSelectedSizeProd || !refrescoSelectedFlavor) return;
    const note = (refrescoNoteInput?.value || '').replace(/\|/g, ' ').trim();
    const parts = [refrescoSelectedSizeProd.nombre, `Sabor: ${refrescoSelectedFlavor}`];
    if (note) parts.push(`Nota: ${note}`);
    cart.addCatalogProduct(refrescoSelectedSizeProd, {
      descripcionLibre: parts.join(' | '),
      saborLabel: refrescoSelectedFlavor,
      notaCocina: note || null
    });
    renderCart();
    refrescoModal?.close();
  });

  // === MATRIZ DE BAGUETTES ===
  const baguetteModal = document.getElementById('baguette-modifier-modal');
  const baguetteVariantGrid = document.getElementById('baguette-variant-grid');
  const baguetteExtrasGrid = document.getElementById('baguette-extras-grid');
  const baguetteKitchenNote = document.getElementById('baguette-kitchen-note');
  const baguetteSummary = document.getElementById('baguette-selection-summary');
  const btnAddBaguetteToCart = document.getElementById('btn-add-baguette-to-cart');

  const BAGUETTE_EXTRA_NAMES = new Set([
    'ADEREZO/PARMESANO',
    'QUESO BLANCO/AMARILLO/GOUDA',
    'C/FRIA SANDWICH',
    'CF BAGUETTE O ENS',
    'CARNE RES',
    'CARNE POLLO',
    'LATA ATUN',
    'PORCION PIERNA'
  ]);

  let baguetteSelectedProd = null;
  let baguetteSelectedExtras = [];

  function isBaguetteModifierProduct(prod) {
    if (!prod || prod.esPrecioAbierto) return false;
    const catName = String(categoriaNameMap.get(prod.categoriaId) || prod.categoriaNombre || '').toUpperCase();
    if (!catName.includes('BAGUETTE')) return false;
    return /^BAGUETTE\b/i.test(String(prod.nombre || '').trim());
  }

  function getBaguetteVariants() {
    return productos
      .filter((p) => p.activo !== false && isBaguetteModifierProduct(p))
      .sort((a, b) => Number(a.precio || 0) - Number(b.precio || 0));
  }

  function getBaguetteExtraProducts() {
    const extCat = categorias.find((c) => String(c.nombre || '').trim().toUpperCase() === 'EXTRAS/MEDIAS');
    return productos
      .filter((p) => {
        if (p.activo === false) return false;
        if (extCat && p.categoriaId !== extCat.id) return false;
        return BAGUETTE_EXTRA_NAMES.has(String(p.nombre || '').trim().toUpperCase());
      })
      .sort((a, b) => Number(a.precio || 0) - Number(b.precio || 0));
  }

  function updateBaguetteSummary() {
    if (!baguetteSelectedProd || !baguetteSummary) return;
    const extrasSum = baguetteSelectedExtras.reduce((acc, ex) => acc + Number(ex.precio || 0), 0);
    const total = Number(baguetteSelectedProd.precio || 0) + extrasSum;
    const extrasText = baguetteSelectedExtras.length
      ? ` · Extras: ${baguetteSelectedExtras.map((e) => e.nombre).join(', ')}`
      : '';
    const note = (baguetteKitchenNote?.value || '').trim();
    baguetteSummary.textContent = `${baguetteSelectedProd.nombre} (${formatMxn(total)})${extrasText}${note ? ` · Nota: ${note}` : ''}`;
  }

  function renderBaguetteVariantButtons() {
    if (!baguetteVariantGrid) return;
    baguetteVariantGrid.innerHTML = '';
    for (const vp of getBaguetteVariants()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pizza-size-btn ${baguetteSelectedProd?.id === vp.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${vp.nombre}</span><span class="pizza-size-price">${formatMxn(vp.precio)}</span>`;
      btn.addEventListener('click', () => {
        baguetteSelectedProd = vp;
        renderBaguetteVariantButtons();
        updateBaguetteSummary();
      });
      baguetteVariantGrid.appendChild(btn);
    }
  }

  function renderBaguetteExtrasButtons() {
    if (!baguetteExtrasGrid) return;
    baguetteExtrasGrid.innerHTML = '';
    for (const ex of getBaguetteExtraProducts()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = baguetteSelectedExtras.some((x) => x.id === ex.id);
      btn.className = `extra-chip-btn ${isActive ? 'active' : ''}`;
      btn.innerHTML = `<span>${ex.nombre}</span><span class="extra-chip-price">+${formatMxn(ex.precio)}</span>`;
      btn.addEventListener('click', () => {
        if (isActive) {
          baguetteSelectedExtras = baguetteSelectedExtras.filter((x) => x.id !== ex.id);
        } else {
          baguetteSelectedExtras = [...baguetteSelectedExtras, ex];
        }
        renderBaguetteExtrasButtons();
        updateBaguetteSummary();
      });
      baguetteExtrasGrid.appendChild(btn);
    }
  }

  function openBaguetteModifierModal(prod) {
    if (!baguetteModal) return;
    baguetteSelectedProd = prod;
    baguetteSelectedExtras = [];
    if (baguetteKitchenNote) baguetteKitchenNote.value = '';
    renderBaguetteVariantButtons();
    renderBaguetteExtrasButtons();
    updateBaguetteSummary();
    if (!baguetteModal.open) baguetteModal.showModal();
  }

  baguetteKitchenNote?.addEventListener('input', updateBaguetteSummary);
  document.getElementById('btn-close-baguette-modal')?.addEventListener('click', () => baguetteModal?.close());
  document.getElementById('btn-cancel-baguette-modal')?.addEventListener('click', () => baguetteModal?.close());
  baguetteModal?.addEventListener('click', (e) => { if (e.target === baguetteModal) baguetteModal.close(); });
  btnAddBaguetteToCart?.addEventListener('click', () => {
    if (!baguetteSelectedProd) return;
    const extrasSum = baguetteSelectedExtras.reduce((acc, ex) => acc + Number(ex.precio || 0), 0);
    const totalUnitPrice = Number(baguetteSelectedProd.precio || 0) + extrasSum;
    const note = (baguetteKitchenNote?.value || '').replace(/\|/g, ' ').trim();
    const parts = [baguetteSelectedProd.nombre];
    if (baguetteSelectedExtras.length) parts.push(`Extras: ${baguetteSelectedExtras.map((e) => e.nombre).join(', ')}`);
    if (note) parts.push(`Nota: ${note}`);
    cart.addCatalogProduct(baguetteSelectedProd, {
      descripcionLibre: parts.length > 1 ? parts.join(' | ') : null,
      precioUnitario: totalUnitPrice,
      notaCocina: note || null
    });
    renderCart();
    baguetteModal?.close();
  });

  // === VENTA POR GRAMOS EXACTOS (PRODUCTOS POR KG) ===
  const cafeMixModal = createCafeMixPesoModal({ cart, formatMxn, renderCart });
  const pesoModal = document.getElementById('peso-gramos-modal');
  const pesoModalTitle = document.getElementById('peso-modal-title');
  const pesoModalSubtitle = document.getElementById('peso-modal-subtitle');
  const pesoPrimaryLabel = document.getElementById('peso-primary-label');
  const pesoGramsDisplay = document.getElementById('peso-grams-display');
  const pesoCalcDisplay = document.getElementById('peso-calc-display');
  const btnConfirmPesoModal = document.getElementById('btn-confirm-peso-modal');
  const btnPesoModeGrams = document.getElementById('btn-peso-mode-grams');
  const btnPesoModeMonto = document.getElementById('btn-peso-mode-monto');
  const pesoQuickGramsGrid = document.getElementById('peso-quick-grams-grid');
  const pesoQuickMontoGrid = document.getElementById('peso-quick-monto-grid');
  const btnPesoDot = document.getElementById('btn-peso-dot');

  let pesoTargetProd = null;
  let pesoEditCartIndex = null;
  let pesoDigits = '';
  let pesoInputMode = 'grams';

  function isWeightProduct(prod) {
    if (!prod || prod.esPrecioAbierto) return false;
    const up = String(prod.nombre || '').trim().toUpperCase();
    const catName = String(categoriaNameMap.get(prod.categoriaId) || prod.categoriaNombre || '').toUpperCase();
    if (catName.includes('CAJAS') || catName.includes('TISANA')) return false;
    if (up === 'PLANCHUELA') return true;
    return /\bKG\b/.test(up);
  }

  function getActivePriceKg() {
    return Number(pesoTargetProd?.precio ?? (pesoEditCartIndex !== null ? cart.items[pesoEditCartIndex]?.precioUnitario : 0));
  }

  function computePesoValues() {
    const priceKg = getActivePriceKg();
    if (pesoInputMode === 'monto') {
      const monto = Math.max(0, Number.parseFloat(pesoDigits || '0') || 0);
      const grams = priceKg > 0 ? Math.round((monto / priceKg) * 1000) : 0;
      const kg = Math.round((grams / 1000) * 1000) / 1000;
      return { grams, kg, amount: Number(monto.toFixed(2)), priceKg };
    }
    const grams = Math.max(0, parseInt(pesoDigits || '0', 10));
    const kg = Math.round((grams / 1000) * 1000) / 1000;
    const amount = Number((kg * priceKg).toFixed(2));
    return { grams, kg, amount, priceKg };
  }

  function setPesoInputMode(mode) {
    pesoInputMode = mode === 'monto' ? 'monto' : 'grams';
    pesoDigits = '';
    const isMonto = pesoInputMode === 'monto';
    btnPesoModeGrams?.classList.toggle('btn-primary', !isMonto);
    btnPesoModeGrams?.classList.toggle('btn-secondary', isMonto);
    btnPesoModeGrams?.classList.toggle('active', !isMonto);
    btnPesoModeMonto?.classList.toggle('btn-primary', isMonto);
    btnPesoModeMonto?.classList.toggle('btn-secondary', !isMonto);
    btnPesoModeMonto?.classList.toggle('active', isMonto);
    pesoQuickGramsGrid?.classList.toggle('hidden', isMonto);
    pesoQuickMontoGrid?.classList.toggle('hidden', !isMonto);
    btnPesoDot?.classList.toggle('hidden', !isMonto);
    if (pesoPrimaryLabel) pesoPrimaryLabel.textContent = isMonto ? 'Importe ($):' : 'Gramos:';
    const priceKg = getActivePriceKg();
    if (pesoModalSubtitle) {
      pesoModalSubtitle.textContent = isMonto
        ? `Precio por kg: ${formatMxn(priceKg)} · Captura el importe en pesos ($)`
        : `Precio por kg: ${formatMxn(priceKg)} · Captura gramos exactos`;
    }
    updatePesoDisplay();
  }

  function updatePesoDisplay() {
    const { grams, kg, amount } = computePesoValues();
    if (pesoGramsDisplay) {
      pesoGramsDisplay.textContent = pesoInputMode === 'monto'
        ? `$${pesoDigits || '0'} → ${grams} g`
        : `${grams} g`;
    }
    if (pesoCalcDisplay) {
      pesoCalcDisplay.textContent = `${kg.toFixed(3)} kg · ${formatMxn(amount)}`;
    }
    if (btnConfirmPesoModal) btnConfirmPesoModal.disabled = grams <= 0;
  }

  function openPesoGramosModal(prod, editIdx = null) {
    const targetName = prod?.nombre || (editIdx !== null ? cart.items[editIdx]?.productoNombre : '');
    if (isCafeKgProduct(targetName)) {
      cafeMixModal.open(prod, editIdx);
      return;
    }
    if (!pesoModal) return;
    pesoTargetProd = prod;
    pesoEditCartIndex = editIdx;
    const existingGrams = editIdx !== null ? cart.items[editIdx]?.gramos : null;
    setPesoInputMode('grams');
    pesoDigits = existingGrams ? String(existingGrams) : '';
    const titleName = prod?.nombre || cart.items[editIdx]?.productoNombre || 'Producto por Kilo';
    if (pesoModalTitle) pesoModalTitle.textContent = `⚖️ ${titleName}`;
    if (btnConfirmPesoModal) btnConfirmPesoModal.textContent = editIdx !== null ? 'Actualizar gramos' : 'Agregar a cuenta';
    updatePesoDisplay();
    if (!pesoModal.open) pesoModal.showModal();
  }

  btnPesoModeGrams?.addEventListener('click', () => setPesoInputMode('grams'));
  btnPesoModeMonto?.addEventListener('click', () => setPesoInputMode('monto'));

  pesoModal?.querySelectorAll('.peso-quick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pesoDigits = String(btn.dataset.grams || '0');
      updatePesoDisplay();
    });
  });

  pesoModal?.querySelectorAll('.peso-quick-monto-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pesoDigits = String(btn.dataset.monto || '0');
      updatePesoDisplay();
    });
  });

  pesoModal?.querySelectorAll('.peso-pad-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.key;
      if (k === 'clear') pesoDigits = '';
      else if (k === 'back') pesoDigits = pesoDigits.slice(0, -1);
      else if (k === '.' && pesoInputMode === 'monto') {
        if (!pesoDigits.includes('.')) {
          pesoDigits = (pesoDigits || '0') + '.';
        }
      } else if (/^\d$/.test(k || '')) {
        const maxLen = pesoInputMode === 'monto' ? 7 : 5;
        if (pesoDigits.length < maxLen) {
          if (pesoInputMode === 'monto' && pesoDigits.includes('.') && pesoDigits.split('.')[1].length >= 2) {
            return;
          }
          pesoDigits = (pesoDigits === '0' ? '' : pesoDigits) + k;
        }
      }
      updatePesoDisplay();
    });
  });

  document.getElementById('btn-close-peso-modal')?.addEventListener('click', () => pesoModal?.close());
  document.getElementById('btn-cancel-peso-modal')?.addEventListener('click', () => pesoModal?.close());
  pesoModal?.addEventListener('click', (e) => { if (e.target === pesoModal) pesoModal.close(); });
  btnConfirmPesoModal?.addEventListener('click', () => {
    const { grams, kg, amount } = computePesoValues();
    if (grams <= 0) return;
    const isModoImporte = pesoInputMode === 'monto';
    const exactAmt = isModoImporte ? Number(amount.toFixed(2)) : null;
    if (pesoEditCartIndex !== null) {
      cart.updateWeightGrams(pesoEditCartIndex, grams, {
        modoImporte: isModoImporte,
        importeExacto: exactAmt
      });
    } else if (pesoTargetProd) {
      cart.addCatalogProduct(pesoTargetProd, {
        cantidad: kg,
        isWeightItem: true,
        gramos: grams,
        modoImporte: isModoImporte,
        importeExacto: exactAmt,
        descripcionLibre: `${pesoTargetProd.nombre} (${grams} g)`
      });
    }
    renderCart();
    pesoModal?.close();
  });

  // === COMENTARIOS ABIERTOS EN COMIDAS Y BEBIDAS ===
  const itemNoteModal = document.getElementById('item-note-modal');
  const itemNoteSubtitle = document.getElementById('item-note-modal-subtitle');
  const itemNoteTextarea = document.getElementById('item-note-textarea');
  let noteEditCartIndex = null;

  function isFoodOrDrinkCartItem(item) {
    if (!item) return false;
    const cat = String(item.categoriaNombre || '').toUpperCase();
    if (cat.includes('CAJAS') || cat.includes('DESECHABLE') || cat.includes('VELA') || cat.includes('TAZA') || cat.includes('VACIOS')) {
      return false;
    }
    const name = String(item.productoNombre || item.descripcionLibre || '').toUpperCase();
    if (/^(BOLSA|CAJA|PLATO|VELA|TAZA|BAGUETTERO)\b/.test(name)) return false;
    return true;
  }

  function openItemNoteModal(idx) {
    const item = cart.items[idx];
    if (!item || !itemNoteModal) return;
    noteEditCartIndex = idx;
    if (itemNoteSubtitle) itemNoteSubtitle.textContent = item.productoNombre || item.descripcionLibre || 'Partida';
    if (itemNoteTextarea) itemNoteTextarea.value = item.notaCocina || '';
    if (!itemNoteModal.open) itemNoteModal.showModal();
    setTimeout(() => itemNoteTextarea?.focus(), 40);
  }

  document.getElementById('btn-close-item-note-modal')?.addEventListener('click', () => itemNoteModal?.close());
  document.getElementById('btn-clear-item-note')?.addEventListener('click', () => {
    if (noteEditCartIndex !== null) {
      cart.updateItemNote(noteEditCartIndex, '');
      renderCart();
    }
    itemNoteModal?.close();
  });
  document.getElementById('btn-save-item-note')?.addEventListener('click', () => {
    if (noteEditCartIndex !== null) {
      cart.updateItemNote(noteEditCartIndex, itemNoteTextarea?.value || '');
      renderCart();
    }
    itemNoteModal?.close();
  });
  itemNoteModal?.addEventListener('click', (e) => { if (e.target === itemNoteModal) itemNoteModal.close(); });

  return {
    isRefrescoModifierProduct,
    openRefrescoModifierModal,
    isBaguetteModifierProduct,
    openBaguetteModifierModal,
    isWeightProduct,
    openPesoGramosModal,
    isFoodOrDrinkCartItem,
    openItemNoteModal
  };
}
