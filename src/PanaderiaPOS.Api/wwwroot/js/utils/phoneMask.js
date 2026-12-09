/**
 * Attaches a strict 10-digit numeric mask and live counter indicator to a phone input.
 * @param {HTMLInputElement|null} inputEl
 * @param {HTMLElement|null} hintEl
 * @param {(digits: string) => void} [onDigitsChange]
 * @returns {() => string} Helper that refreshes the hint and returns the sanitized 10-digit string.
 */
export function attachTenDigitPhoneMask(inputEl, hintEl, onDigitsChange) {
  if (!inputEl) return () => '';

  inputEl.setAttribute('inputmode', 'numeric');
  inputEl.setAttribute('maxlength', '10');
  inputEl.setAttribute('autocomplete', 'tel');

  const sync = () => {
    const digits = String(inputEl.value || '').replace(/\D/g, '').slice(0, 10);
    if (inputEl.value !== digits) {
      inputEl.value = digits;
    }
    if (hintEl) {
      const len = digits.length;
      if (len === 10) {
        hintEl.textContent = '✓ Teléfono completo (10/10)';
        hintEl.className = 'phone-digit-hint is-complete';
      } else {
        const missing = 10 - len;
        hintEl.textContent = `Faltan ${missing} dígitos (${len}/10)`;
        hintEl.className = 'phone-digit-hint is-incomplete';
      }
    }
    if (typeof onDigitsChange === 'function') {
      onDigitsChange(digits);
    }
    return digits;
  };

  inputEl.addEventListener('input', sync);
  inputEl.addEventListener('paste', () => {
    setTimeout(sync, 0);
  });

  sync();
  return sync;
}
