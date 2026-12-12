# Reporte de Pruebas E2E Administrativas — Incontro POS v100

- **Fecha de ejecución:** 2026-12-12 09:04 (Hora Local México)
- **Comando ejecutado:** `.\scripts\run-e2e-happy-paths.ps1 -Suite admin`
- **Entorno probado:** `http://100.127.7.44:5150` (`NODO-A (Principal)`)
- **Base de datos:** `PanaderiaPOS_DB`
- **Versión App Shell:** `panaderia-pos-shell-v100`
- **Resultado global:** **PASS (`7/7` flujos administrativos aprobados en `11.1s`)**
- **Errores en consola / `pageerror` / HTTP inesperados durante la corrida final:** `0`
- **Errores en Visor de Eventos (`Application`) durante la corrida final:** `0`

## Hallazgo Real Detectado y Corregido Durante la Ejecución
- **Bug detectado:** `POST /api/soporte/tickets` devolvió `HTTP 500` al intentar insertar `Estado = 'Pendiente'` porque la restricción `CK_admin_TicketsSoporte_Estado` en `[admin].[TicketsSoporte]` solo permitía `('Abierto', 'EnRevision', 'Resuelto')`.
- **Corrección aplicada (solo BD, sin modificar código ni redesplegar IIS):** Se creó y ejecutó el script idempotente [13_fix_tickets_soporte_estado_check.sql](file:///C:/Users/Administrator/Documents/Incontro/database/13_fix_tickets_soporte_estado_check.sql) ampliando `CK_admin_TicketsSoporte_Estado` a `('Abierto', 'EnRevision', 'Resuelto', 'Pendiente', 'Vista', 'Evaluada')`.

## Resumen de Flujos Validados (`tests/e2e/admin-happy-paths.spec.mjs`)

| # | Flujo / Módulo | Estado | Validaciones Verificadas |
| :-: | :--- | :---: | :--- |
| 1 | **Segregación de Roles y Acceso** | **PASS** | `Cajera` no ve `#nav-admin` y recibe `HTTP 403` en `GET /api/admin/dashboard`. `Administrador` temporal entra a `#admin-panel-dashboard`, ve `#tab-admin-movimientos` oculto, no recibe cuentas `SuperAdmin` en `GET /api/superadmin/usuarios` y recibe `HTTP 403` al intentar crear `SuperAdmin` (`1.4s`). |
| 2 | **Dashboard Administrativo** | **PASS** | `#kpi-ordenes-val`, `#kpi-ticket-val`, `#dash-line-chart svg`, `#dash-donut-chart svg` y cambio de periodo a `semana` con `HTTP 200` (`169ms`). |
| 3 | **Catálogo y Precios** | **PASS** | `#catalog-table-wrap` con `.audit-folios-scroll`, selector `25/50/100/Todos` (`50` por defecto), alta de `E2E ADMIN PROD` (`$55.00`), búsqueda, modal `#price-history-modal`, presencia en `/api/catalogo/sync` y baja (`activo: false`) (`835ms`). |
| 4 | **Directorio de Clientes** | **PASS** | `#admin-clientes-search` ubicado en `.clientes-filter-bar` fuera de `#admin-cliente-form`, alta de `Cliente Admin E2E` (teléfono 10 dígitos + RFC), filtro en tiempo real por nombre/teléfono/RFC, edición y desactivación (`908ms`). |
| 5 | **Cortes e Historial y Reportes Administrativos** | **PASS** | Doble `.audit-folios-scroll` y `.audit-pagination-bar` (`50` por defecto) en ambas vistas, `.dash-kpi-grid`, reinicio a `Página 1` al filtrar, exclusión de `Mostrador` inmediato en `/api/reportes/pedidos-produccion` y descarga `.xlsx` `HTTP 200` en `/api/reportes/excel-administrativo` (`1.0s`). |
| 6 | **Usuarios y Cajeras** | **PASS** | `#au-rol` limitado a `['Cajera', 'Administrador']`, sin filas `SuperAdmin` en `#admin-users-tbody`, alta de `Cajera Admin E2E`, edición de nombre, cambio de PIN (`PATCH .../pin`) y desactivación (`PATCH .../estado`) (`1.8s`). |
| 7 | **Sistema y Soporte (`Terminales`, `Impresoras`, `Soporte`, `HA`)** | **PASS** | Scroll y paginación en Terminales y Soporte, guardado en Impresoras Térmicas, creación (`HTTP 201`) y búsqueda de `Ticket E2E Admin v100`, y botón `#btn-sa-refresh-ha` actualizando `#ha-nodoa-status` (`200 OK`) y `#ha-last-checked` (`2.0s`). |

## Limpieza Post-Ejecución
- `afterAll` desactivó el producto y cliente temporales y eliminó las cuentas temporales (`Admin E2E Temporal` y `Cajera Admin E2E`).
- `run-e2e-happy-paths.ps1` revocó/eliminó la terminal temporal `E2E-Playwright-Runner` y eliminó el ticket temporal de `[admin].[TicketsSoporte]`.
