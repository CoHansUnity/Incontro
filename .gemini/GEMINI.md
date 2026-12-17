# Estándares de Ingeniería y Buenas Prácticas — Incontro POS

Toda nueva funcionalidad, corrección o refactorización en **Incontro** (`PanaderiaPOS.Api`, `PanaderiaPOS.PrintAgent`, `PanaderiaPOS_DB` y PWA Frontend) debe cumplir estrictamente estas reglas antes de considerarse terminada:

## 1. Arquitectura Frontend y Modularidad (`wwwroot/`)
- **Prohibido crear o engrosar monolitos:** No agregues lógica nueva extensa dentro de `wwwroot/js/ui/posView.js`. Extrae cada modal, tablero o flujo nuevo a su propio módulo ES dentro de `wwwroot/js/ui/pos/` (manteniendo cada archivo idealmente por debajo de 500–600 líneas).
- **Ciclo de vida limpio (cero fugas de memoria):** Todo `window.addEventListener` o `document.addEventListener` dentro de vistas debe recibir `{ signal: viewSignal }` de un `AbortController` de vista, y todo `setInterval` debe registrarse para limpiarse al desmontar/remontar.
- **PWA y Caché Offline (`sw.js`):** Si creas cualquier archivo `.js`, `.css` o `.html` nuevo en `wwwroot/`, agrégalo de inmediato a `APP_SHELL_ASSETS` en `wwwroot/sw.js` con su parámetro `?v=<N>`.
- **Versionado automatizado:** Nunca reemplaces versiones `?v=` manualmente. Ejecuta siempre `.\scripts\bump-version.ps1 -Version <N>` (preserva UTF-8 sin BOM y corre `node --check` sobre todos los `.js`).

## 2. Backend C#, Concurrencia e Impresión (`src/`)
- **Transacciones explícitas:** Toda operación que escriba o actualice más de una tabla o registro (cobros, liquidaciones, aperturas/cierres de turno, cortes, inventarios) debe ejecutarse dentro de una `SqlTransaction` explícita (`IsolationLevel.ReadCommitted`), pasando `tx` a todos los `SqlCommand` involucrados.
- **Consecutivos y Concurrencia Multi-Terminal:**
  - Nunca uses `SELECT MAX(...) + 1` ni `IsolationLevel.Serializable` para folios o consecutivos; usa `SEQUENCE` nativo en SQL Server (`NO CACHE`).
  - Toda entidad editable desde múltiples terminales (`pos.Folios` y futuras mesas/comandas) debe incluir y validar `[RowVersion]` en el `UPDATE`, devolviendo `HTTP 409 Conflict` (`code: "FOLIO_MODIFICADO"`) si `rowsAffected == 0`.
- **Idempotencia:** Toda operación crítica creada desde cliente (ventas, pagos, liquidaciones, apertura de turno) debe aceptar `ClientRequestId` (UUID) respaldado por índice único filtrado en BD para tolerar reintentos de red o doble clic.
- **Motor de Impresión Único (`TicketDocumentDto`):** Toda regla fiscal, cálculo de totales, descuentos, propinas, anticipos o leyenda legal debe calcularse **únicamente en C#** (`EscPosPayloadBuilder.cs`) dentro de `TicketDocumentDto`. Los renderizadores (`PrintAgent`, `ticketPreview.js`, `escposFallbackBuilder.js`) solo deben pintar ese contrato (dejando cálculo en JS exclusivamente como respaldo offline).
- **Observabilidad:** Prohibido usar bloques `catch { }` vacíos. Captura excepciones específicas con `ILogger` (`LogWarning` / `LogError`) incluyendo contexto (`FolioId`, `TurnoId`, `Nodo`), y maneja `OperationCanceledException` limpia al apagar `BackgroundService`.

## 3. Reglas Financieras Inviolables
- **Turno obligatorio:** Ningún cobro ni liquidación puede ejecutarse sin un turno `Abierto` en `pos.TurnosCaja` (garantizado por el índice único filtrado `UX_TurnosCaja_UnicoAbierto`).
- **Separación de pagos y facturación:**
  - Anticipos (`EsAnticipo = 1`) y liquidaciones (`EsAnticipo = 0`) se registran en `pos.FolioPagos` con su `FechaPago` real.
  - Los folios con `RequiereFactura = 1` se excluyen de la venta ordinaria en los Cortes X/Z y se reportan por separado.

