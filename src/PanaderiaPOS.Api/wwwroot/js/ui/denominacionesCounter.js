const DENOMINACIONES = [
  { key: 'b500', label: '$500', value: 500, kind: 'Billete' },
  { key: 'b200', label: '$200', value: 200, kind: 'Billete' },
  { key: 'b100', label: '$100', value: 100, kind: 'Billete' },
  { key: 'b50', label: '$50', value: 50, kind: 'Billete' },
  { key: 'b20', label: '$20', value: 20, kind: 'Billete' },
  { key: 'm10', label: '$10', value: 10, kind: 'Moneda' },
  { key: 'm5', label: '$5', value: 5, kind: 'Moneda' },
  { key: 'm2', label: '$2', value: 2, kind: 'Moneda' },
  { key: 'm1', label: '$1', value: 1, kind: 'Moneda' },
  { key: 'm05', label: '$0.50', value: 0.5, kind: 'Moneda' }
];

export function createDenominacionesCounter(container, options = {}) {
  const { label = 'Total Contado ($)', initialTotal = 0, onChange } = options;
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'denom-counter stack-sm';

  const grid = document.createElement('div');
  grid.className = 'denom-grid';

  const counts = {};
  const inputs = {};

  function computeDenomTotal() {
    let sum = 0;
    for (const d of DENOMINACIONES) {
      sum += (Number(counts[d.key] || 0) * d.value);
    }
    return Math.round(sum * 100) / 100;
  }

  for (const d of DENOMINACIONES) {
    counts[d.key] = 0;
    const row = document.createElement('div');
    row.className = 'denom-row';

    const badge = document.createElement('span');
    badge.className = 'denom-badge';
    badge.textContent = d.label;

    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'btn btn-secondary btn-sm denom-step-btn';
    minusBtn.textContent = '−';

    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '0';
    qtyInput.step = '1';
    qtyInput.inputMode = 'numeric';
    qtyInput.className = 'input-compact denom-qty-input';
    qtyInput.value = '0';
    qtyInput.setAttribute('aria-label', `Cantidad de ${d.label}`);
    inputs[d.key] = qtyInput;

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'btn btn-secondary btn-sm denom-step-btn';
    plusBtn.textContent = '+';

    const syncFromDenom = () => {
      const total = computeDenomTotal();
      directInput.value = total.toFixed(2);
      onChange?.(total);
    };

    minusBtn.addEventListener('click', () => {
      const next = Math.max(0, Number(counts[d.key] || 0) - 1);
      counts[d.key] = next;
      qtyInput.value = String(next);
      syncFromDenom();
    });

    plusBtn.addEventListener('click', () => {
      const next = Number(counts[d.key] || 0) + 1;
      counts[d.key] = next;
      qtyInput.value = String(next);
      syncFromDenom();
    });

    qtyInput.addEventListener('input', () => {
      const parsed = Math.max(0, Math.floor(Number(qtyInput.value || 0)));
      counts[d.key] = Number.isFinite(parsed) ? parsed : 0;
      syncFromDenom();
    });

    row.append(badge, minusBtn, qtyInput, plusBtn);
    grid.appendChild(row);
  }

  const totalRow = document.createElement('div');
  totalRow.className = 'denom-total-row';
  const totalLabel = document.createElement('label');
  totalLabel.textContent = label;
  const directInput = document.createElement('input');
  directInput.type = 'number';
  directInput.min = '0';
  directInput.step = '0.01';
  directInput.inputMode = 'decimal';
  directInput.className = 'input-compact denom-total-input';
  directInput.value = Number(initialTotal || 0).toFixed(2);

  directInput.addEventListener('input', () => {
    const val = Math.max(0, Number(directInput.value || 0));
    onChange?.(Number.isFinite(val) ? val : 0);
  });

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn-secondary btn-sm';
  clearBtn.textContent = 'Limpiar';
  clearBtn.addEventListener('click', () => {
    reset(0);
  });

  totalRow.append(totalLabel, directInput, clearBtn);
  wrap.append(grid, totalRow);
  container.appendChild(wrap);

  function getTotal() {
    const v = Number(directInput.value || 0);
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0;
  }

  function getBreakdownJson() {
    return JSON.stringify({
      denominaciones: counts,
      total: getTotal()
    });
  }

  function setTotal(val) {
    const num = Math.max(0, Number(val || 0));
    directInput.value = (Number.isFinite(num) ? num : 0).toFixed(2);
    onChange?.(getTotal());
  }

  function reset(val = 0) {
    for (const d of DENOMINACIONES) {
      counts[d.key] = 0;
      if (inputs[d.key]) inputs[d.key].value = '0';
    }
    setTotal(val);
  }

  return {
    getTotal,
    getBreakdownJson,
    setTotal,
    reset
  };
}
