# Auditoría de Salud Técnica — Incontro (`v92`)

**Fecha:** 2026-12-11  
**Alcance:** Inspección independiente en modo solo lectura sobre código fuente (`C:\Users\Administrator\Documents\Incontro`), base de datos `PanaderiaPOS_DB`, servicios IIS (`PanaderiaPOS`, `PanaderiaPOS_PrintAgent`), logs y esquema de Alta Disponibilidad (Nodo A `100.127.7.44` / Nodo B `100.89.70.21`).

---

## 1. Diagnóstico Ejecutivo

| Dimensión | Calificación | Estado |
|---|---:|---|
| 1. Integridad Estructural y Contratos entre Capas | **6.5 / 10** | Funcional en línea; precaché offline de `sw.js` roto para módulos POS |
| 2. Complejidad Remanente y Mantenibilidad | **6.5 / 10** | Monolitos aún grandes (`posView.js`, `pos.css`, `FolioService.cs`) |
| 3. Integridad Financiera, Concurrencia y Offline | **8.5 / 10** | Datos financieros consistentes; falta adopción de `RowVersion` en UI |
| 4. Base de Datos (`PanaderiaPOS_DB`) | **7.5 / 10** | Esquema sano, pero `SchemaMigrationService` falla 60s en cada arranque |
| 5. Infraestructura, HA, Seguridad y Logs | **7.0 / 10** | HA y backups activos; secretos en `appsettings.json` y `DryRun: true` en PrintAgent |
| **Promedio Global** | **7.2 / 10** | **Apto para operar en línea con atención prioritaria a 3 hallazgos** |

**Veredicto sobre estabilidad en producción:**  
La operación **en línea** de venta, caja, cortes y replicación hacia Nodo B es estable y financieramente íntegra (`GET /api/health` responde `200 OK`, `FoliosPagadosSinFolioPagos = 0`, `FolioPagosHuerfanos = 0`, Log Shipping cada 1 min activo). Sin embargo, el sistema presenta **un defecto crítico para operación offline** (`sw.js` corrupto sin precachear `/js/ui/pos/*.js`) y **dos defectos altos** que degradan el arranque de IIS (60s de reintentos SQL fallidos en `SchemaMigrationService`) y la seguridad de configuración (secretos en `appsettings.json` del repositorio).

---

## 2. Hallazgos Ordenados por Severidad

### CRÍTICO

#### C-01. `sw.js` corrupto (`'=92'` / `'=91'`) y sin precaché de los módulos `/js/ui/pos/*.js`
- **Evidencia:**
  - `src\PanaderiaPOS.Api\wwwroot\sw.js` líneas `42–51` (y confirmado en vivo en `http://100.127.7.44:5150/sw.js`): `APP_SHELL_ASSETS` contiene 10 entradas inválidas (`'=92'` ×5 y `'=91'` ×5) en lugar de los 5 módulos ES extraídos en `wwwroot\js\ui\pos\`:
    - `/js/ui/pos/cajaTurnoManager.js?v=92`
    - `/js/ui/pos/checkoutModal.js?v=92`
    - `/js/ui/pos/foliosBoards.js?v=92`
    - `/js/ui/pos/modifiersModal.js?v=92`
    - `/js/ui/pos/pastelEventoModal.js?v=92`
  - Además, `GET http://100.127.7.44:5150/=92` devuelve HTTP `200` por el `MapFallbackToFile("index.html", staticFileOptions)` en `Program.cs:199`, por lo que `cache.addAll` guarda el HTML bajo `/=92` y `/=91` sin detectar el error.
- **Impacto operativo:** Si una tableta o navegador limpia caché o no había cargado previamente los 5 submódulos de `posView.js`, el arranque en modo sin conexión fallará al intentar importar los módulos ES de caja.

---

### ALTO