## 4. Base de Datos y Zona Horaria (`PanaderiaPOS_DB`)
- **Migraciones idempotentes:** Todo cambio de esquema va en un script numerado en `database/` usando guardas `IF NOT EXISTS` / `IF OBJECT_ID(...) IS NULL` e incluyendo al final una sección comentada de `ROLLBACK`.
- **Cero SQL dinámico inseguro:** 100% de parámetros mediante `SqlParameter` tipados.
- **Zona horaria estándar:** Nunca uses desplazamientos fijos como `DATEADD(hour, -6, ...)`. Usa `AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)'` en SQL y `TimeZoneInfo` en C#.
- **Permisos de aplicación:** Recuerda que `IIS AppPool\PanaderiaPOSPool` opera con permisos mínimos (`db_datareader` / `db_datawriter`), por lo que el código de arranque de la API no debe ejecutar comandos DDL (`CREATE INDEX`, `ALTER TABLE`).

## 5. Resiliencia Offline (`syncQueue.js`)
- Toda operación offline debe encolarse respetando orden estricto de dependencias (`1° TurnoCaja -> 2° Cliente -> 3° Folio` y entidades padre antes que hijas) y manejar respuestas `HTTP 409` idempotentes sin bloquear la cola.

## 6. Seguridad y Protocolo de Despliegue (Nodo A / Nodo B)
- **Secretos fuera de Git:** Nunca escribas llaves JWT, `InternalKey` ni `TerminalPairingSecret` reales en `appsettings.json`. Las credenciales reales viven únicamente en `appsettings.Production.json` en Nodo A, Nodo B y `C:\Homepage\data\crm_internal.key`.
- **Checklist obligatorio de despliegue:**
  1. Ejecutar `.\scripts\bump-version.ps1 -Version <N>` y verificar `0` errores en `node --check`.
  2. Compilar toda la solución en `Release` con `0 Error(s)`.
  3. Hacer commit y `git push` a `origin` y `forgejo`.
  4. Pausar `\HotStandby_Watchdog` en Nodo B (`100.89.70.21`), publicar en Nodo A (`C:\inetpub\PanaderiaPOS\Api`), sincronizar por `robocopy` hacia Nodo B excluyendo `appsettings*.json` y `logs/`, y reactivar `\HotStandby_Watchdog`.
  5. Verificar en vivo `HTTP 200` en `/api/health`, `/sw.js` y `0` errores nuevos en el Visor de Eventos (`Application`).

## 7. Pruebas de Regresión E2E (Happy Paths)
- Tras cada cambio funcional nuevo o despliegue importante, ejecuta la suite automatizada de Playwright contra el servidor activo:
  ```powershell
  .\scripts\run-e2e-happy-paths.ps1 [-Suite all|pos|admin]
  ```
- Parámetro `-Suite`: `all` (por defecto, ejecuta POS y Admin), `pos` (`happy-paths.spec.mjs`) o `admin` (`admin-happy-paths.spec.mjs`).
- Esta suite valida de inicio a fin: autenticación por PIN, apertura de caja obligatoria, cobros en Mostrador (Efectivo/Tarjeta/Mixto), pedidos a Domicilio y liquidación en lote, Pasteles para Eventos con anticipo y liquidación, Facturación (`RequiereFactura`), Movimientos de Caja, cuadre matemático de Cortes X/Z y el ciclo completo del Panel Administrativo (segregación de roles, catálogo, clientes, reportes, usuarios y soporte).

## 8. Lecciones Aprendidas y Estándares Obligatorios de Calidad (UI, JS, Offline y SQL)
1. **Paginación y Scroll Interno en Tablas Administrativas:**
   - Toda tabla en vistas de Administración, SuperAdmin o Soporte debe usar el contenedor `.audit-folios-scroll` (`max-height: min(520px, 58vh)`, `thead th` fijo `sticky`) y la utilidad compartida `createTablePagination` (`wwwroot/js/utils/tablePagination.js`) con opciones `25`, `50` (por defecto), `100` y `Todos`.
   - Los buscadores de tablas deben ubicarse en una barra de filtros dedicada encima de la tabla (nunca dentro de formularios de captura) y las tarjetas KPI en rejilla horizontal compacta (`grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))`).
2. **Prevención de Temporal Dead Zone (TDZ) en JavaScript:**
   - En módulos grandes (`posView.js` y submódulos), declarar todas las constantes, mapas y funciones auxiliares **por encima** de las llamadas a fábricas (`createModifiersModal`, `createFoliosBoards`, `createCheckoutModal`, etc.).
   - Además de `node --check`, ejecutar una prueba de arranque de `renderPosView` en Node ante cualquier refactorización de orden de variables.
