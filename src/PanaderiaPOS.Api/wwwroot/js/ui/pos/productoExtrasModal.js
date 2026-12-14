import { syncDatalists, recordSuggestion } from '../../services/textPredictorService.js?v=112';

export function createProductoExtrasModal({ cart, renderCart, formatMxn, viewSignal }) {
  let modalPromise = null;

  async function ensureModalDom() {
    let modal = document.getElementById('producto-extras-modal');
    if (modal) return modal;

    if (!modalPromise) {
      modalPromise = fetch('/views/partials/producto-extras-modal.html?v=112')
        .then((res) => {
          if (!res.ok) throw new Error('No se pudo cargar el modal de extras.');
          return res.text();
        })
        .then((html) => {
          const wrap = document.createElement('div');
          wrap.innerHTML = html.trim();
          const el = wrap.firstElementChild;
          if (el) document.body.appendChild(el);
          return document.getElementById('producto-extras-modal');
        });
    }
    modal = await modalPromise;
    return modal;
  }

  async function open(prod, onConfirmDirect = null) {
    const modal = await ensureModalDom();
    if (!modal) return;

    const activeExtras = (Array.isArray(prod.extras) ? prod.extras : []).filter((e) => e.activo !== false);
    if (activeExtras.length === 0) {
      if (typeof onConfirmDirect === 'function') onConfirmDirect();
      return;
    }

    const titleEl = document.getElementById('pos-extras-modal-title');
    const subtitleEl = document.getElementById('pos-extras-modal-subtitle');
    const gridEl = document.getElementById('pos-extras-grid');
    const notaInput = document.getElementById('pos-extras-nota');
    const basePriceEl = document.getElementById('pos-extras-base-price');
    const addedPriceEl = document.getElementById('pos-extras-added-price');
    const totalPriceEl = document.getElementById('pos-extras-total-price');
    const closeBtn = document.getElementById('btn-close-producto-extras');
    const cancelBtn = document.getElementById('btn-cancel-producto-extras');
    const confirmBtn = document.getElementById('btn-confirm-producto-extras');

    const basePrice = Number(prod.precio || 0);
    const selectedQty = new Map();

    if (titleEl) titleEl.textContent = prod.nombre;
    if (subtitleEl) subtitleEl.textContent = 'Selecciona extras opcionales (puedes confirmar sin extras)';
    if (notaInput) notaInput.value = '';
    if (basePriceEl) basePriceEl.textContent = formatMxn(basePrice);

    try {
      syncDatalists();
    } catch {
      // predictive inputs optional
    }

    function updateSummary() {
      let extrasSum = 0;
      for (const extra of activeExtras) {
        const qty = selectedQty.get(extra.id) || 0;
        if (qty > 0) extrasSum += Number(extra.precio || 0) * qty;
      }
      if (addedPriceEl) addedPriceEl.textContent = formatMxn(extrasSum);
      if (totalPriceEl) totalPriceEl.textContent = formatMxn(basePrice + extrasSum);
    }

    function renderGrid() {
      if (!gridEl) return;
      gridEl.innerHTML = '';

      for (const extra of activeExtras) {
        const qty = selectedQty.get(extra.id) || 0;
        const isSelected = qty > 0;
        const precio = Number(extra.precio || 0);
        const isGratis = extra.esGratis || precio <= 0;

        const card = document.createElement('div');
        card.className = `pos-extra-card${isSelected ? ' selected' : ''}`;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.dataset.extraId = String(extra.id);

        const nameDiv = document.createElement('div');
        nameDiv.className = 'pos-extra-card-name';
        nameDiv.textContent = extra.nombre;

        const footer = document.createElement('div');
        footer.className = 'pos-extra-card-footer';

        const badge = document.createElement('span');
        if (isGratis) {
          badge.className = 'extra-badge-gratis';
          badge.textContent = 'GRATIS';
        } else {
          badge.className = 'extra-badge-costo';
          badge.textContent = `+${formatMxn(precio)}`;
        }
        footer.appendChild(badge);

        if (extra.permiteCantidad) {
          const qtyWrap = document.createElement('div');
          qtyWrap.className = 'pos-extra-qty-controls';

          const minusBtn = document.createElement('button');
          minusBtn.type = 'button';
          minusBtn.className = 'pos-extra-qty-btn';
          minusBtn.textContent = '−';
          minusBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const cur = selectedQty.get(extra.id) || 0;
            if (cur > 0) {
              selectedQty.set(extra.id, cur - 1);
              renderGrid();
              updateSummary();
            }
          });

          const qtyVal = document.createElement('span');
          qtyVal.className = 'pos-extra-qty-val';
          qtyVal.textContent = String(qty);

          const plusBtn = document.createElement('button');
          plusBtn.type = 'button';
          plusBtn.className = 'pos-extra-qty-btn';
          plusBtn.textContent = '+';
          plusBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const cur = selectedQty.get(extra.id) || 0;
            if (cur < 10) {
              selectedQty.set(extra.id, cur + 1);
              renderGrid();
              updateSummary();
            }
          });

          qtyWrap.append(minusBtn, qtyVal, plusBtn);
          footer.appendChild(qtyWrap);
        }

        card.addEventListener('click', () => {
          const cur = selectedQty.get(extra.id) || 0;
          if (extra.permiteCantidad) {
            selectedQty.set(extra.id, cur === 0 ? 1 : 0);
          } else {
            selectedQty.set(extra.id, cur > 0 ? 0 : 1);
          }
          renderGrid();
          updateSummary();
        });

        card.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            card.click();
          }
        });

        card.append(nameDiv, footer);
        gridEl.appendChild(card);
      }
    }

    renderGrid();
    updateSummary();
    modal.classList.remove('hidden');

    const localCtrl = new AbortController();
    const signal = viewSignal
      ? AbortSignal.any([viewSignal, localCtrl.signal])
      : localCtrl.signal;

    function close() {
      modal.classList.add('hidden');
      localCtrl.abort();
    }

    closeBtn?.addEventListener('click', close, { signal });
    cancelBtn?.addEventListener('click', close, { signal });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    }, { signal });

    confirmBtn?.addEventListener('click', () => {
      let extrasSum = 0;
      const extraLabels = [];
      for (const extra of activeExtras) {
        const qty = selectedQty.get(extra.id) || 0;
        if (qty <= 0) continue;
        const precio = Number(extra.precio || 0);
        extrasSum += precio * qty;
        const qtyPrefix = qty > 1 ? ` x${qty}` : '';
        const priceSuffix = (extra.esGratis || precio <= 0)
          ? '(Gratis)'
          : `(+${formatMxn(precio * qty)})`;
        extraLabels.push(`${extra.nombre}${qtyPrefix} ${priceSuffix}`);
      }

      const nota = (notaInput?.value || '').trim();
      if (nota) recordSuggestion('notasCocina', nota);
      const parts = [prod.nombre];
      if (extraLabels.length > 0) parts.push(`Extras: ${extraLabels.join(', ')}`);
      if (nota) parts.push(`Nota: ${nota}`);

      const descripcionLibre = parts.join(' | ');
      const unitPrice = Number((basePrice + extrasSum).toFixed(2));

      cart.addCatalogProduct(prod, {
        descripcionLibre,
        precioUnitario: unitPrice,
        notaCocina: nota || null
      });

      renderCart();
      close();
    }, { signal });
  }

  return { open };
}
