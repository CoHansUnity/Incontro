function formatDisplayAmount(raw) {
  const num = Number(raw || 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function createOpenPriceNumpadController(modalEl, onConfirm) {
  const displayEl = modalEl.querySelector('#numpad-amount-display');
  const descInput = modalEl.querySelector('#op-descripcion');
  const closeBtn = modalEl.querySelector('#btn-close-open-price');
  const clearBtn = modalEl.querySelector('#btn-numpad-clear');
  const backspaceBtn = modalEl.querySelector('#btn-numpad-backspace');
  const submitBtn = modalEl.querySelector('#btn-numpad-submit');

  let rawAmount = '';

  function render() {
    if (!displayEl) return;
    if (!rawAmount) {
      displayEl.textContent = '0.00';
      return;
    }

    if (rawAmount.endsWith('.')) {
      const intPart = Number(rawAmount.slice(0, -1) || 0).toLocaleString('es-MX');
      displayEl.textContent = `${intPart}.`;
      return;
    }

    const [, decPart] = rawAmount.split('.');
    if (decPart !== undefined) {
      const intPart = Number(rawAmount.split('.')[0] || 0).toLocaleString('es-MX');
      displayEl.textContent = `${intPart}.${decPart}`;
      return;
    }

    displayEl.textContent = formatDisplayAmount(rawAmount);
  }

  function clear() {
    rawAmount = '';
    render();
  }

  function appendKey(key) {
    if (key === '.') {
      if (rawAmount.includes('.')) return;
      rawAmount = rawAmount ? `${rawAmount}.` : '0.';
      render();
      return;
    }

    if (!/^[0-9]$/.test(key)) return;

    const [, decPart] = rawAmount.split('.');
    if (decPart !== undefined && decPart.length >= 2) return;
    if (rawAmount.replace('.', '').length >= 8) return;

    if (rawAmount === '0') {
      rawAmount = key;
    } else {
      rawAmount += key;
    }
    render();
  }

  function backspace() {
    if (!rawAmount) return;
    rawAmount = rawAmount.slice(0, -1);
    render();
  }

  function quickAdd(delta) {
    const current = Number(rawAmount || 0);
    const next = Number((current + delta).toFixed(2));
    rawAmount = Number.isInteger(next) ? String(next) : next.toFixed(2);
    render();
  }

  function submit() {
    const monto = Number(rawAmount || 0);
    if (!Number.isFinite(monto) || monto <= 0) return;
    onConfirm(descInput?.value.trim() || '', Number(monto.toFixed(2)));
    close();
  }

  function handleKeyDown(event) {
    if (modalEl.classList.contains('hidden')) return;
    if (document.activeElement === descInput) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      return;
    }

    if (/^[0-9]$/.test(event.key) || event.key === '.') {
      event.preventDefault();
      appendKey(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  }

  function open(defaultConcept = '') {
    clear();
    if (descInput) descInput.value = defaultConcept;
    modalEl.classList.remove('hidden');
    document.addEventListener('keydown', handleKeyDown);
  }

  function close() {
    modalEl.classList.add('hidden');
    clear();
    document.removeEventListener('keydown', handleKeyDown);
  }

  for (const btn of modalEl.querySelectorAll('[data-numpad-key]')) {
    btn.addEventListener('click', () => appendKey(btn.dataset.numpadKey));
  }

  for (const btn of modalEl.querySelectorAll('[data-quick-add]')) {
    btn.addEventListener('click', () => quickAdd(Number(btn.dataset.quickAdd)));
  }

  for (const chip of modalEl.querySelectorAll('[data-concept]')) {
    chip.addEventListener('click', () => {
      if (descInput) descInput.value = chip.dataset.concept;
    });
  }

  clearBtn?.addEventListener('click', clear);
  backspaceBtn?.addEventListener('click', backspace);
  closeBtn?.addEventListener('click', close);
  submitBtn?.addEventListener('click', submit);

  render();

  return { open, close };
}
