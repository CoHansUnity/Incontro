import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.E2E_ADMIN_USER || 'cohans';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || 'r0$c0G0rd0';
const CASHIER_PIN = process.env.E2E_PIN || '147258';
const TERMINAL_TOKEN = process.env.E2E_TERMINAL_TOKEN || '';

test.describe.serial('Incontro POS v100 — Admin Happy Paths E2E', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let context;
  /** @type {import('@playwright/test').Page} */
  let page;

  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];

  let superAdminToken = '';
  let tempAdminUser = '';
  let tempAdminPass = 'E2eAdmin!2026';
  let createdAdminId = null;
  let createdCashierId = null;
  let createdTomaOrdenesId = null;
  let createdProduct = null;
  let createdClient = null;

  function randomNonTrivialPin() {
    const n = Math.floor(200000 + Math.random() * 700000);
    return String(n);
  }

  test.beforeAll(async ({ browser, request }) => {
    const loginRes = await request.post('/api/auth/login-remoto', {
      data: { username: ADMIN_USER, password: ADMIN_PASS, recordarDispositivo: false }
    });
    expect(loginRes.ok()).toBe(true);
    const loginData = await loginRes.json();
    superAdminToken = loginData.token;

    context = await browser.newContext({ acceptDownloads: true });
    page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (text.includes('ERR_CONNECTION_REFUSED')) return;
        if (text.includes('Failed to load resource: the server responded with a status of 403')) return;
        if (text.includes('Failed to load resource: the server responded with a status of 404')) return;
        if (text.includes('Failed to load resource: the server responded with a status of 409')) return;
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });
    page.on('response', async (res) => {
      const url = res.url();
      if (res.status() === 404 && url.includes('/downloads/')) return;
      if (res.status() === 403 && (url.includes('/api/superadmin/usuarios') || url.includes('/api/admin/dashboard') || url.includes('/api/auth/login'))) {
        return;
      }
      if (res.status() === 409 && url.includes('/api/superadmin/usuarios')) {
        return;
      }
      if (res.status() >= 400 && !url.includes('/impresora') && !url.includes('/print') && !url.includes(':5155') && !url.includes(':9105')) {
        let detail = '';
        try { detail = await res.text(); } catch {}
        serverErrors.push(`${res.status()} ${url} ${detail}`.trim());
      }
    });
  });

  test.afterAll(async ({ request }) => {
    const authHeaders = superAdminToken ? { Authorization: `Bearer ${superAdminToken}` } : null;

    if (authHeaders) {
      if (createdProduct?.id) {
        await request.put(`/api/catalogo/productos/${createdProduct.id}`, {
          headers: authHeaders,
          data: {
            codigo: createdProduct.codigo,
            nombre: createdProduct.nombre,
            precio: createdProduct.precio,
            categoriaId: createdProduct.categoriaId,
            esPrecioAbierto: false,
            activo: false,
            icono: null
          }
        }).catch(() => {});
      }

      if (createdClient?.id) {
        await request.put(`/api/clientes/${createdClient.id}`, {
          headers: authHeaders,
          data: {
            nombre: createdClient.nombre,
            telefono: createdClient.telefono,
            direccion: createdClient.direccion || '',
            referenciasEntrega: createdClient.referenciasEntrega || '',
            email: createdClient.email || '',
            rfc: createdClient.rfc || '',
            notas: createdClient.notas || '',
            activo: false
          }
        }).catch(() => {});
      }

      for (const uid of [createdTomaOrdenesId, createdCashierId, createdAdminId]) {
        if (uid) {
          await request.delete(`/api/superadmin/usuarios/${uid}`, {
            headers: authHeaders
          }).catch(() => {});
        }
      }
    }

    await context?.close();
    expect.soft(pageErrors, `Errores JS (pageerror): ${pageErrors.join(' | ')}`).toEqual([]);
    expect.soft(consoleErrors, `Errores de consola: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect.soft(serverErrors, `Respuestas HTTP 4xx/5xx inesperadas: ${serverErrors.join(' | ')}`).toEqual([]);
  });

  test('1. Segregación de Roles y Acceso (Cajera bloqueada, Admin aislado de SuperAdmin)', async ({ request }) => {
    // 1A. Verificar que Cajera recibe 403 en /api/admin/dashboard y no ve #nav-admin en UI
    if (TERMINAL_TOKEN) {
      const pinRes = await request.post('/api/auth/login', {
        headers: { 'X-Terminal-Token': TERMINAL_TOKEN },
        data: { pin: CASHIER_PIN }
      });
      if (pinRes.ok()) {
        const pinData = await pinRes.json();
        const dashDenied = await request.get('/api/admin/dashboard?periodo=hoy', {
          headers: { Authorization: `Bearer ${pinData.token}` }
        });
        expect(dashDenied.status()).toBe(403);
      }
    }

    await page.goto('/');
    if (TERMINAL_TOKEN) {
      await page.evaluate((tok) => {
        localStorage.setItem('incontro_terminal_token', tok);
        localStorage.setItem('incontro_terminal_name', 'E2E-Playwright-Runner');
      }, TERMINAL_TOKEN);
      await page.reload();
    }

    const pinInput = page.locator('#pin-input');
    if (await pinInput.isVisible().catch(() => false)) {
      await pinInput.fill(CASHIER_PIN);
      await page.locator('#pin-login-form button[type="submit"], #btn-pin-login').first().click();
      await expect(page.locator('#pos-product-grid, #caja-apertura-modal').first()).toBeVisible({ timeout: 15000 });
      await expect(page.locator('#nav-admin')).toBeHidden();
      // Cerrar sesión de Cajera limpiamente
      await page.evaluate(() => {
        sessionStorage.clear();
      });
      await page.goto('/');
    }

    // 1B. Crear Administrador temporal y autenticar en UI como Administrador
    tempAdminUser = `e2e_adm_${Date.now()}`;
    const createAdmRes = await request.post('/api/superadmin/usuarios', {
      headers: { Authorization: `Bearer ${superAdminToken}` },
      data: {
        nombre: 'Admin E2E Temporal',
        rol: 'Administrador',
        pin: randomNonTrivialPin(),
        username: tempAdminUser,
        password: tempAdminPass
      }
    });
    expect(createAdmRes.status()).toBe(201);
    const admJson = await createAdmRes.json();
    createdAdminId = admJson.id;

    const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
    await expect(switchRemoteBtn.or(page.locator('#remote-username')).first()).toBeVisible({ timeout: 10000 });
    if (await switchRemoteBtn.isVisible().catch(() => false)) {
      await switchRemoteBtn.click();
    }
    await page.locator('#remote-username').fill(tempAdminUser);
    await page.locator('#remote-password').fill(tempAdminPass);
    await page.locator('#remote-login-form button[type="submit"]').click();

    await expect(page.locator('#admin-panel-dashboard')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#tab-admin-movimientos')).toBeHidden();
    await expect(page.locator('#nav-superadmin')).toBeHidden();

    // 1C. Validar aislamiento backend para rol Administrador
    const isolation = await page.evaluate(async () => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      const listRes = await fetch('/api/superadmin/usuarios', { headers });
      const listData = await listRes.json();
      const hasSuperAdmin = Array.isArray(listData) && listData.some((u) => u.rol === 'SuperAdmin');

      const postRes = await fetch('/api/superadmin/usuarios', {
        method: 'POST',
        headers,
        body: JSON.stringify({ nombre: 'Escalada E2E', rol: 'SuperAdmin', pin: '258369' })
      });
      return { listStatus: listRes.status, hasSuperAdmin, postStatus: postRes.status };
    });
    expect(isolation.listStatus).toBe(200);
    expect(isolation.hasSuperAdmin).toBe(false);
    expect(isolation.postStatus).toBe(403);
  });

  test('2. Dashboard Administrativo: KPIs limpios y cambio de periodo (v117)', async () => {
    await expect(page.locator('#kpi-ventas-val')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#dash-top-employees')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#kpi-ordenes-val')).toHaveCount(0);
    await expect(page.locator('#kpi-ticket-val')).toHaveCount(0);
    await expect(page.locator('#dash-line-chart')).toHaveCount(0);
    await expect(page.locator('#dash-donut-chart')).toHaveCount(0);
    await expect(page.locator('#dash-top-products')).toHaveCount(0);

    const [semanaRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/dashboard?periodo=semana') && r.request().method() === 'GET'),
      page.locator('.dash-period-btn[data-periodo="semana"]').click()
    ]);
    expect(semanaRes.status()).toBe(200);
    await expect(page.locator('.dash-period-btn[data-periodo="semana"]')).toHaveClass(/active/);
  });

  test('3. Catálogo y Precios: paginación, alta, búsqueda, historial, sync POS y baja', async () => {
    await page.locator('#tab-admin-catalogos').click();
    await expect(page.locator('#admin-panel-catalogos')).toBeVisible({ timeout: 10000 });

    const scrollWrap = page.locator('#catalog-table-wrap');
    await expect(scrollWrap).toHaveClass(/audit-folios-scroll/);

    const pageSizeSelect = page.locator('#admin-panel-catalogos .audit-page-size-select');
    await expect(pageSizeSelect).toHaveValue('50');
    await pageSizeSelect.selectOption('25');
    await expect(page.locator('#admin-panel-catalogos .audit-pagination-info')).toContainText('Mostrando 1–');
    await pageSizeSelect.selectOption('50');

    const prodCode = `E2E${Date.now().toString().slice(-5)}`;
    const prodName = 'E2E ADMIN PROD';
    await page.locator('#qp-codigo').fill(prodCode);
    await page.locator('#qp-nombre').fill(prodName);
    await page.locator('#qp-precio').fill('55');
    const firstCatVal = await page.locator('#qp-categoria option').first().getAttribute('value');
    if (firstCatVal) await page.locator('#qp-categoria').selectOption(firstCatVal);

    const [createProdRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/catalogo/productos') && r.request().method() === 'POST'),
      page.locator('#quick-product-form button[type="submit"]').click()
    ]);
    expect(createProdRes.status()).toBe(201);
    const createdProdJson = await createProdRes.json();
    createdProduct = {
      id: createdProdJson.id,
      codigo: createdProdJson.codigo || prodCode,
      nombre: prodName,
      precio: 55,
      categoriaId: Number(firstCatVal)
    };

    await page.locator('#catalog-search-input').fill(prodName);
    const prodRow = page.locator('#catalog-table-body tr', { hasText: prodName }).first();
    await expect(prodRow).toBeVisible({ timeout: 10000 });
    await expect(prodRow).toContainText('$55.00');

    // Editar precio individual del producto ($55.00 -> $58.00) y verificar historial
    await prodRow.locator('button:has-text("Editar")').click();
    await expect(page.locator('#pos-modal-field-precio')).toBeVisible({ timeout: 5000 });
    await page.locator('#pos-modal-field-precio').fill('58');
    const [updProdRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/catalogo/productos/${createdProduct.id}`) && r.request().method() === 'PUT'),
      page.locator('dialog[open] button[type="submit"]').click()
    ]);
    expect(updProdRes.status()).toBe(200);
    createdProduct.precio = 58;
    await expect(prodRow).toContainText('$58.00', { timeout: 10000 });

    // Abrir modal Historial y confirmar registro del cambio de precio
    await prodRow.locator('button:has-text("Historial")').click();
    await expect(page.locator('#price-history-modal')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#price-history-body')).toContainText('$58.00');
    await page.locator('#btn-close-history-modal').click();
    await expect(page.locator('#price-history-modal')).toBeHidden();

    // Comprobar que aparece en /api/catalogo/sync (fuente de Caja POS)
    const inPosCatalog = await page.evaluate(async (name) => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const r = await fetch('/api/catalogo/sync', { headers: { Authorization: `Bearer ${token}` } });
      const data = await r.json();
      return Array.isArray(data.productos) && data.productos.some((p) => p.nombre === name && p.activo !== false);
    }, prodName);
    expect(inPosCatalog).toBe(true);

    // Descarga de catálogo actual Excel y reimportación sin duplicados
    await expect(page.locator('#btn-download-catalog-excel')).toBeVisible({ timeout: 5000 });
    const exportStatus = await page.evaluate(async () => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const expRes = await fetch('/api/catalogo/exportar-excel', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!expRes.ok) return { ok: false, status: expRes.status };
      const blob = await expRes.blob();
      const form = new FormData();
      form.append('archivo', new File([blob], 'catalogo_vigente_incontro.xlsx', { type: blob.type }));
      const impRes = await fetch('/api/catalogo/importar-excel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      });
      const summary = await impRes.json();
      return { ok: impRes.ok, status: impRes.status, summary };
    });
    expect(exportStatus.ok).toBe(true);
    expect(exportStatus.summary?.productosCreados).toBe(0);
    expect((exportStatus.summary?.productosActualizados ?? 0) + (exportStatus.summary?.sinCambios ?? 0)).toBeGreaterThan(0);

    // Desactivar producto de prueba
    const deactOk = await page.evaluate(async (p) => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const r = await fetch(`/api/catalogo/productos/${p.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          codigo: p.codigo,
          nombre: p.nombre,
          precio: p.precio,
          categoriaId: p.categoriaId,
          esPrecioAbierto: false,
          activo: false,
          icono: null
        })
      });
      return r.ok;
    }, createdProduct);
    expect(deactOk).toBe(true);
    await page.locator('#catalog-search-input').fill('');
  });

  test('4. Directorio de Clientes: barra dedicada, búsqueda nombre/teléfono/RFC, alta, edición y baja', async () => {
    await page.locator('#tab-admin-clientes').click();
    await expect(page.locator('#admin-panel-clientes')).toBeVisible({ timeout: 10000 });

    // Buscador debe estar dentro de .clientes-filter-bar y fuera de #admin-cliente-form
    await expect(page.locator('#admin-panel-clientes .clientes-filter-bar #admin-clientes-search')).toBeVisible();
    await expect(page.locator('#admin-cliente-form #admin-clientes-search')).toHaveCount(0);
    await expect(page.locator('#admin-panel-clientes .audit-page-size-select')).toHaveValue('50');

    const tel = `33${Date.now().toString().slice(-8)}`;
    const rfc = `E2E${Date.now().toString().slice(-6)}ABC`;
    const cliName = 'Cliente Admin E2E';

    const form = page.locator('#admin-cliente-form');
    await form.getByPlaceholder('Nombre completo *').fill(cliName);
    await form.getByPlaceholder('Teléfono 10 dígitos *').fill(tel);
    await form.getByPlaceholder('RFC (opcional)').fill(rfc);
    await form.getByPlaceholder('Dirección de entrega').fill('Av. E2E Admin 100');

    const [createCliRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/clientes') && r.request().method() === 'POST'),
      form.locator('button[type="submit"]').click()
    ]);
    expect([200, 201]).toContain(createCliRes.status());
    const cliJson = await createCliRes.json();
    createdClient = {
      id: cliJson.id,
      nombre: cliName,
      telefono: tel,
      rfc,
      direccion: 'Av. E2E Admin 100'
    };

    const search = page.locator('#admin-clientes-search');
    for (const term of [cliName, tel, rfc]) {
      await search.fill(term);
      await expect(page.locator('#admin-panel-clientes tbody tr', { hasText: cliName }).first()).toBeVisible({ timeout: 5000 });
    }

    // Editar cliente
    const cliRow = page.locator('#admin-panel-clientes tbody tr', { hasText: cliName }).first();
    await cliRow.locator('button:has-text("Editar")').click();
    await form.getByPlaceholder('Dirección de entrega').fill('Av. E2E Admin 200 Editada');
    createdClient.direccion = 'Av. E2E Admin 200 Editada';
    const [updCliRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/clientes/${createdClient.id}`) && r.request().method() === 'PUT'),
      form.locator('button[type="submit"]').click()
    ]);
    expect(updCliRes.status()).toBe(200);
    await expect(page.locator('#admin-panel-clientes tbody tr', { hasText: 'Av. E2E Admin 200 Editada' }).first()).toBeVisible({ timeout: 5000 });

    // Desactivar cliente
    const deactBtn = page.locator('#admin-panel-clientes tbody tr', { hasText: cliName }).first().locator('button:has-text("Desactivar")');
    await deactBtn.click();
    await search.fill('');
  });

  test('5. Cortes e Historial y Reportes Administrativos: paginación, filtros, columna Cobró y Excel', async () => {
    await page.locator('#tab-admin-cortes').click();
    await expect(page.locator('#admin-panel-cortes')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-panel-cortes .audit-summary-card')).toHaveCount(0);
    await expect(page.locator('#admin-panel-cortes .audit-folios-scroll')).toHaveCount(2);
    await expect(page.locator('#admin-panel-cortes .audit-pagination-bar')).toHaveCount(2);
    await expect(page.locator('#admin-panel-cortes .audit-page-size-select').first()).toHaveValue('50');
    await expect(page.locator('#admin-panel-cortes thead th', { hasText: 'Cobró' }).first()).toBeVisible();

    // Si existe al menos un folio clicable, abrir detalle y cerrar
    const clickableRow = page.locator('#admin-panel-cortes tbody tr.audit-row-clickable').first();
    if (await clickableRow.isVisible().catch(() => false)) {
      await clickableRow.click();
      const dialog = page.locator('#admin-panel-cortes dialog[open]');
      await expect(dialog).toBeVisible({ timeout: 5000 });
      await dialog.locator('button:has-text("Cerrar")').click();
    }

    await page.locator('#tab-admin-reportes').click();
    await expect(page.locator('#admin-panel-reportes')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-panel-reportes .dash-kpi-grid')).toBeVisible();
    await expect(page.locator('#admin-panel-reportes .audit-folios-scroll')).toHaveCount(2);
    await expect(page.locator('#admin-panel-reportes .audit-pagination-bar')).toHaveCount(2);
    await expect(page.locator('#admin-panel-reportes .audit-page-size-select').first()).toHaveValue('50');

    // Probar filtro Cortes X / Cortes Z / Todos reinicia a Página 1
    await page.locator('#admin-panel-reportes button:has-text("Cortes X")').click();
    await expect(page.locator('#admin-panel-reportes .audit-pagination-indicator').first()).toContainText('Página 1');
    await page.locator('#admin-panel-reportes button:has-text("Todos")').click();

    // Validar que /api/reportes/pedidos-produccion excluye Mostrador inmediato (Publico General sin FechaHoraEntrega)
    const today = new Date().toISOString().slice(0, 10);
    const pedidosCheck = await page.evaluate(async (d) => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const r = await fetch(`/api/reportes/pedidos-produccion?desde=${d}&hasta=${d}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await r.json();
      const hasImmediateGeneral = Array.isArray(data.pedidos) && data.pedidos.some(
        (p) => p.nombrePedido === 'Público General' && !String(p.otros || '').includes('Pastel')
      );
      return { status: r.status, count: data.pedidos?.length ?? 0, hasImmediateGeneral };
    }, today);
    expect(pedidosCheck.status).toBe(200);
    expect(pedidosCheck.hasImmediateGeneral).toBe(false);

    // Descargar Excel administrativo
    const [excelRes, download] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/reportes/excel-administrativo') && r.request().method() === 'GET'),
      page.waitForEvent('download'),
      page.locator('#admin-panel-reportes button:has-text("Descargar Excel")').click()
    ]);
    expect(excelRes.status()).toBe(200);
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);

    // Abrir Buscar / Auditar Tickets desde Cortes e Historial
    await page.locator('#tab-admin-cortes').click();
    await expect(page.locator('#btn-admin-buscar-tickets')).toBeVisible({ timeout: 10000 });
    const [buscarRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/folios/buscar') && r.request().method() === 'GET'),
      page.locator('#btn-admin-buscar-tickets').click()
    ]);
    expect(buscarRes.status()).toBe(200);
    await expect(page.locator('#buscar-tickets-modal')).toBeVisible({ timeout: 5000 });
    await page.locator('#btn-bt-close').click();
    await expect(page.locator('#buscar-tickets-modal')).toBeHidden({ timeout: 5000 });
  });

  test('6. Usuarios y Cajeras: sin SuperAdmin, TomaOrdenes, PIN único (409), login bloqueado (403) y alta/baja', async ({ request }) => {
    await page.locator('#tab-admin-usuarios').click();
    await expect(page.locator('#admin-panel-usuarios')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-users-scroll-wrap')).toHaveClass(/audit-folios-scroll/);
    await expect(page.locator('#admin-panel-usuarios .audit-page-size-select')).toHaveValue('50');

    const roles = await page.locator('#au-rol option').allTextContents();
    expect(roles).toEqual(['Cajera', 'Toma de Órdenes (Piso / Cocina)', 'Administrador']);
    await expect(page.locator('#au-rol option[value="TomaOrdenes"]')).toHaveCount(1);
    const tableText = await page.locator('#admin-users-tbody').innerText();
    expect(tableText).not.toContain('SuperAdmin');

    const firstPin = randomNonTrivialPin();
    await page.locator('#au-nombre').fill('Cajera Admin E2E');
    await page.locator('#au-rol').selectOption('Cajera');
    await page.locator('#au-pin').fill(firstPin);

    const [createUsrRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/superadmin/usuarios') && r.request().method() === 'POST'),
      page.locator('#admin-create-user-form button[type="submit"]').click()
    ]);
    expect(createUsrRes.status()).toBe(201);
    const usrJson = await createUsrRes.json();
    createdCashierId = usrJson.id;

    // Verificar validación de PIN único (409) al intentar crear TomaOrdenes con el mismo PIN activo
    await page.locator('#au-nombre').fill('TomaOrdenes E2E');
    await page.locator('#au-rol').selectOption('TomaOrdenes');
    await page.locator('#au-pin').fill(firstPin);
    const [dupPinRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/superadmin/usuarios') && r.request().method() === 'POST'),
      page.locator('#admin-create-user-form button[type="submit"]').click()
    ]);
    expect(dupPinRes.status()).toBe(409);

    // Crear TomaOrdenes con PIN único de 6 dígitos
    let tomaPin = randomNonTrivialPin();
    if (tomaPin === firstPin) tomaPin = String(Number(firstPin) + 1);
    await page.locator('#au-pin').fill(tomaPin);
    const [createTomaRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/superadmin/usuarios') && r.request().method() === 'POST'),
      page.locator('#admin-create-user-form button[type="submit"]').click()
    ]);
    expect(createTomaRes.status()).toBe(201);
    const tomaJson = await createTomaRes.json();
    createdTomaOrdenesId = tomaJson.id;

    // Verificar que TomaOrdenes recibe HTTP 403 al intentar iniciar sesión directa en /api/auth/login
    const loginHeaders = TERMINAL_TOKEN ? { 'X-Terminal-Token': TERMINAL_TOKEN } : {};
    const tomaLoginRes = await request.post('/api/auth/login', {
      headers: loginHeaders,
      data: { pin: tomaPin }
    });
    expect(tomaLoginRes.status()).toBe(403);

    const usrRow = page.locator('#admin-users-tbody tr', { hasText: 'Cajera Admin E2E' }).first();
    await expect(usrRow).toBeVisible({ timeout: 5000 });

    // Editar nombre
    await usrRow.locator('button:has-text("Editar")').click();
    const modal = page.locator('dialog[open]');
    await expect(modal).toBeVisible({ timeout: 5000 });
    await modal.locator('input[name="nombre"]').fill('Cajera Admin E2E Editada');
    const [updUsrRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/superadmin/usuarios/${createdCashierId}`) && r.request().method() === 'PUT'),
      modal.locator('button[type="submit"]').click()
    ]);
    expect(updUsrRes.status()).toBe(200);

    const editedRow = page.locator('#admin-users-tbody tr', { hasText: 'Cajera Admin E2E Editada' }).first();
    await expect(editedRow).toBeVisible({ timeout: 5000 });

    // Cambiar PIN
    await editedRow.locator('button:has-text("PIN")').click();
    const pinModal = page.locator('dialog[open]');
    await expect(pinModal).toBeVisible({ timeout: 5000 });
    await pinModal.locator('input[name="pin"]').fill(randomNonTrivialPin());
    const [pinRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/superadmin/usuarios/${createdCashierId}/pin`) && r.request().method() === 'PATCH'),
      pinModal.locator('button[type="submit"]').click()
    ]);
    expect(pinRes.status()).toBe(200);

    // Desactivar Cajera y TomaOrdenes
    const [estadoRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/superadmin/usuarios/${createdCashierId}/estado`) && r.request().method() === 'PATCH'),
      editedRow.locator('button:has-text("Desactivar")').click()
    ]);
    expect(estadoRes.status()).toBe(200);

    const tomaRow = page.locator('#admin-users-tbody tr', { hasText: 'TomaOrdenes E2E' }).first();
    if (await tomaRow.isVisible().catch(() => false)) {
      const [tomaEstadoRes] = await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/api/superadmin/usuarios/${createdTomaOrdenesId}/estado`) && r.request().method() === 'PATCH'),
        tomaRow.locator('button:has-text("Desactivar")').click()
      ]);
      expect(tomaEstadoRes.status()).toBe(200);
    }
  });

  test('7. Sistema y Soporte: Terminales, Impresoras, Soporte y Diagnóstico HA (SuperAdmin)', async () => {
    // 7A. Terminales
    await page.locator('#tab-admin-terminales').click();
    await expect(page.locator('#admin-panel-terminales')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-panel-terminales .js-terminals-scroll')).toHaveClass(/audit-folios-scroll/);
    await expect(page.locator('#admin-panel-terminales .audit-page-size-select')).toHaveValue('50');

    // 7B. Impresoras Térmicas
    await page.locator('#tab-admin-impresoras').click();
    await expect(page.locator('#admin-panel-impresoras')).toBeVisible({ timeout: 10000 });
    await page.locator('#admin-panel-impresoras select').first().selectOption('browser-only');
    await page.locator('#admin-panel-impresoras button:has-text("Guardar Configuración")').click();

    // 7C. Tickets de Soporte
    await page.locator('#tab-admin-soporte').click();
    await expect(page.locator('#admin-panel-soporte')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#soporte-table-wrap')).toHaveClass(/audit-folios-scroll/);
    await expect(page.locator('#admin-panel-soporte .audit-page-size-select')).toHaveValue('50');

    await page.locator('#btn-soporte-new').click();
    await expect(page.locator('#soporte-create-modal')).toBeVisible({ timeout: 5000 });
    await page.locator('#soporte-new-titulo').fill('Ticket E2E Admin v100');
    await page.locator('#soporte-new-desc').fill('Ticket temporal generado por suite E2E administrativa.');
    const [ticketRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/soporte/tickets') && r.request().method() === 'POST'),
      page.locator('#soporte-create-form button[type="submit"]').click()
    ]);
    expect(ticketRes.status()).toBe(201);

    await page.locator('#soporte-filter-search').fill('Ticket E2E Admin v100');
    await expect(page.locator('#soporte-tbody tr', { hasText: 'Ticket E2E Admin v100' }).first()).toBeVisible({ timeout: 5000 });

    // 7D. Diagnóstico HA en SuperAdmin
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
    await expect(switchRemoteBtn.or(page.locator('#remote-username')).first()).toBeVisible({ timeout: 10000 });
    if (await switchRemoteBtn.isVisible().catch(() => false)) {
      await switchRemoteBtn.click();
    }
    await page.locator('#remote-username').fill(ADMIN_USER);
    await page.locator('#remote-password').fill(ADMIN_PASS);
    await page.locator('#remote-login-form button[type="submit"]').click();

    await expect(page.locator('#nav-superadmin')).toBeVisible({ timeout: 15000 });
    // Verificar rol TomaOrdenes en selector de SuperAdmin
    await page.locator('#cu-rol').selectOption('TomaOrdenes');
    await expect(page.locator('#cu-username-field')).toBeHidden();
    await page.locator('#cu-rol').selectOption('Cajera');

    await page.locator('#tab-sa-ha').click();
    await expect(page.locator('#sa-panel-ha')).toBeVisible({ timeout: 10000 });

    const [healthRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/health') && r.request().method() === 'GET'),
      page.locator('#btn-sa-refresh-ha').click()
    ]);
    expect(healthRes.status()).toBe(200);
    await expect(page.locator('#ha-nodoa-status')).toContainText('200 OK');
    await expect(page.locator('#ha-last-checked')).toContainText('Última verificación:');
  });

  test('8. Extras Configurables por Producto: alta gratis/costo, toggle y baja (v111)', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();

    // Obtener primera categoría disponible
    const syncRes = await request.get('/api/catalogo/sync', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(syncRes.status()).toBe(200);
    const syncData = await syncRes.json();
    const cat = syncData.categorias?.[0];
    expect(cat?.id).toBeTruthy();

    const prodCode = `E2E-EXT-${Date.now().toString().slice(-5)}`;
    const createProdRes = await request.post('/api/catalogo/productos', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        codigo: prodCode,
        nombre: `Producto Extras ${prodCode}`,
        precio: 50,
        categoriaId: cat.id,
        esPrecioAbierto: false,
        activo: true,
        tieneExtras: true
      }
    });
    expect([200, 201]).toContain(createProdRes.status());
    const prod = await createProdRes.json();

    try {
      // Ir a Administración -> Catálogo y Precios
      await page.goto('/');
      await expect(page.locator('#nav-admin')).toBeVisible({ timeout: 10000 });
      await page.locator('#nav-admin').click();
      await page.locator('#tab-admin-catalogos').click();
      await expect(page.locator('#admin-panel-catalogos')).toBeVisible({ timeout: 10000 });

      await page.locator('#catalog-search-input').fill(prodCode);
      const row = page.locator('#catalog-table-body tr', { hasText: prodCode }).first();
      await expect(row).toBeVisible({ timeout: 5000 });

      // Abrir modal Configurar Extras
      await row.locator('.btn-config-extras').click();
      await expect(page.locator('#admin-producto-extras-modal')).toBeVisible({ timeout: 5000 });

      // Agregar extra gratis
      await page.locator('#admin-extra-nombre').fill('Crema Batida E2E');
      await page.locator('#admin-extra-gratis').check();
      await page.locator('#btn-admin-extra-add').click();
      await expect(page.locator('#admin-extras-table-body')).toContainText('Crema Batida E2E');
      await expect(page.locator('#admin-extras-table-body')).toContainText('GRATIS');

      // Agregar extra con costo y cantidad
      await page.locator('#admin-extra-gratis').uncheck();
      await page.locator('#admin-extra-nombre').fill('Shot Espresso E2E');
      await page.locator('#admin-extra-precio').fill('15.00');
      await page.locator('#admin-extra-permite-cantidad').check();
      await page.locator('#btn-admin-extra-add').click();
      await expect(page.locator('#admin-extras-table-body')).toContainText('Shot Espresso E2E');
      await expect(page.locator('#admin-extras-table-body')).toContainText('+$15.00');

      // Verificar en /api/catalogo/sync
      const verifySync = await request.get('/api/catalogo/sync', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const verifyData = await verifySync.json();
      const syncedProd = verifyData.productos.find((p) => p.id === prod.id);
      expect(syncedProd).toBeTruthy();
      expect(syncedProd.tieneExtras).toBe(true);
      expect(syncedProd.extras.length).toBe(2);

      await page.locator('#btn-close-admin-extras-modal').click();
    } finally {
      // Limpieza de extras y desactivación del producto de prueba
      const extListRes = await request.get(`/api/catalogo/productos/${prod.id}/extras`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (extListRes.ok()) {
        const extList = await extListRes.json();
        for (const e of extList) {
          await request.delete(`/api/catalogo/productos/${prod.id}/extras/${e.id}`, {
            headers: { Authorization: `Bearer ${token}` }
          }).catch(() => {});
        }
      }
      await request.put(`/api/catalogo/productos/${prod.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          codigo: prodCode,
          nombre: `Producto Extras ${prodCode}`,
          precio: 50,
          categoriaId: cat.id,
          esPrecioAbierto: false,
          activo: false,
          tieneExtras: false
        }
      }).catch(() => {});
    }
  });

  test('9. Round-Trip Excel sin Clonación: exportar con TieneExtras/Extras, modificar precio y reimportar (v113)', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();

    const syncRes = await request.get('/api/catalogo/sync', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(syncRes.status()).toBe(200);
    const syncData = await syncRes.json();
    const cat = syncData.categorias?.[0];
    expect(cat?.id).toBeTruthy();

    const prodCode = 'E2E-RT-001';
    const prodName = 'Producto RoundTrip E2E';
    const createProdRes = await request.post('/api/catalogo/productos', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        codigo: prodCode,
        nombre: prodName,
        precio: 50,
        categoriaId: cat.id,
        esPrecioAbierto: false,
        activo: true,
        tieneExtras: true
      }
    });
    expect([200, 201]).toContain(createProdRes.status());
    const prod = await createProdRes.json();

    await request.post(`/api/catalogo/productos/${prod.id}/extras`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { nombre: 'E2E Leche Avena', precio: 12, permiteCantidad: false, orden: 1, activo: true }
    });

    try {
      // 1. Descargar Excel real desde GET /api/catalogo/exportar-excel
      const exportRes = await request.get('/api/catalogo/exportar-excel', {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(exportRes.status()).toBe(200);
      const xlsxBuffer = await exportRes.body();

      // 2. Inspeccionar hojas/columnas y modificar precio de E2E-RT-001 (50 -> 65) en el .xlsx
      const { execFileSync } = await import('node:child_process');
      const fs = await import('node:fs');
      const os = await import('node:os');
      const path = await import('node:path');

      const tmpXlsx = path.join(os.tmpdir(), `e2e_rt_${Date.now()}.xlsx`);
      fs.writeFileSync(tmpXlsx, xlsxBuffer);

      const psVerifyAndPatch = `
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [System.IO.Compression.ZipFile]::Open('${tmpXlsx.replace(/'/g, "''")}', 'Update')
        try {
          $wbEntry = $zip.GetEntry('xl/workbook.xml')
          $sr = New-Object System.IO.StreamReader($wbEntry.Open())
          $wbXml = $sr.ReadToEnd(); $sr.Close()
          if ($wbXml -notmatch 'name="Productos"' -or $wbXml -notmatch 'name="Extras"') {
            throw "Faltan hojas Productos o Extras"
          }

          $allXml = ""
          foreach ($e in $zip.Entries) {
            if ($e.FullName -like "xl/*.xml" -or $e.FullName -like "xl/worksheets/*.xml") {
              $r = New-Object System.IO.StreamReader($e.Open())
              $allXml += $r.ReadToEnd()
              $r.Close()
            }
          }
          if ($allXml -notmatch 'TieneExtras') { throw "Falta columna TieneExtras" }
          if ($allXml -notmatch 'E2E Leche Avena') { throw "Falta extra E2E Leche Avena en hoja Extras" }

          $s1 = $zip.GetEntry('xl/worksheets/sheet1.xml')
          $sr1 = New-Object System.IO.StreamReader($s1.Open())
          $s1Xml = $sr1.ReadToEnd(); $sr1.Close()

          $ssEntry = $zip.GetEntry('xl/sharedStrings.xml')
          $rtIdx = -1
          if ($ssEntry) {
            $srs = New-Object System.IO.StreamReader($ssEntry.Open())
            $ssXml = $srs.ReadToEnd(); $srs.Close()
            [xml]$ssDoc = $ssXml
            $siNodes = $ssDoc.SelectNodes("//*[local-name()='si']")
            for ($i = 0; $i -lt $siNodes.Count; $i++) {
              if ($siNodes[$i].InnerText -match 'E2E-RT-001') { $rtIdx = $i; break }
            }
          }

          [xml]$s1Doc = $s1Xml
          $rows = $s1Doc.SelectNodes("//*[local-name()='row']")
          $patched = $false
          foreach ($rNode in $rows) {
            $cells = $rNode.SelectNodes("./*[local-name()='c']")
            if ($cells.Count -lt 3) { continue }
            $codeCell = $cells[0]
            $codeMatch = ($codeCell.InnerText -eq 'E2E-RT-001') -or ($rtIdx -ge 0 -and $codeCell.GetAttribute('t') -eq 's' -and $codeCell.InnerText -eq [string]$rtIdx)
            if ($codeMatch) {
              $vNode = $cells[2].SelectSingleNode("./*[local-name()='v']")
              if ($vNode) {
                $vNode.InnerText = '65'
                $patched = $true
                break
              }
            }
          }

          if (-not $patched) { throw "No se pudo parchar el precio 50 -> 65 para E2E-RT-001" }

          $s1.Delete()
          $newS1 = $zip.CreateEntry('xl/worksheets/sheet1.xml')
          $sw = New-Object System.IO.StreamWriter($newS1.Open(), [System.Text.UTF8Encoding]::new($false))
          $s1Doc.Save($sw)
          $sw.Close()
        } finally {
          $zip.Dispose()
        }
      `;

      execFileSync('powershell.exe', ['-NoProfile', '-Command', psVerifyAndPatch], { stdio: 'pipe' });
      const patchedBuffer = fs.readFileSync(tmpXlsx);
      fs.unlinkSync(tmpXlsx);

      // 3. Reimportar el .xlsx modificado mediante POST /api/catalogo/importar-excel
      const importRes = await request.post('/api/catalogo/importar-excel', {
        headers: { Authorization: `Bearer ${token}` },
        multipart: {
          archivo: {
            name: 'roundtrip_e2e.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            buffer: patchedBuffer
          }
        }
      });
      expect(importRes.status()).toBe(200);
      const summary = await importRes.json();
      expect(summary.actualizados).toBeGreaterThanOrEqual(1);
      expect(summary.preciosActualizados).toBeGreaterThanOrEqual(1);

      // 4. Confirmar cero clonación, precio actualizado a $65, historial registrado y extras intactos
      const verifySyncRes = await request.get('/api/catalogo/sync', {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(verifySyncRes.status()).toBe(200);
      const verifySync = await verifySyncRes.json();
      const matchingProds = verifySync.productos.filter((p) => p.codigo === prodCode);
      expect(matchingProds.length).toBe(1);
      expect(Number(matchingProds[0].precio)).toBe(65);
      expect(matchingProds[0].tieneExtras).toBe(true);
      expect(matchingProds[0].extras.some((e) => e.nombre === 'E2E Leche Avena')).toBe(true);

      const histRes = await request.get(`/api/catalogo/historial-precios/${prod.id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(histRes.status()).toBe(200);
      const hist = await histRes.json();
      expect(hist.some((h) => Number(h.precioAnterior) === 50 && Number(h.precioNuevo) === 65)).toBe(true);
    } finally {
      const extListRes = await request.get(`/api/catalogo/productos/${prod.id}/extras`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (extListRes.ok()) {
        const extList = await extListRes.json();
        for (const e of extList) {
          await request.delete(`/api/catalogo/productos/${prod.id}/extras/${e.id}`, {
            headers: { Authorization: `Bearer ${token}` }
          }).catch(() => {});
        }
      }
      await request.put(`/api/catalogo/productos/${prod.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          codigo: prodCode,
          nombre: prodName,
          precio: 65,
          categoriaId: cat.id,
          esPrecioAbierto: false,
          activo: false,
          tieneExtras: false
        }
      }).catch(() => {});
    }
  });

  test('10. v115: Historial de Cancelaciones en Admin con paginación y filtros', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();

    const foliosGroupBtn = page.locator('#btn-admin-folios-group');
    if ((await foliosGroupBtn.getAttribute('aria-expanded')) !== 'true') {
      await foliosGroupBtn.click();
    }
    await page.locator('#tab-admin-cancelaciones').click();
    await expect(page.locator('#admin-panel-cancelaciones')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#cancelaciones-table-wrap')).toHaveClass(/audit-folios-scroll/);
    await expect(page.locator('#admin-panel-cancelaciones .audit-pagination-bar')).toBeVisible({ timeout: 5000 });

    const apiRes = await request.get('/api/admin/historial-cancelaciones', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(apiRes.status()).toBe(200);
  });

  test('11. v116: Bandeja de Facturas en Admin con paginación y Marcar como Facturada', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();
    const authHeaders = { Authorization: `Bearer ${token}` };

    await request.post('/api/caja/abrir', {
      headers: authHeaders,
      data: { fondoInicial: 500, notas: 'Apertura E2E Facturas Admin' }
    }).catch(() => {});

    const facRes = await request.post('/api/folios', {
      headers: authHeaders,
      data: {
        clienteUuid: crypto.randomUUID(),
        tipoCanal: 'Mostrador',
        casoOperativo: 'Mostrador',
        origenPedido: 'Mostrador',
        metodoPago: 'Efectivo',
        efectivoRecibido: 50,
        cambio: 0,
        requiereFactura: true,
        nombreClienteOrden: 'Cliente Factura Admin E2E',
        detalles: [{ productoId: null, descripcionLibre: 'CAFE FACTURA ADMIN', cantidad: 1, precioUnitario: 50 }]
      }
    });
    expect(facRes.status()).toBe(201);
    const facFolio = (await facRes.json()).folio;

    const foliosGroupBtn = page.locator('#btn-admin-folios-group');
    if ((await foliosGroupBtn.getAttribute('aria-expanded')) !== 'true') {
      await foliosGroupBtn.click();
    }
    await page.locator('#tab-admin-facturas').click();
    await expect(page.locator('#admin-panel-facturas')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#facturas-table-wrap')).toHaveClass(/audit-folios-scroll/);
    await expect(page.locator('#admin-panel-facturas .audit-pagination-bar')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#facturas-admin-table-body')).toContainText('Cliente Factura Admin E2E', { timeout: 5000 });

    const listRes = await request.get('/api/admin/facturas?estado=pendientes', { headers: authHeaders });
    expect(listRes.status()).toBe(200);
    const listData = await listRes.json();
    expect(listData.some((x) => x.id === facFolio.id)).toBe(true);

    const markRes = await request.post(`/api/admin/facturas/${facFolio.id}/marcar-facturada`, { headers: authHeaders });
    expect(markRes.status()).toBe(200);

    const tempPin = String(Math.floor(400000 + Math.random() * 500000));
    const tempCashierRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: { nombre: 'E2E Cajera Facturas', rol: 'Cajera', pin: tempPin }
    });
    expect(tempCashierRes.status()).toBe(201);
    const tempCashier = await tempCashierRes.json();

    const cancelRes = await request.patch(`/api/folios/${facFolio.id}/cancelar`, {
      headers: authHeaders,
      data: { motivo: 'Limpieza E2E Admin Facturas', pin: tempPin }
    });
    expect(cancelRes.status()).toBe(200);

    await request.patch(`/api/superadmin/usuarios/${tempCashier.id}/estado`, {
      headers: authHeaders,
      data: { activo: false }
    }).catch(() => {});

    const closeZ = await request.post('/api/cortes/ejecutar', {
      headers: authHeaders,
      data: { tipoCorte: 'Z', notas: 'Cierre E2E Admin Facturas', fondoSalidaContado: 0 }
    });
    expect([200, 201]).toContain(closeZ.status());
  });

  test('12. v120: Grupo colapsable Folios en Control y Reportes y Auditoría de Folios en Sistema y Soporte', async () => {
    const foliosGroupBtn = page.locator('#btn-admin-folios-group');
    const foliosSubmenu = page.locator('#admin-folios-submenu');
    await expect(foliosGroupBtn).toBeVisible({ timeout: 5000 });

    if ((await foliosGroupBtn.getAttribute('aria-expanded')) !== 'true') {
      await foliosGroupBtn.click();
    }
    await expect(foliosGroupBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(foliosSubmenu).not.toHaveClass(/is-collapsed/);

    // Probar colapsar y volver a expandir
    await foliosGroupBtn.click();
    await expect(foliosGroupBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(foliosSubmenu).toHaveClass(/is-collapsed/);

    await foliosGroupBtn.click();
    await expect(foliosGroupBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(foliosSubmenu).not.toHaveClass(/is-collapsed/);

    const foliosButtons = await page.locator('#admin-folios-submenu button').evaluateAll(
      (els) => els.map((el) => el.textContent.trim().replace(/\s+/g, ' '))
    );
    expect(foliosButtons).toEqual([
      'A facturar',
      'Para pedidos',
      'Cancelados',
      'No capturados'
    ]);

    const foliosLabels = await page.locator('#admin-folios-submenu button').evaluateAll(
      (els) => els.map((el) => el.getAttribute('aria-label'))
    );
    expect(foliosLabels).toEqual([
      'Folios a facturar',
      'Folios para pedidos',
      'Folios cancelados',
      'Folios no capturados'
    ]);

    await page.locator('#tab-admin-pedidos-folios').click();
    await expect(page.locator('#admin-panel-pedidos-folios')).toBeVisible({ timeout: 5000 });

    await page.locator('#tab-admin-no-capturados').click();
    await expect(page.locator('#admin-panel-no-capturados')).toBeVisible({ timeout: 5000 });

    await page.locator('#tab-admin-auditoria').click();
    await expect(page.locator('#admin-panel-auditoria')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#admin-panel-auditoria .audit-summary-card')).toBeVisible({ timeout: 5000 });
  });
});
