# Reporte de Pruebas E2E (Happy Paths) — Incontro POS v100

- **Fecha de ejecución:** 2026-12-12 08:56 (Hora Local México)
- **Entorno probado:** `http://100.127.7.44:5150` (`NODO-A (Principal)`)
- **Base de datos:** `PanaderiaPOS_DB`
- **Versión App Shell:** `panaderia-pos-shell-v100` (`f7d2157`)
- **Resultado global:** **PASS (`9/9` pruebas aprobadas en `40.9s`)**
- **Errores en consola / `pageerror` / HTTP inesperados:** `0`
- **Errores en Visor de Eventos (`Application`, últimos 3 min):** `0`

## Resumen de Módulos Validados

| # | Flujo / Módulo | Estado | Evidencia / Validaciones |
| :--- | :--- | :---: | :--- |
| 1 | Autenticación en terminal vinculada y arranque de catálogo | **PASS** | Inicio de sesión remoto/PIN, carga de `#pos-product-grid` sin errores (`2.8s`). |
| 2 | Apertura de turno y arqueo inicial obligatorio (`$1,000.00`) | **PASS** | Modal `#caja-apertura-modal` ineludible (`Escape` bloqueado, botón cerrar oculto), captura de denominaciones (`0.97s`). |
| 3 | Ventas en Mostrador (Efectivo, Tarjeta, Mixto) y `TicketDocumentDto` | **PASS** | Cálculo de cambio, pago mixto (`Efectivo` + `Tarjeta`) y vista previa térmica (`10.3s`). |
| 4 | Domicilio (*En Ruta*): 2 pendientes, liquidación individual y en lote | **PASS** | Liquidación individual y masiva con limpieza de selección (`10.8s`). |
| 5 | Pasteles para Eventos: anticipo (`$200.00`) y liquidación (`$300.00`) | **PASS** | Registro de pedido especial con anticipo y liquidación total de saldo (`3.5s`). |
| 6 | Facturación (`RequiereFactura`): separación y tablero *Facturas Pendientes* | **PASS** | Exclusión de venta ordinaria en Corte X/Z y listado en `#pos-facturas-list` (`4.2s`). |
| 7 | Movimientos de Caja: Entrada (`$100.00`) y Salida (`$40.00`) | **PASS** | Registro y reflejo inmediato en `#caja-mov-tbody` (`1.9s`). |
| 8 | Corte X y Corte Z: cuadre matemático y cierre de turno | **PASS** | `FondoInicial: $1000.00`, `+Entradas: $100.00`, `-Salidas: $40.00`, `EfectivoEsperado: $1670.00`, `Facturación descontada: -$30.00`; Corte X y Corte Z `HTTP 201` y reapertura obligatoria (`1.7s`). |
| 9 | Validación administrativa: paginación, aislamiento `SuperAdmin` y diagnóstico HA | **PASS** | `#tab-admin-movimientos` oculto; paginación (`50` por defecto) en Reportes; `#au-rol` sin `SuperAdmin` y `GET`/`POST` con rol `Administrador` excluyendo `SuperAdmin` y devolviendo `HTTP 403`; `#btn-sa-refresh-ha` actualiza `GET /api/health` (`200 OK`) y `#ha-last-checked` (`2.4s`). |

## Limpieza Post-Ejecución
- La terminal temporal `E2E-Playwright-Runner` fue revocada y eliminada automáticamente al concluir la suite, manteniendo limpio el padrón de *Dispositivos Autorizados* (15 terminales reales/históricas).
