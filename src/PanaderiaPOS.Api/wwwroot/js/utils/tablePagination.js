/**
 * Utilidad compartida de paginación y scroll interno para tablas administrativas.
 * Reutiliza las clases `.audit-folios-scroll` y `.audit-pagination-*` de components.css.
 */
export function createTablePagination({
  scrollWrap = null,
  itemLabel = 'registros',
  defaultPageSize = 50,
  ariaLabel = 'Registros por página',
  onPageChange = () => {}
} = {}) {
  let currentPage = 1;
  let pageSize = defaultPageSize;

  if (scrollWrap) {
    scrollWrap.classList.add('audit-folios-scroll');
  }

  const pageSizeWrap = document.createElement('label');
  pageSizeWrap.className = 'audit-page-size-wrap';
  pageSizeWrap.textContent = 'Mostrar:';

  const pageSizeSelect = document.createElement('select');
  pageSizeSelect.className = 'audit-page-size-select';
  pageSizeSelect.setAttribute('aria-label', ariaLabel);

  for (const optDef of [
    { value: '25', label: '25' },
    { value: '50', label: '50' },
    { value: '100', label: '100' },
    { value: 'all', label: 'Todos' }
  ]) {
    const opt = document.createElement('option');
    opt.value = optDef.value;
    opt.textContent = optDef.label;
    if (
      (defaultPageSize === Number.MAX_SAFE_INTEGER && optDef.value === 'all') ||
      Number(optDef.value) === defaultPageSize
    ) {
      opt.selected = true;
    }
    pageSizeSelect.appendChild(opt);
  }

  pageSizeSelect.addEventListener('change', () => {
    pageSize = pageSizeSelect.value === 'all'
      ? Number.MAX_SAFE_INTEGER
      : Number(pageSizeSelect.value);
    currentPage = 1;
    onPageChange();
    if (scrollWrap) scrollWrap.scrollTop = 0;
  });

  pageSizeWrap.appendChild(pageSizeSelect);

  const paginationBar = document.createElement('div');
  paginationBar.className = 'audit-pagination-bar no-print';

  const paginationInfo = document.createElement('span');
  paginationInfo.className = 'audit-pagination-info';

  const paginationControls = document.createElement('div');
  paginationControls.className = 'audit-pagination-controls';

  const btnPrevPage = document.createElement('button');
  btnPrevPage.type = 'button';
  btnPrevPage.className = 'btn btn-secondary btn-sm';
  btnPrevPage.textContent = 'Anterior';

  const pageIndicator = document.createElement('span');
  pageIndicator.className = 'audit-pagination-indicator';

  const btnNextPage = document.createElement('button');
  btnNextPage.type = 'button';
  btnNextPage.className = 'btn btn-secondary btn-sm';
  btnNextPage.textContent = 'Siguiente';

  btnPrevPage.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      onPageChange();
      if (scrollWrap) scrollWrap.scrollTop = 0;
    }
  });

  btnNextPage.addEventListener('click', () => {
    currentPage += 1;
    onPageChange();
    if (scrollWrap) scrollWrap.scrollTop = 0;
  });

  paginationControls.append(btnPrevPage, pageIndicator, btnNextPage);
  paginationBar.append(paginationInfo, paginationControls);

  function resetPage() {
    currentPage = 1;
    if (scrollWrap) scrollWrap.scrollTop = 0;
  }

  function setEmpty() {
    paginationInfo.textContent = `Mostrando 0 de 0 ${itemLabel}`;
    pageIndicator.textContent = 'Página 1 de 1';
    btnPrevPage.disabled = true;
    btnNextPage.disabled = true;
  }

  function paginate(items = []) {
    const total = items.length;
    if (!total) {
      setEmpty();
      return { pageItems: [], total: 0, startIdx: 0, endIdx: 0, currentPage: 1, totalPages: 1 };
    }

    const totalPages = pageSize === Number.MAX_SAFE_INTEGER
      ? 1
      : Math.max(1, Math.ceil(total / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIdx = pageSize === Number.MAX_SAFE_INTEGER ? 0 : (currentPage - 1) * pageSize;
    const endIdx = pageSize === Number.MAX_SAFE_INTEGER
      ? total
      : Math.min(total, startIdx + pageSize);
    const pageItems = items.slice(startIdx, endIdx);

    paginationInfo.textContent = `Mostrando ${startIdx + 1}–${endIdx} de ${total} ${itemLabel}`;
    pageIndicator.textContent = `Página ${currentPage} de ${totalPages}`;
    btnPrevPage.disabled = currentPage <= 1;
    btnNextPage.disabled = currentPage >= totalPages;

    return { pageItems, total, startIdx, endIdx, currentPage, totalPages };
  }

  return {
    pageSizeWrap,
    paginationBar,
    resetPage,
    setEmpty,
    paginate
  };
}