#### A-01. `SchemaMigrationService` falla 12 veces (60s) en cada arranque de IIS y bloquea `UserSeedService`
- **Evidencia:**
  - Windows Application Event Log (`12/11/2026 23:08:08`, `23:19:48`, `23:28:34`, Provider `.NET Runtime`, EventId `0`):  
    `No se pudo inicializar/migrar la base de datos tras 12 intentos (60s). El host continuará activo sin abortar w3wp.exe. Exception: Microsoft.Data.SqlClient.SqlException (0x80131904): Cannot find the object "pos.Folios" because it does not exist or you do not have permissions.`
  - `src\PanaderiaPOS.Api\Services\SchemaMigrationService.cs:51–52` verifica `IF NOT EXISTS (... IX_Folios_NumeroFolioConsecutivo ...)` e intenta ejecutar `CREATE NONCLUSTERED INDEX [IX_Folios_NumeroFolioConsecutivo] ON [pos].[Folios]`.
  - Ese índice redundante ya no existe en `PanaderiaPOS_DB` (existe `UQ_pos_Folios_NumeroFolioConsecutivo`), y `IIS AppPool\PanaderiaPOSPool` solo posee roles `db_datareader` y `db_datawriter` (sin permisos DDL/ALTER).
  - En `src\PanaderiaPOS.Api\Program.cs:102–131`, `UserSeedService.EnsureDefaultUsersAsync()` (línea `112`) queda dentro del mismo `try` después de `EnsureSchemaUpgradesAsync()`, por lo que nunca llega a ejecutarse.
- **Impacto operativo:** Cada reciclaje del AppPool `PanaderiaPOSPool` tarda **60 segundos adicionales** en inicializar por reintentos SQL inútiles y genera ruido continuo en el visor de eventos.

#### A-02. Secretos en texto plano dentro de `appsettings.json` versionado en Git
- **Evidencia:**
  - `src\PanaderiaPOS.Api\appsettings.json` contiene `HubNegocio.InternalKey` (`4e4fa25aa3f2ef8255703d9a401d32dd7a51347129a013fe96288b6a2285a670`, idéntico al desplegado en `C:\inetpub\PanaderiaPOS\Api\appsettings.Production.json`) y `Security.TerminalPairingSecret` (`IncontroPair#2026!9K7mX4pQ2wZ8`).
- **Impacto operativo:** Exposición de credenciales internas de sincronización y vinculación en el historial del repositorio (`origin` y `forgejo`).

#### A-03. Concurrencia optimista (`RowVersion`) implementada en backend pero sin uso en frontend
- **Evidencia:**
  - `src\PanaderiaPOS.Api\Models\FolioModels.cs:99,208,259` y `src\PanaderiaPOS.Api\Services\FolioService.cs:965–996,1737,1799` exponen y validan `RowVersion` (`WHERE ... AND (@RowVersion IS NULL OR [RowVersion] = @RowVersion)`).
  - Búsqueda completa en `src\PanaderiaPOS.Api\wwwroot\js\**\*.js` por `RowVersion|rowVersion`: **0 coincidencias**.
- **Impacto operativo:** En escenarios multi-tableta, dos terminales pueden sobrescribir cambios sobre un mismo folio sin recibir rechazo de conflicto (`@RowVersion` llega siempre `NULL`).

---

### MEDIO

#### M-01. Adopción parcial de `TicketDocumentDto` en los renderizadores cliente
- **Evidencia:**
  - `src\PanaderiaPOS.Api\wwwroot\js\utils\ticketPreview.js:133–134` extrae `totalEnLetras` y `pieLegal` desde `ticketDocument`, pero no los utiliza al construir la vista previa.
  - `src\PanaderiaPOS.Api\wwwroot\js\services\escposFallbackBuilder.js:116` solo consulta `folio?.ticketDocument?.pagos`, manteniendo formateo paralelo en JS.
- **Impacto operativo:** Riesgo de divergencia futura entre lo calculado en C# (`EscPosPayloadBuilder.cs`, `EscPosTicketBuilder.cs`) y la vista previa/fallback en navegador.

