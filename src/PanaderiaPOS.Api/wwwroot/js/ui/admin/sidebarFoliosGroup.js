const FOLIOS_GROUP_STORAGE_KEY = 'incontro_admin_folios_open';
const FOLIOS_CHILD_TARGETS = new Set([
  'facturas',
  'pedidosFolios',
  'cancelaciones',
  'noCapturados'
]);

export function initSidebarFoliosGroup() {
  const toggleBtn = document.getElementById('btn-admin-folios-group');
  const submenuEl = document.getElementById('admin-folios-submenu');

  if (!toggleBtn || !submenuEl) {
    return {
      setOpen: () => {},
      isOpen: () => false,
      syncActiveState: () => {}
    };
  }

  let openState = true;
  try {
    const saved = localStorage.getItem(FOLIOS_GROUP_STORAGE_KEY);
    if (saved === '0') openState = false;
    else if (saved === '1') openState = true;
  } catch {
    openState = true;
  }

  function applyState(open, persist = false) {
    openState = Boolean(open);
    toggleBtn.setAttribute('aria-expanded', openState ? 'true' : 'false');
    submenuEl.classList.toggle('is-collapsed', !openState);
    submenuEl.setAttribute('aria-hidden', openState ? 'false' : 'true');
    if (persist) {
      try {
        localStorage.setItem(FOLIOS_GROUP_STORAGE_KEY, openState ? '1' : '0');
      } catch {
        // Ignorar errores de almacenamiento
      }
    }
  }

  toggleBtn.addEventListener('click', () => {
    applyState(!openState, true);
  });

  function syncActiveState(activeTarget) {
    const hasActiveChild = FOLIOS_CHILD_TARGETS.has(activeTarget);
    toggleBtn.classList.toggle('has-active-child', hasActiveChild);
    if (hasActiveChild && !openState) {
      applyState(true, true);
    }
  }

  applyState(openState, false);

  return {
    setOpen: (val) => applyState(val, true),
    isOpen: () => openState,
    syncActiveState
  };
}
