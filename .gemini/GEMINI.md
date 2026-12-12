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
  .\scripts\run-e2e-happy-paths.ps1
  ```
- Esta suite valida de inicio a fin: autenticación por PIN, apertura de caja obligatoria, cobros en Mostrador (Efectivo/Tarjeta/Mixto), pedidos a Domicilio y liquidación en lote, Pasteles para Eventos con anticipo y liquidación, Facturación (`RequiereFactura`), Movimientos de Caja y cuadre matemático de Cortes X/Z.