#### M-02. `HubNegocioSyncService` genera `TaskCanceledException` (`StopHost`) en apagados rápidos
- **Evidencia:**
  - Event Log (`12/11/2026 23:07:58`, EventId `9` y `10`): `System.Threading.Tasks.TaskCanceledException` en `HubNegocioSyncService.ExecuteAsync` línea `47` (`await Task.Delay(TimeSpan.FromSeconds(8), stoppingToken);`).
  - `src\PanaderiaPOS.Api\Services\HubNegocioSyncService.cs:47` está fuera del bloque `try { ... } catch (OperationCanceledException)` (que inicia en línea `51`).
- **Impacto operativo:** Detención abrupta con errores falsos en Event Log cuando IIS recicla dentro de los primeros 8 segundos de vida del proceso.

#### M-03. Monolitos remanentes en UI, CSS y servicio de folios
- **Evidencia:** Conteo de líneas actual:
  - `src\PanaderiaPOS.Api\wwwroot\js\ui\posView.js`: **4,757 líneas**
  - `src\PanaderiaPOS.Api\wwwroot\css\pos.css`: **2,909 líneas**
  - `src\PanaderiaPOS.Api\Services\FolioService.cs`: **1,926 líneas**
  - `src\PanaderiaPOS.Api\wwwroot\views\pos.html`: **1,366 líneas**
- **Impacto operativo:** Mayor costo de mantenimiento y riesgo de regresiones al agregar nuevas vistas (como mesas o cuentas abiertas).

#### M-04. Mezcla de hora local y UTC en columnas de base de datos
- **Evidencia:**
  - `FolioService.cs:292,316,689,805` usa `GETUTCDATE()` para `FechaLiquidacion` y `FolioPagos.FechaPago`, mientras `FolioService.cs:2084` y `CorteService.cs:502` usan `DateTime.Now` para `FechaCreacion` y `CortesCaja.FechaCorte`. `CorteService.cs:398–406` compensa con `AT TIME ZONE 'UTC' AT TIME ZONE 'Central Standard Time (Mexico)'`.
- **Impacto operativo:** Complejidad adicional en consultas y riesgo de desfase en reportes si cambia la configuración horaria o se añaden nuevas consultas sin conversión explícita.

#### M-05. `PanaderiaPOS_PrintAgent` en `DryRun: true` y tarea `Incontro_Guardia_Arranque_NodoA` deshabilitada
- **Evidencia:**
  - `C:\inetpub\PanaderiaPOS\PrintAgent\appsettings.json`: `"DryRun": true` (`IpAddress: "192.168.100.200"`, `Port: 9100`).
  - `Get-ScheduledTask` en Nodo A: `Incontro_Guardia_Arranque_NodoA` en estado `Disabled`.
- **Impacto operativo:** Mientras `DryRun` siga en `true`, el PrintAgent de Nodo A escribe archivos en `tickets/` en lugar de enviar bytes ESC/POS por TCP a la impresora.

---

### BAJO

#### B-01. Listeners en `window`/`document` sin `AbortSignal` en `posView.js`
- **Evidencia:** `src\PanaderiaPOS.Api\wwwroot\js\ui\posView.js` líneas `204, 1788, 1797, 2530` vs. línea `1765` que sí usa `{ passive: true, signal: viewSignal }`.
- **Impacto operativo:** Acumulación menor de listeners si un usuario `SuperAdmin` alterna repetidamente entre vistas sin recargar la página.

#### B-02. Bloques `catch {}` vacíos en almacenamiento local JS
- **Evidencia:** `syncQueue.js:75`, `terminalStorage.js:83,89,104`, `cajaTurnoManager.js:172`, `cortesView.js:599`.
- **Impacto operativo:** Ocultan fallos de cuota o modo privado en `localStorage`, aunque sin afectar flujo principal.

---

## 3. Verificación Positiva (Controles Sanos en `v92`)

