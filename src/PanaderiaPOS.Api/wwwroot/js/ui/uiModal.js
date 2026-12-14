function buildModalBase(title, subtitle) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pos-modal';

  const header = document.createElement('div');
  header.className = 'pos-modal-header';

  const h3 = document.createElement('h3');
  h3.className = 'pos-modal-title';
  h3.textContent = title;
  header.appendChild(h3);
  dialog.appendChild(header);

  if (subtitle) {
    const p = document.createElement('p');
    p.className = 'pos-modal-subtitle';
    p.textContent = subtitle;
    dialog.appendChild(p);
  }

  return dialog;
}

export const uiModal = {
  confirm({
    title = 'Confirmar acción',
    message = '',
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    danger = false
  } = {}) {
    return new Promise((resolve) => {
      const dialog = buildModalBase(title, message);
      const actions = document.createElement('div');
      actions.className = 'pos-modal-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pos-modal-btn pos-modal-btn-cancel';
      cancelBtn.textContent = cancelText;

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = `pos-modal-btn ${danger ? 'pos-modal-btn-danger' : 'pos-modal-btn-primary'}`;
      confirmBtn.textContent = confirmText;

      let settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(val);
      }

      cancelBtn.addEventListener('click', () => finish(false));
      confirmBtn.addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        finish(false);
      });

      actions.append(cancelBtn, confirmBtn);
      dialog.appendChild(actions);
      document.body.appendChild(dialog);
      dialog.showModal();
      confirmBtn.focus();
    });
  },

  form({
    title = 'Editar',
    subtitle = '',
    fields = [],
    submitText = 'Guardar',
    cancelText = 'Cancelar',
    validate = null
  } = {}) {
    return new Promise((resolve) => {
      const dialog = buildModalBase(title, subtitle);
      const form = document.createElement('form');
      form.className = 'pos-modal-form';
      form.noValidate = true;

      const errorBox = document.createElement('div');
      errorBox.className = 'pos-modal-error hidden';
      errorBox.setAttribute('role', 'alert');

      const inputs = {};

      for (const f of fields) {
        const fieldWrap = document.createElement('div');
        fieldWrap.className = 'pos-modal-field';

        const label = document.createElement('label');
        const inputId = `pos-modal-field-${f.name}`;
        label.htmlFor = inputId;
        label.textContent = f.label || f.name;

        let control;
        if (f.type === 'select') {
          control = document.createElement('select');
          for (const opt of f.options || []) {
            const optionEl = document.createElement('option');
            optionEl.value = typeof opt === 'string' ? opt : opt.value;
            optionEl.textContent = typeof opt === 'string' ? opt : opt.label;
            if (optionEl.value === String(f.value ?? '')) optionEl.selected = true;
            control.appendChild(optionEl);
          }
        } else {
          control = document.createElement('input');
          control.type = f.type || 'text';
          control.value = f.value ?? '';
          if (f.placeholder) control.placeholder = f.placeholder;
          if (f.inputMode) control.inputMode = f.inputMode;
          if (f.minLength) control.minLength = f.minLength;
          if (f.maxLength) control.maxLength = f.maxLength;
          if (f.step) control.step = String(f.step);
          if (f.min !== undefined) control.min = String(f.min);
          if (f.readOnly) control.readOnly = true;
        }

        control.id = inputId;
        control.name = f.name;
        if (f.required) control.required = true;
        inputs[f.name] = control;

        fieldWrap.append(label, control);
        form.appendChild(fieldWrap);
      }

      form.appendChild(errorBox);

      const actions = document.createElement('div');
      actions.className = 'pos-modal-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pos-modal-btn pos-modal-btn-cancel';
      cancelBtn.textContent = cancelText;

      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'pos-modal-btn pos-modal-btn-primary';
      submitBtn.textContent = submitText;

      actions.append(cancelBtn, submitBtn);
      form.appendChild(actions);
      dialog.appendChild(form);

      let settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(val);
      }

      cancelBtn.addEventListener('click', () => finish(null));
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        finish(null);
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        errorBox.classList.add('hidden');
        errorBox.textContent = '';

        const values = {};
        for (const f of fields) {
          const val = inputs[f.name].value;
          if (f.required && !String(val).trim()) {
            errorBox.textContent = `El campo '${f.label || f.name}' es obligatorio.`;
            errorBox.classList.remove('hidden');
            inputs[f.name].focus();
            return;
          }
          values[f.name] = typeof val === 'string' ? val.trim() : val;
        }

        if (typeof validate === 'function') {
          const err = validate(values);
          if (err) {
            errorBox.textContent = err;
            errorBox.classList.remove('hidden');
            return;
          }
        }

        finish(values);
      });

      document.body.appendChild(dialog);
      dialog.showModal();
      const firstInput = Object.values(inputs)[0];
      firstInput?.focus();
    });
  }
};
