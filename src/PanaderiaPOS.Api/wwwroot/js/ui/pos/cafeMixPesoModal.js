export function isCafeKgProduct(prodOrName) {
  const raw = typeof prodOrName === 'string' ? prodOrName : (prodOrName?.nombre || prodOrName?.productoNombre || '');
  const norm = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  return /\bKG\s+CAFE\b/.test(norm);
}

export function createCafeMixPesoModal({ cart, formatMxn, renderCart }) {
  let dialogEl = null;
  let targetProd = null;
  let editCartIndex = null;

  async function ensureModal() {
    const existing = document.getElementById('cafe-mix-peso-modal');
    if (existing) {
      dialogEl = existing;
      return dialogEl;
    }

    const resp = await fetch('/views/partials/cafe-mix-peso-modal.html?v=123');
    if (!resp.ok) throw new Error('No se pudo cargar el modal de KG CAFÉ.');
    const html = await resp.text();
    const wrap = document.createElement('div');
    wrap.innerHTML = html.trim();
    const dlg = wrap.firstElementChild;
    document.body.appendChild(dlg);
    dialogEl = dlg;

    dlg.querySelector('#btn-close-cafe-mix')?.addEventListener('click', () => dlg.close());
    dlg.querySelector('#btn-cancel-cafe-mix')?.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });

    const inputs = [
      dlg.querySelector('#cafe-mix-caracolillo'),
      dlg.querySelector('#cafe-mix-planchuela'),
      dlg.querySelector('#cafe-mix-gourmet')
    ];
    for (const inp of inputs) {
      inp?.addEventListener('input', updateSummary);
    }

    dlg.querySelectorAll('.cafe-mix-chips').forEach((group) => {
      const variety = group.dataset.variety;
      const input = dlg.querySelector(`#cafe-mix-${variety}`);
      group.querySelectorAll('.cafe-mix-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!input) return;
          const cur = Math.max(0, parseInt(input.value || '0', 10) || 0);
          const add = parseInt(btn.dataset.add || '0', 10) || 0;
          input.value = String(cur + add);
          updateSummary();
        });
      });
    });

    dlg.querySelector('#btn-confirm-cafe-mix')?.addEventListener('click', () => {
      const { grams, kg, amount, breakdownParts } = readValues();
      if (grams <= 0) return;

      const baseName = targetProd?.nombre || cart.items[editCartIndex]?.productoNombre || 'KG CAFE';
      const desc = `${baseName} (${grams} g)${breakdownParts.length ? ` | ${breakdownParts.join(' | ')}` : ''}`;

      if (editCartIndex !== null) {
        const item = cart.items[editCartIndex];
        if (item) {
          item.descripcionLibre = desc;
          cart.updateWeightGrams(editCartIndex, grams, {
            modoImporte: false,
            importeExacto: null
          });
        }
      } else if (targetProd) {
        cart.addCatalogProduct(targetProd, {
          cantidad: kg,
          isWeightItem: true,
          gramos: grams,
          modoImporte: false,
          importeExacto: null,
          descripcionLibre: desc
        });
      }

      renderCart();
      dlg.close();
    });

    return dlg;
  }

  function getPriceKg() {
    return Number(targetProd?.precio ?? (editCartIndex !== null ? cart.items[editCartIndex]?.precioUnitario : 0));
  }

  function readValues() {
    const car = Math.max(0, parseInt(dialogEl?.querySelector('#cafe-mix-caracolillo')?.value || '0', 10) || 0);
    const pla = Math.max(0, parseInt(dialogEl?.querySelector('#cafe-mix-planchuela')?.value || '0', 10) || 0);
    const gou = Math.max(0, parseInt(dialogEl?.querySelector('#cafe-mix-gourmet')?.value || '0', 10) || 0);
    const grams = car + pla + gou;
    const kg = Math.round((grams / 1000) * 1000) / 1000;
    const priceKg = getPriceKg();
    const amount = Number((kg * priceKg).toFixed(2));
    const breakdownParts = [];
    if (car > 0) breakdownParts.push(`Caracolillo: ${car}g`);
    if (pla > 0) breakdownParts.push(`Planchuela: ${pla}g`);
    if (gou > 0) breakdownParts.push(`Gourmet: ${gou}g`);
    return { car, pla, gou, grams, kg, amount, priceKg, breakdownParts };
  }

  function updateSummary() {
    const { grams, kg, amount } = readValues();
    const summaryEl = dialogEl?.querySelector('#cafe-mix-summary');
    const confirmBtn = dialogEl?.querySelector('#btn-confirm-cafe-mix');
    if (summaryEl) {
      summaryEl.textContent = `Total: ${grams} g (${kg.toFixed(3)} kg) · ${formatMxn(amount)}`;
    }
    if (confirmBtn) {
      confirmBtn.disabled = grams <= 0;
    }
  }

  function prefillFromDescription(desc) {
    const text = String(desc || '');
    const mCar = text.match(/Caracolillo:\s*(\d+)\s*g/i);
    const mPla = text.match(/Planchuela:\s*(\d+)\s*g/i);
    const mGou = text.match(/Gourmet:\s*(\d+)\s*g/i);
    const setVal = (id, val) => {
      const el = dialogEl?.querySelector(id);
      if (el) el.value = val ? String(val) : '';
    };
    setVal('#cafe-mix-caracolillo', mCar?.[1] || '');
    setVal('#cafe-mix-planchuela', mPla?.[1] || '');
    setVal('#cafe-mix-gourmet', mGou?.[1] || '');
  }

  async function open(prod, editIdx = null) {
    const dlg = await ensureModal();
    targetProd = prod;
    editCartIndex = editIdx;

    const titleEl = dlg.querySelector('#cafe-mix-title');
    const subEl = dlg.querySelector('#cafe-mix-subtitle');
    const btnConfirm = dlg.querySelector('#btn-confirm-cafe-mix');
    const titleName = prod?.nombre || cart.items[editIdx]?.productoNombre || 'KG CAFÉ';
    if (titleEl) titleEl.textContent = `☕ ${titleName} — Por Variedad`;
    if (subEl) subEl.textContent = `Precio por kg: ${formatMxn(getPriceKg())} · Captura gramos por variedad`;
    if (btnConfirm) btnConfirm.textContent = editIdx !== null ? 'Actualizar gramos' : 'Agregar a cuenta';

    if (editIdx !== null && cart.items[editIdx]) {
      prefillFromDescription(cart.items[editIdx].descripcionLibre);
    } else {
      prefillFromDescription('');
    }
    updateSummary();
    if (!dlg.open) dlg.showModal();
  }

  return { open };
}
