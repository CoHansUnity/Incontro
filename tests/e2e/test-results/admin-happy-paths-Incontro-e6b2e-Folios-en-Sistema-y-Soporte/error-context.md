# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-happy-paths.spec.mjs >> Incontro POS v100 — Admin Happy Paths E2E >> 9. v117: Orden de Folios en Operación y Auditoría de Folios en Sistema y Soporte
- Location: admin-happy-paths.spec.mjs:994:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('#admin-panel-auditoria .audit-summary-card')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('#admin-panel-auditoria .audit-summary-card') with timeout 5000ms
  - waiting for locator('#admin-panel-auditoria .audit-summary-card')

```

```yaml
- banner:
  - text: INCONTRO POS
  - navigation "Navegación SuperAdmin":
    - button "Super Usuario"
    - button "Administración"
    - button "Caja POS"
  - text: "En línea Local: IndexedDB LAN Cola: 0"
- main:
  - region "Panel Administrativo":
    - complementary "Menú de Administración":
      - heading "Incontro" [level=2]
      - paragraph: Panel Administrativo
      - navigation "Secciones administrativas":
        - text: Operación
        - button "Dashboard"
        - button "Catálogo y Precios"
        - button "Clientes 321"
        - button "Cortes e Historial"
        - button "Reportes Administrativos"
        - button "Folios a facturar"
        - button "Folios para pedidos"
        - button "Folios cancelados"
        - button "Folios no capturados"
        - text: Sistema y Soporte
        - button "Usuarios y Cajeras"
        - button "Dispositivos y Terminales 10"
        - button "Impresoras Térmicas"
        - button "Auditoría de Folios"
        - button "Tickets de Soporte"
      - paragraph: Super Usuario
      - paragraph: SuperAdmin · Sesión activa
      - button "Cerrar sesión"
    - article
- contentinfo:
  - text: "Servidor: NODO-A (Principal) Incontro POS · Versión 1.0.117 (v117)"
  - button "Acerca de"