3. **Frontera del Modo Offline (`OFF-*` y `syncOutbox`):**
   - El respaldo offline (`saveOfflineFolio` + `syncQueue.enqueue`) solo debe dispararse ante fallos de conectividad (`status === 0` / `!navigator.onLine`) o errores de servidor (`status >= 500`).
   - Respuestas `HTTP 400–499` (errores de validación o conflicto) deben mostrarse directamente al usuario sin crear tickets `OFF-*` ni encolar peticiones inválidas.
4. **Limpieza de Estado en Operaciones en Lote:**
   - Toda acción masiva (liquidación o cancelación en lote) debe limpiar el estado de selección (`Set.clear()`), ocultar barras flotantes al terminar y respaldarse en backend con validación transaccional que devuelva `HTTP 409` si algún folio ya fue liquidado.
5. **Esquemas SQL Explícitos y Restricciones `CHECK`:**
   - Calificar siempre los esquemas reales en SQL (`[admin].[Usuarios]`, `[pos].[Folios]`, `[pos].[TurnosCaja]`); nunca asumir `[pos].[Usuarios]`.
   - Al agregar nuevos métodos de pago (`Mixto`, combinaciones `X / Y`) o estados operativos, verificar y migrar mediante script numerado en `database/` cualquier restricción `CHECK` afectada.
6. **Segregación de Roles (`Admin` vs `SuperAdmin`):**
   - Toda vista o endpoint de gestión de usuarios disponible para `Admin` debe excluir registros con `Rol = 'SuperAdmin'` y devolver `HTTP 403 Forbidden` si se intenta consultar, crear o alterar un `SuperAdmin`.
7. **Sincronía del Service Worker (`wwwroot/sw.js`):**
   - Cada nuevo archivo `.js` o `.css` agregado en `wwwroot/` debe añadirse inmediatamente a la lista de precaché de `wwwroot/sw.js` con `?v=XX` antes de ejecutar `.\scripts\bump-version.ps1`.
8. **Validación E2E tras Cambios Funcionales:**
   - Ejecutar `.\scripts\run-e2e-happy-paths.ps1` después de cambios en flujos críticos de caja o cortes para confirmar `8/8` módulos en `PASS` y `0` errores en consola y Visor de Eventos.

### Buenas Prácticas de Arquitectura y Modularidad
1. **Separación estricta por responsabilidad:** Mantener cada capa y lenguaje aislado (`.sql` en `database/`, `.cs` separados en `Endpoints/`, `Services/` y `Models/`, vistas `.html` puras en `wwwroot/views/`, estilos `.css` en `wwwroot/css/` y lógica `.js` dividida en `api/`, `services/`, `utils/` y `ui/<dominio>/`), evitando mezclar lógica de negocio en endpoints, HTML o JS inline.
2. **Tope objetivo de ≤ 1,000 líneas por archivo:**
   - Todo archivo nuevo (`.cs`, `.js`, `.css`, `.html`, `.spec.mjs`) debe nacer enfocado en una sola responsabilidad y mantenerse por debajo de **1,000 líneas**.
   - Si un archivo existente ya supera las 1,000 líneas, **no seguir agregando módulos nuevos dentro de él**: extraer la nueva funcionalidad a un archivo independiente del dominio correspondiente y solo conectar el enlace mínimo.
   - Si un archivo se acerca a 850–1,000 líneas al agregar cambios, planear su división por sub-responsabilidad en lugar de dejarlo crecer.
3. **Continuidad offline y paridad de impresión:**
   - Registrar siempre todo `.js`, `.css` o `.html` nuevo en `wwwroot/sw.js`.
   - Cualquier cambio de formato en `Services/EscPosPayloadBuilder.cs` debe revisarse para mantener paridad con `wwwroot/js/services/escposFallbackBuilder.js`.
4. **Lista de vigilancia (deuda técnica documentada — refactorizar gradualmente post-arranque, sin refactorizaciones masivas previas a `Folio #1`):**
   - `wwwroot/js/ui/posView.js` (> 4,515 líneas)
   - `Services/FolioService.cs` (> 2,445 líneas)
   - `wwwroot/css/pos.css` (> 2,385 líneas)
   - `wwwroot/views/pos.html` (> 1,245 líneas)
   - `tests/e2e/happy-paths.spec.mjs` (> 1,235 líneas)
   - En observación (cerca del umbral): `Services/EscPosPayloadBuilder.cs` (> 845 líneas) y `wwwroot/js/ui/cortesView.js` (> 890 líneas).
