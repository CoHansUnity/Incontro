# Reporte de Pruebas E2E (Happy Paths) — Incontro `v96`

**Fecha:** 2026-12-12  
**Entorno:** `http://100.127.7.44:5150` (`NODO-A (Principal)` / `PanaderiaPOS_DB`, sincronizado a `NODO-B`)  
**Suite:** [happy-paths.spec.mjs](file:///C:/Users/Administrator/Documents/Incontro/tests/e2e/happy-paths.spec.mjs) | Orquestador: [run-e2e-happy-paths.ps1](file:///C:/Users/Administrator/Documents/Incontro/scripts/run-e2e-happy-paths.ps1)

---

## 1. Resumen Ejecutivo (`8 / 8 PASS`)

| # | Flujo / Módulo Validado | Estado | Duración |
|---|---|---|---:|
| 1 | Autenticación en terminal vinculada y arranque de catálogo | **PASS** | 2,900 ms |
| 2 | Apertura de turno y arqueo inicial obligatorio (`$1,000.00`) | **PASS** | 994 ms |
| 3 | Ventas Mostrador (Efectivo, Tarjeta, **Pago Mixto**) + `TicketDocumentDto` | **PASS** | 10,700 ms |
| 4 | Domicilio (`En Ruta`): 2 pendientes, 1 individual + 1 lote (`v95`) | **PASS** | 10,400 ms |
| 5 | **Pasteles para Eventos** (`$500.00`, anticipo `$200.00` + liquidación `$300.00`) | **PASS** | 2,900 ms |
| 6 | Facturación (`RequiereFactura`) y tablero *Facturas Pendientes* | **PASS** | 5,000 ms |
| 7 | Movimientos de Caja (`+$100.00` Entrada / `-$40.00` Salida) | **PASS** | 2,400 ms |
| 8 | Corte X, Corte Z, cuadre matemático exacto y reapertura obligatoria | **PASS** | 1,500 ms |

- **Errores de consola (`console.error` / `pageerror`):** `0`
- **Errores HTTP `4xx` / `5xx` (incluyendo `/api/folios/{id}/escpos`):** `0`
- **Errores nuevos en Visor de Eventos (`Application`):** `0`

---

## 2. Evidencia de Cuadre Financiero (Corte X y Corte Z)

Rango validado en la corrida `v96`: **Folios `#107` a `#113`** (`7` folios pagados, turno `Id = 25`):

| Concepto | Monto | Detalle |
|---|---:|---|
| **Fondo Inicial** | `$1,000.00` | Apertura por denominaciones (`2 × $500`) |
| **Ventas Efectivo (ordinario)** | `$610.00` | Mostrador `#107` (`$30`) + Mixto `#109` (`$20`) + Domicilio `#110`/`#111` (`$60`) + Pastel `#112` (`$200` ant. + `$300` liq.) |
| **Ventas Tarjeta (ordinario)** | `$45.00` | Mostrador `#108` (`$30`) + Mixto `#109` (`$15`) |
| **Ventas Transferencia** | `$0.00` | — |
| **Facturación descontada** | `-$30.00` | Folio `#113` (`RequiereFactura = 1`) excluido de venta ordinaria |
| **Entradas / Salidas de Caja** | `+$100.00` / `-$40.00` | `Fondo adicional E2E` / `Compra hielo E2E` |
| **Efectivo Esperado / Fondo Contado** | **`$1,670.00`** | `$1,000.00 + $610.00 + $100.00 - $40.00 = $1,670.00` (**Cuadre exacto**) |

---

## 3. Correcciones Desplegadas en `v96`

1. **Pago Mixto y manejo estricto de `HTTP 400`:**
   - [FolioService.cs](file:///C:/Users/Administrator/Documents/Incontro/src/PanaderiaPOS.Api/Services/FolioService.cs) acepta `req.Pagos` (`>= 2`), normaliza a `"Mixto"` y [12_fix_check_constraint_metodo_pago_mixto.sql](file:///C:/Users/Administrator/Documents/Incontro/database/12_fix_check_constraint_metodo_pago_mixto.sql) amplía `CK_pos_Folios_MetodoPago` en `PanaderiaPOS_DB`.
   - [posView.js](file:///C:/Users/Administrator/Documents/Incontro/src/PanaderiaPOS.Api/wwwroot/js/ui/posView.js) envía `metodoPago: "Mixto"` y evita guardar tickets `OFF-*` ante errores `HTTP 400`–`499` de validación.
2. **Pasteles para Eventos (`DetallesPastelJson`):**
   - [pastelEventoModal.js](file:///C:/Users/Administrator/Documents/Incontro/src/PanaderiaPOS.Api/wwwroot/js/ui/pos/pastelEventoModal.js) serializa `detallesPastelJson` y [FolioService.cs](file:///C:/Users/Administrator/Documents/Incontro/src/PanaderiaPOS.Api/Services/FolioService.cs) genera respaldo JSON desde `req.Detalles` cuando `PasteleriaEspecial` llegue sin él.
3. **`GET /api/folios/{id}/escpos`:**
   - [ImpresoraService.cs](file:///C:/Users/Administrator/Documents/Incontro/src/PanaderiaPOS.Api/Services/ImpresoraService.cs#L136) corrigió `LEFT JOIN [admin].[Usuarios]`.