- **Integridad de BD (`PanaderiaPOS_DB`):** `TurnosAbiertos = 1`, `UX_TurnosCaja_UnicoAbierto` activo, secuencia `SeqNumeroFolioConsecutivo` en `40` (`is_cached = 0`), `FoliosPagadosSinFolioPagos = 0`, `FolioPagosHuerfanos = 0`.
- **Autorización de Endpoints:** Todos los grupos y rutas en `Endpoints\*.cs` (`AdminEndpoints`, `ClientesEndpoints`, `UsuariosEndpoints`, `FolioEndpoints`, `CorteEndpoints`, etc.) cuentan con `.RequireAuthorization(...)` acorde a su rol (salvo `AllowAnonymous` esperados en auth/health).
- **Alta Disponibilidad y Respaldos:**
  - Nodo A `GET /api/health` responde `200 OK` (`dbSizeMb: 80.00`, `diskFreeGb: 341.49`, `totalFolios: 39`).
  - `msdb.dbo.backupset` confirma respaldos Full `COPY_ONLY` diarios a las `03:00 AM` (`10` y `11` de dic) y respaldos de Log (`L`) cada minuto.
  - Nodo B (`100.89.70.21`) muestra `HotStandby_ApplyLogs`, `HotStandby_ApplyKookaySync` y `HotStandby_Watchdog` en estado `Ready`, y `standby.log` confirma aplicación continua de `.trn` para `PanaderiaPOS_DB` y `kookayBD`.
- **Cola Offline:** `syncQueue.js:49–60` ordena dependencias estrictamente (`TurnoCaja -> Cliente -> Folio`).

---

## 4. Recomendaciones Priorizadas

### Atención Inmediata (Pre-operación offline / estabilidad)
1. **Reparar `sw.js` y `scripts/bump-version.ps1`:** Reemplazar las líneas `42–51` (`'=92'` / `'=91'`) en `wwwroot/sw.js` por las rutas reales `/js/ui/pos/*.js?v=93`, corregir la regla de reemplazo en `bump-version.ps1` y verificar que ningún entry en `APP_SHELL_ASSETS` sea relativo inválido.
2. **Eliminar la recreación DDL de `IX_Folios_NumeroFolioConsecutivo` en `SchemaMigrationService.cs:51–52`** (o mover las migraciones fuera del arranque de `PanaderiaPOSPool` / consultar `UQ_pos_Folios_NumeroFolioConsecutivo`), eliminando el bloqueo de 60s al reciclar IIS y permitiendo que `UserSeedService` ejecute normalmente.
3. **Rotar y limpiar secretos de `appsettings.json`:** Dejar vacíos `HubNegocio:InternalKey` y `Security:TerminalPairingSecret` en `src/PanaderiaPOS.Api/appsettings.json` (manteniéndolos únicamente en `appsettings.Production.json` / variables de entorno) y rotar las claves expuestas.

### Mejora Continua (Antes de módulo de Mesas / Cuentas Abiertas)
4. **Propagar `rowVersion` en frontend (`folioApi.js`, `posView.js`, `foliosBoards.js`):** Enviar el token `RowVersion` en ediciones/liquidaciones para activar la concurrencia optimista multi-tableta que ya soporta el backend.
5. **Capturar `OperationCanceledException` en `HubNegocioSyncService.ExecuteAsync:47`** antes del `while` para evitar errores `StopHost` al reciclar IIS.
6. **Completar consumo de `TicketDocumentDto`** en `ticketPreview.js` y `escposFallbackBuilder.js` (`totalEnLetras`, `pieLegal`, `totalesDesglose`, `corteResumen`) y confirmar si `PrintAgent` en Nodo A debe permanecer en `DryRun: true` o pasar a `false` según el entorno físico.
7. **Limpiar listeners de `posView.js` con `viewSignal`** y continuar desacoplando `posView.js` / `FolioService.cs` antes de añadir la gestión de mesas.
