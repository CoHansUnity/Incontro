# Reporte de Pruebas E2E (Happy Paths) — Incontro `v95`

**Fecha:** 2026-12-12  
**Entorno:** `http://100.127.7.44:5150` (`NODO-A (Principal)` / `PanaderiaPOS_DB`)  
**Suite:** [happy-paths.spec.mjs](file:///C:/Users/Administrator/Documents/Incontro/tests/e2e/happy-paths.spec.mjs) | Orquestador: [run-e2e-happy-paths.ps1](file:///C:/Users/Administrator/Documents/Incontro/scripts/run-e2e-happy-paths.ps1)

---

## 1. Resumen Ejecutivo

| # | Flujo / Módulo Validado | Estado Real | Duración | Observación |
|---|---|---|---:|---|
| 1 | Autenticación y arranque de catálogo | **PASS** | 2,506 ms | Terminal vinculada y carga completa de catálogo |
| 2 | Apertura de turno y arqueo inicial (`$1,000.00`) | **PASS** | 960 ms | Bloqueo `Escape` verificado y apertura con denominaciones |
| 3 | Ventas Mostrador (Efectivo, Tarjeta, Mixto) + `TicketDocumentDto` | **FAIL (parcial)** | 11,042 ms | Efectivo y Tarjeta **PASS** (`TicketDocumentDto` OK); **Pago Mixto FAIL (`HTTP 400`)** |
| 4 | Domicilio (`En Ruta`) y liquidación en lote (`v95`) | **PASS** | 12,034 ms | 2 pendientes creados, 1 individual + 1 lote; barra oculta y modal cerrado |
| 5 | Pasteles para Eventos (`Pedidos`) y anticipos | **FAIL** | 1,006 ms | **`HTTP 400`** al guardar pedido de pastel para evento |
| 6 | Facturación (`RequiereFactura`) | **PASS** | 7,228 ms | Listado en *Facturas Pendientes* y descontado (`-$30.00`) en Corte |
| 7 | Movimientos de Caja (`+$100.00` / `-$40.00`) | **PASS** | 2,081 ms | Tabla actualizada y reflejado en efectivo esperado |
| 8 | Corte X (`#23`), Corte Z (`#24`) y reapertura obligatoria | **PASS funcional / FAIL global** | 1,646 ms | Cuadre exacto y cierre de turno **PASS**; `afterAll` reportó los 3 bugs de red abajo |

**Resultado Global:** **5 flujos completos PASS · 2 flujos funcionales FAIL (`Pago Mixto` y `Pasteles para Eventos`) + 1 bug transversal `HTTP 500` en `/api/folios/{id}/escpos`**.

---

## 2. Evidencia de Cuadre Financiero (Corte X `#23` y Corte Z `#24`)

Durante la ejecución controlada se generó el **Corte X `#23`** y el **Corte Z `#24`** (rango de folios `#89` a `#93`, `5` folios pagados):

| Concepto | Monto | Detalle |
|---|---:|---|
| **Fondo Inicial** | `$1,000.00` | Apertura por denominaciones (`2 × $500`) |
| **Ventas Efectivo (ordinario)** | `$90.00` | Mostrador `#89` (`$30.00`) + Domicilio `#91` (`$30.00`) + Domicilio `#92` (`$30.00`) |
| **Ventas Tarjeta (ordinario)** | `$30.00` | Mostrador `#90` (`$30.00`) |
| **Ventas Transferencia** | `$0.00` | — |
| **Facturación descontada** | `-$30.00` | Folio `#93` (`Mostrador`, `RequiereFactura = 1`) excluido de venta ordinaria |
| **Entradas de Caja** | `+$100.00` | `Fondo adicional E2E` |
| **Salidas de Caja** | `-$40.00` | `Compra hielo E2E` |
| **Efectivo Esperado / Fondo Contado** | **`$1,150.00`** | `$1,000.00 + $90.00 + $100.00 - $40.00 = $1,150.00` (**Cuadre exacto**) |

---

## 3. Causa Raíz de Fallos Detectados en `v95`

1. **[FAIL — Test 3c] Pago Mixto en Caja devuelve `HTTP 400 {"message":"MetodoPago inválido."}`:**
   - **Causa raíz:** `posView.js` (`#L3205`) envía `metodoPago: "Efectivo / Tarjeta"` junto con `pagos: [...]`, pero `FolioService.cs` (`#L42-L43`) valida `ValidMetodosPago.Contains(req.MetodoPago)` antes de procesar `req.Pagos` (`#L101`), rechazando cualquier etiqueta combinada `"X / Y"`.
2. **[FAIL — Test 5] Pasteles para Eventos devuelve `HTTP 400 {"message":"Las características del pastel son obligatorias para Pastelería Especial."}`:**
   - **Causa raíz:** `pastelEventoModal.js` (`#L541`) envía `casoOperativo: 'PasteleriaEspecial'` sin incluir `detallesPastelJson`, mientras `FolioService.cs` (`#L62`) exige `DetallesPastelJson` para ese `casoOperativo`.
3. **[HTTP 500 Transversal] `GET /api/folios/{id}/escpos` falla en todos los folios (`#114`–`#118`):**
   - **Causa raíz:** `ImpresoraService.cs` (`#L136`) ejecuta `LEFT JOIN [pos].[Usuarios] u ON u.[Id] = f.[CajeraId]` en lugar de `[admin].[Usuarios]`, lanzando `SqlException: Invalid object name 'pos.Usuarios'`.