```

```
Error: Errores JS (pageerror): ReferenceError: getTodayIsoLocal is not defined

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "ReferenceError: getTodayIsoLocal is not defined",
+ ]
```

# Test source

```ts
  18  |   let superAdminToken = '';
  19  |   let tempAdminUser = '';
  20  |   let tempAdminPass = 'E2eAdmin!2026';
  21  |   let createdAdminId = null;
  22  |   let createdCashierId = null;
  23  |   let createdTomaOrdenesId = null;
  24  |   let createdProduct = null;
  25  |   let createdClient = null;
  26  | 
  27  |   function randomNonTrivialPin() {
  28  |     const n = Math.floor(200000 + Math.random() * 700000);
  29  |     return String(n);
  30  |   }
  31  | 
  32  |   test.beforeAll(async ({ browser, request }) => {
  33  |     const loginRes = await request.post('/api/auth/login-remoto', {
  34  |       data: { username: ADMIN_USER, password: ADMIN_PASS, recordarDispositivo: false }
  35  |     });
  36  |     expect(loginRes.ok()).toBe(true);
  37  |     const loginData = await loginRes.json();
  38  |     superAdminToken = loginData.token;
  39  | 
  40  |     context = await browser.newContext({ acceptDownloads: true });
  41  |     page = await context.newPage();
  42  | 
  43  |     page.on('console', (msg) => {
  44  |       if (msg.type() === 'error') {
  45  |         const text = msg.text();
  46  |         if (text.includes('ERR_CONNECTION_REFUSED')) return;
  47  |         if (text.includes('Failed to load resource: the server responded with a status of 403')) return;
  48  |         if (text.includes('Failed to load resource: the server responded with a status of 404')) return;
  49  |         if (text.includes('Failed to load resource: the server responded with a status of 409')) return;
  50  |         consoleErrors.push(text);
  51  |       }
  52  |     });
  53  |     page.on('pageerror', (err) => {
  54  |       pageErrors.push(String(err));
  55  |     });
  56  |     page.on('response', async (res) => {
  57  |       const url = res.url();
  58  |       if (res.status() === 404 && url.includes('/downloads/')) return;
  59  |       if (res.status() === 403 && (url.includes('/api/superadmin/usuarios') || url.includes('/api/admin/dashboard') || url.includes('/api/auth/login'))) {
  60  |         return;
  61  |       }
  62  |       if (res.status() === 409 && url.includes('/api/superadmin/usuarios')) {
  63  |         return;
  64  |       }
  65  |       if (res.status() >= 400 && !url.includes('/impresora') && !url.includes('/print') && !url.includes(':5155') && !url.includes(':9105')) {
  66  |         let detail = '';
  67  |         try { detail = await res.text(); } catch {}
  68  |         serverErrors.push(`${res.status()} ${url} ${detail}`.trim());
  69  |       }
  70  |     });
  71  |   });
  72  | 
  73  |   test.afterAll(async ({ request }) => {
  74  |     const authHeaders = superAdminToken ? { Authorization: `Bearer ${superAdminToken}` } : null;
  75  | 
  76  |     if (authHeaders) {
  77  |       if (createdProduct?.id) {
  78  |         await request.put(`/api/catalogo/productos/${createdProduct.id}`, {
  79  |           headers: authHeaders,
  80  |           data: {
  81  |             codigo: createdProduct.codigo,
  82  |             nombre: createdProduct.nombre,
  83  |             precio: createdProduct.precio,
  84  |             categoriaId: createdProduct.categoriaId,
  85  |             esPrecioAbierto: false,
  86  |             activo: false,
  87  |             icono: null
  88  |           }
  89  |         }).catch(() => {});
  90  |       }
  91  | 
  92  |       if (createdClient?.id) {
  93  |         await request.put(`/api/clientes/${createdClient.id}`, {
  94  |           headers: authHeaders,
  95  |           data: {
  96  |             nombre: createdClient.nombre,
  97  |             telefono: createdClient.telefono,
  98  |             direccion: createdClient.direccion || '',
  99  |             referenciasEntrega: createdClient.referenciasEntrega || '',
  100 |             email: createdClient.email || '',
  101 |             rfc: createdClient.rfc || '',
  102 |             notas: createdClient.notas || '',
  103 |             activo: false
  104 |           }
  105 |         }).catch(() => {});
  106 |       }
  107 | 
  108 |       for (const uid of [createdTomaOrdenesId, createdCashierId, createdAdminId]) {
  109 |         if (uid) {
  110 |           await request.delete(`/api/superadmin/usuarios/${uid}`, {
  111 |             headers: authHeaders
  112 |           }).catch(() => {});
  113 |         }
  114 |       }
  115 |     }
  116 | 
  117 |     await context?.close();
> 118 |     expect.soft(pageErrors, `Errores JS (pageerror): ${pageErrors.join(' | ')}`).toEqual([]);
      |                                                                                  ^ Error: Errores JS (pageerror): ReferenceError: getTodayIsoLocal is not defined
  119 |     expect.soft(consoleErrors, `Errores de consola: ${consoleErrors.join(' | ')}`).toEqual([]);
  120 |     expect.soft(serverErrors, `Respuestas HTTP 4xx/5xx inesperadas: ${serverErrors.join(' | ')}`).toEqual([]);
  121 |   });
  122 | 
  123 |   test('1. Segregación de Roles y Acceso (Cajera bloqueada, Admin aislado de SuperAdmin)', async ({ request }) => {
  124 |     // 1A. Verificar que Cajera recibe 403 en /api/admin/dashboard y no ve #nav-admin en UI
  125 |     if (TERMINAL_TOKEN) {
  126 |       const pinRes = await request.post('/api/auth/login', {
  127 |         headers: { 'X-Terminal-Token': TERMINAL_TOKEN },
  128 |         data: { pin: CASHIER_PIN }
  129 |       });
  130 |       if (pinRes.ok()) {
  131 |         const pinData = await pinRes.json();
  132 |         const dashDenied = await request.get('/api/admin/dashboard?periodo=hoy', {
  133 |           headers: { Authorization: `Bearer ${pinData.token}` }
  134 |         });
  135 |         expect(dashDenied.status()).toBe(403);
  136 |       }
  137 |     }
  138 | 
  139 |     await page.goto('/');
  140 |     if (TERMINAL_TOKEN) {
  141 |       await page.evaluate((tok) => {
  142 |         localStorage.setItem('incontro_terminal_token', tok);
  143 |         localStorage.setItem('incontro_terminal_name', 'E2E-Playwright-Runner');
  144 |       }, TERMINAL_TOKEN);
  145 |       await page.reload();
  146 |     }
  147 | 
  148 |     const pinInput = page.locator('#pin-input');
  149 |     if (await pinInput.isVisible().catch(() => false)) {
  150 |       await pinInput.fill(CASHIER_PIN);
  151 |       await page.locator('#pin-login-form button[type="submit"], #btn-pin-login').first().click();
  152 |       await expect(page.locator('#pos-product-grid, #caja-apertura-modal').first()).toBeVisible({ timeout: 15000 });
  153 |       await expect(page.locator('#nav-admin')).toBeHidden();
  154 |       // Cerrar sesión de Cajera limpiamente
  155 |       await page.evaluate(() => {
  156 |         sessionStorage.clear();
  157 |       });
  158 |       await page.goto('/');
  159 |     }
  160 | 
  161 |     // 1B. Crear Administrador temporal y autenticar en UI como Administrador
  162 |     tempAdminUser = `e2e_adm_${Date.now()}`;
  163 |     const createAdmRes = await request.post('/api/superadmin/usuarios', {
  164 |       headers: { Authorization: `Bearer ${superAdminToken}` },
  165 |       data: {
  166 |         nombre: 'Admin E2E Temporal',
  167 |         rol: 'Administrador',
  168 |         pin: randomNonTrivialPin(),
  169 |         username: tempAdminUser,
  170 |         password: tempAdminPass
  171 |       }
  172 |     });
  173 |     expect(createAdmRes.status()).toBe(201);
  174 |     const admJson = await createAdmRes.json();
  175 |     createdAdminId = admJson.id;
  176 | 
  177 |     const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
  178 |     await expect(switchRemoteBtn.or(page.locator('#remote-username')).first()).toBeVisible({ timeout: 10000 });
  179 |     if (await switchRemoteBtn.isVisible().catch(() => false)) {
  180 |       await switchRemoteBtn.click();
  181 |     }
  182 |     await page.locator('#remote-username').fill(tempAdminUser);
  183 |     await page.locator('#remote-password').fill(tempAdminPass);
  184 |     await page.locator('#remote-login-form button[type="submit"]').click();
  185 | 
  186 |     await expect(page.locator('#admin-panel-dashboard')).toBeVisible({ timeout: 15000 });
  187 |     await expect(page.locator('#tab-admin-movimientos')).toBeHidden();
  188 |     await expect(page.locator('#nav-superadmin')).toBeHidden();
  189 | 
  190 |     // 1C. Validar aislamiento backend para rol Administrador
  191 |     const isolation = await page.evaluate(async () => {
  192 |       const token = sessionStorage.getItem('panaderia_pos_jwt');
  193 |       const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  194 |       const listRes = await fetch('/api/superadmin/usuarios', { headers });
  195 |       const listData = await listRes.json();
  196 |       const hasSuperAdmin = Array.isArray(listData) && listData.some((u) => u.rol === 'SuperAdmin');
  197 | 
  198 |       const postRes = await fetch('/api/superadmin/usuarios', {
  199 |         method: 'POST',
  200 |         headers,
  201 |         body: JSON.stringify({ nombre: 'Escalada E2E', rol: 'SuperAdmin', pin: '258369' })
  202 |       });
  203 |       return { listStatus: listRes.status, hasSuperAdmin, postStatus: postRes.status };
  204 |     });
  205 |     expect(isolation.listStatus).toBe(200);
  206 |     expect(isolation.hasSuperAdmin).toBe(false);
  207 |     expect(isolation.postStatus).toBe(403);
  208 |   });
  209 | 
  210 |   test('2. Dashboard Administrativo: KPIs limpios y cambio de periodo (v117)', async () => {
  211 |     await expect(page.locator('#kpi-ventas-val')).toBeVisible({ timeout: 10000 });
  212 |     await expect(page.locator('#dash-top-employees')).toBeVisible({ timeout: 10000 });
  213 |     await expect(page.locator('#kpi-ordenes-val')).toHaveCount(0);
  214 |     await expect(page.locator('#kpi-ticket-val')).toHaveCount(0);
  215 |     await expect(page.locator('#dash-line-chart')).toHaveCount(0);
  216 |     await expect(page.locator('#dash-donut-chart')).toHaveCount(0);
  217 |     await expect(page.locator('#dash-top-products')).toHaveCount(0);
  218 | 
```