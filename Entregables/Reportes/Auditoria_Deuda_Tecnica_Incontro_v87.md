# Auditoría Exhaustiva de Deuda Técnica — Incontro (`PanaderiaPOS`) `v87`

**Fecha:** 2026-12-11  
**Alcance:** Inspección integral de solo lectura (`src/PanaderiaPOS.Api/`, `src/PanaderiaPOS.PrintAgent/`, `PanaderiaPOS_DB`, despliegue IIS Nodo A/B) previa al desarrollo del **Módulo Multi-Tableta de Mesas y Cuentas Abiertas**.

---

## 1. Semáforo General de Salud del Sistema

| Dimensión | Semáforo | Puntuación | Diagnóstico Ejecutivo |
| :--- | :---: | :---: | :--- |
| **1. Arquitectura Frontend y PWA (`wwwroot/`)** | 🔴 **CRÍTICO** | **4.5 / 10** | `posView.js` (6,694 líneas) y `pos.css` (3,340 líneas) forman un monolito altamente acoplado; el versionado manual en ~34 archivos (`v87`) es propenso a desincronización. |
| **2. Backend C#, Servicios y SQL** | 🟡 **ATENCIÓN** | **6.5 / 10** | Cero riesgo de SQL Injection (100% parametrizado), pero `FolioService.cs` (2,009 líneas) es monolítico, faltan transacciones explícitas en `CorteService`/`CajaService` y hay 10 usos hardcodeados de `DATEADD(hour, -6, ...)`. |
| **3. Integridad Financiera e Impresión** | 🟡 **ATENCIÓN** | **6.0 / 10** | La lógica de tickets térmicos está duplicada en **4 implementaciones** (2,570 líneas entre C# y JS); las liquidaciones en lote desde frontend no son atómicas. |
| **4. Concurrencia Multi-Terminal y Offline** | 🔴 **CRÍTICO** | **4.0 / 10** | Bug crítico en apertura de turno offline (`syncQueue.enqueue` con firma incorrecta y sin handler en `flushPendingFolios`), ausencia de control de concurrencia optimista (`RowVersion`) para edición simultánea de mesas, y cuello de botella en `MAX(NumeroFolioConsecutivo) WITH (UPDLOCK, HOLDLOCK)`. |
| **5. Base de Datos, HA y Seguridad** | 🟡 **ATENCIÓN** | **6.0 / 10** | Buen esquema base con FKs e índices clave en `Folios`/`FolioPagos`, pero faltan índices en `TurnosCaja(Estado)`, `CortesCaja(TipoCorte, FechaCorte)` y `MovimientosCaja(TurnoId)`, existen índices duplicados y el `Jwt:SigningKey` usa el placeholder por defecto dentro de `appsettings.json` en Git. |

---

## 2. Top 12 Hallazgos de Deuda Técnica (Ordenados por Impacto / Riesgo)

### 1. `[CRÍTICO]` Apertura de turno offline rota en `syncQueue` (bloqueo de sincronización al reconectar)
- **Ubicación:** `src/PanaderiaPOS.Api/wwwroot/js/ui/posView.js` (~L6580) y `src/PanaderiaPOS.Api/wwwroot/js/offline/syncQueue.js` (L5, L46–104).
- **Problema exacto:**
  1. `posView.js` invoca `syncQueue.enqueue('/api/caja/abrir', 'POST', payload)` con **3 argumentos**, pero la firma es `enqueue(entityType, entityLocalId, operation, payload)` (**4 argumentos**). El `payload` termina asignado a `operation` y `payloadJson` queda `undefined`.
  2. `SyncQueue.flushPendingFolios()` únicamente procesa `entityType === 'Cliente'` y `entityType === 'Folio'`. Nunca reproduce aperturas de turno.
  3. Con la regla obligatoria de `v85` (`TURNO_NO_ABIERTO` -> `409`), si un cajero abre turno sin internet y cobra folios offline, al volver la conexión los folios quedarán atrapados en `syncOutbox` recibiendo `409 Conflict` indefinidamente.
- **Solución recomendada:** Unificar `syncQueue.enqueue('TurnoCaja', clientRequestId, 'OPEN', payload)` y procesar `TurnoCaja` **al inicio** de `flushPendingFolios()` antes de los folios; ante `409` de turno ya abierto, remover la entrada de la cola.

---

### 2. `[CRÍTICO]` Secreto JWT placeholder y credenciales internas versionadas en Git
- **Ubicación:** `src/PanaderiaPOS.Api/appsettings.json` (L9, L20, L31) y ausencia de `appsettings.Production.json` con `SigningKey` propio.
- **Problema exacto:** `Jwt:SigningKey` tiene el valor literal `"CHANGE_THIS_IN_PRODUCTION_32_CHARS_MINIMUM_SECRET_KEY_2026!"` en el repositorio Git, junto con `TerminalPairingSecret` y `HubNegocio:InternalKey`. Cualquier persona con acceso al repo puede firmar JWTs de `SuperAdmin`.
- **Solución recomendada:** Generar un `SigningKey` aleatorio de 64 bytes en `appsettings.Production.json` (excluido de Git y sincronizado de forma segura entre Nodo A y Nodo B) y rotar `TerminalPairingSecret` e `InternalKey`.

---

### 3. `[CRÍTICO]` Monolito UI en `posView.js` (6,694 líneas) y `pos.css` (3,340 líneas)
- **Ubicación:** `src/PanaderiaPOS.Api/wwwroot/js/ui/posView.js` (6,694 líneas), `wwwroot/views/pos.html` (1,477 líneas), `wwwroot/css/pos.css` (3,340 líneas).
- **Problema exacto:** Toda la operación de Caja (catálogo, carrito, 6 casos, modificadores de pizza/refresco/gramos/baguette, checkout en 3 pasos, pago mixto, pasteles de evento, tablero En Ruta, Programados, Facturas, Mesas abiertas, Apertura de caja y Movimientos) vive en una sola función `renderPosView` con estado compartido mutable. Agregar un mapa visual multi-tableta de Mesas y Cuentas Abiertas aquí multiplicará las regresiones.
- **Solución recomendada:** Extraer al menos 5 sub-módulos independientes antes de Fase 2: `modifiersModal.js`, `checkoutModal.js`, `pastelEventoModal.js`, `foliosBoards.js` (En Ruta / Programados / Facturas) y `cajaTurnoManager.js` (Apertura / Movimientos).

---

### 4. `[CRÍTICO]` Ausencia de control de concurrencia optimista (`RowVersion`) para Mesas Abiertas multi-tableta
- **Ubicación:** `src/PanaderiaPOS.Api/Services/FolioService.cs` (`EditarFolioAsync`, `LiquidarFolioAsync`) y tabla `pos.Folios`.
- **Problema exacto:** `pos.Folios` no tiene columna `ROWVERSION` / `UpdatedAt` verificada en `WHERE`. Si dos meseros/tabletas abren y editan simultáneamente la misma mesa (`MesaEspecial`), el segundo guardado sobreescribe silenciosamente los productos o estado del primero (*lost update*).
- **Solución recomendada:** Agregar `RowVersion ROWVERSION NOT NULL` en `pos.Folios`, enviarlo como `version` en el DTO y validarlo en `UPDATE ... WHERE Id = @Id AND RowVersion = @RowVersion` devolviendo `HTTP 409 Conflict` ante colisión.

---

### 5. `[ALTO]` Generación de consecutivo con bloqueo de tabla (`Serializable` + `MAX + 1`)
- **Ubicación:** `src/PanaderiaPOS.Api/Services/FolioService.cs` (L152, L181 y L1916).
- **Problema exacto:** Cada creación de folio abre una transacción `IsolationLevel.Serializable` y ejecuta `SELECT ISNULL(MAX([NumeroFolioConsecutivo]), 0) + 1 FROM [pos].[Folios] WITH (UPDLOCK, HOLDLOCK)`. Con 3–4 tabletas operando en paralelo (creando/agregando comandas a mesas), todas las escrituras quedan serializadas y aumenta el riesgo de deadlocks (Error `1205`).
- **Solución recomendada:** Migrar a un objeto `SEQUENCE` nativo de SQL Server (`NEXT VALUE FOR pos.SeqNumeroFolio`) y reducir el aislamiento de `CreateFolioAsync` a `ReadCommitted` (o mantener `READ COMMITTED` con índice único en `ClientRequestId`).

---

### 6. `[ALTO]` Cuádruple duplicación de constructores de tickets (2,570 líneas)
- **Ubicación:**
  - `src/PanaderiaPOS.Api/Services/EscPosPayloadBuilder.cs` (776 líneas)
  - `src/PanaderiaPOS.PrintAgent/Services/EscPosTicketBuilder.cs` (546 líneas)
  - `src/PanaderiaPOS.Api/wwwroot/js/services/escposFallbackBuilder.js` (374 líneas)
  - `src/PanaderiaPOS.Api/wwwroot/js/utils/ticketPreview.js` (874 líneas)
- **Problema exacto:** Cada cambio en reglas de impresión (propina de transferencia, datos grandes en domicilio, sabores, comandas de cocina/barra, Corte Z) exige editar 4 archivos distintos en C# y JS, generando divergencias frecuentes.
- **Solución recomendada:** Centralizar un **DTO canónico de documento de impresión** (`TicketDocumentDto` con secciones/líneas/estilos) generado en un solo lugar del backend y consumido tanto por `EscPosPayloadBuilder`, `PrintAgent` como por `ticketPreview.js`.

---

### 7. `[ALTO]` Operaciones compuestas sin `SqlTransaction` en `CorteService` y `CajaService`
- **Ubicación:** `src/PanaderiaPOS.Api/Services/CorteService.cs` (`EjecutarCorteAsync`, L27–145) y `src/PanaderiaPOS.Api/Services/CajaService.cs` (`AbrirTurnoAsync`, L23–82).
- **Problema exacto:**
  1. `EjecutarCorteAsync` inserta en `pos.CortesCaja` y luego actualiza `pos.TurnosCaja` en comandos separados sin transacción; un fallo intermedio deja un Corte Z grabado con el turno aún `Abierto`.
  2. `AbrirTurnoAsync` verifica `GetOpenTurnoAsync` y luego hace `INSERT` sin transacción ni índice único filtrado en BD, permitiendo que dos tabletas simultáneas abran dos turnos `'Abierto'` al mismo milisegundo.
- **Solución recomendada:** Envolver ambos métodos en `SqlTransaction` y crear un índice único filtrado: `CREATE UNIQUE INDEX UX_TurnosCaja_UnicoAbierto ON pos.TurnosCaja(Estado) WHERE Estado = N'Abierto'`.

---

### 8. `[ALTO]` Mezcla de zonas horarias (`SYSDATETIME()` vs `GETUTCDATE()` + `DATEADD(hour, -6, ...)`)
- **Ubicación:** 10 ocurrencias de `DATEADD(hour, -6, ...)` en `Services/CorteService.cs`, `Services/CajaService.cs`, `Endpoints/AdminEndpoints.cs`, frente a `SYSDATETIME()` en `Folios.FechaCreacion` y `GETUTCDATE()` en `Folios.FechaLiquidacion` / `FolioPagos.FechaPago` / `CortesCaja.FechaCorte`.
- **Problema exacto:** `Folios.FechaCreacion` se guarda en hora local del servidor (`SYSDATETIME()`), mientras `FechaLiquidacion`, `FechaPago` y `CortesCaja.FechaCorte` se guardan en UTC (`GETUTCDATE()`), obligando a restar `-6` horas manualmente en consultas SQL. Esto ya causó desalineaciones en `@Since` del Corte Z (`CortesCaja.FechaCorte` en UTC comparado contra `Folios.FechaCreacion` en hora local).
- **Solución recomendada:** Estandarizar todas las columnas nuevas/migradas a `DATETIMEOFFSET` o UTC consistente con conversión explícita `AT TIME ZONE 'Central Standard Time (Mexico)'` en una función helper SQL.

---

### 9. `[MEDIO]` Falta de índices críticos en tablas operativas e índices duplicados
- **Ubicación:** `PanaderiaPOS_DB` (`pos.CortesCaja`, `pos.TurnosCaja`, `pos.MovimientosCaja`, `admin.Usuarios`, `pos.Folios`).
- **Problema exacto:**
  - `pos.CortesCaja` no tiene índice en `(TipoCorte, FechaCorte DESC)` (usado en cada preview y corte).
  - `pos.TurnosCaja` no tiene índice en `(Estado)` (usado en cada venta, liquidación y apertura).
  - `pos.MovimientosCaja` no tiene índice en `(TurnoId)`.
  - Existen índices duplicados redundantes: `UQ_Admin_Usuarios_Username` y `UX_admin_Usuarios_Username` en `admin.Usuarios`; `IX_Folios_NumeroFolioConsecutivo` y `UQ_pos_Folios_NumeroFolioConsecutivo` en `pos.Folios`.
- **Solución recomendada:** Crear los índices faltantes en un script idempotente y eliminar los dos índices duplicados para reducir costo de escritura.

---

### 10. `[MEDIO]` Versionado manual en ~34 archivos (`?v=87` / `shell-v87`)
- **Ubicación:** `wwwroot/index.html`, `wwwroot/sw.js` y todos los `import ...?v=87` en `wwwroot/js/**/*.js`.
- **Problema exacto:** Cada despliegue obliga a reemplazar `?v=XX` en 33–34 archivos manualmente. Si un archivo queda con `?v=86` y otro con `?v=87`, el navegador carga dos instancias del mismo módulo ES (duplicando estado en memoria).
- **Solución recomendada:** Eliminar el `?v=XX` de los imports internos entre módulos JS (usando solo `?v=XX` en `app.js` / CSS de `index.html` o un build step ligero / importmap con hash).

---

### 11. `[MEDIO]` Liquidación en lote (`long-press`) e idempotencia en `LiquidarFolioAsync`
- **Ubicación:** `src/PanaderiaPOS.Api/wwwroot/js/ui/posView.js` (L4340–4350) y `src/PanaderiaPOS.Api/Services/FolioService.cs` (`LiquidarFolioAsync`).
- **Problema exacto:** La liquidación múltiple hace un ciclo `for` llamando N veces a `POST /api/folios/{id}/liquidar` desde el navegador; si falla a la mitad (red o timeout), la mitad queda pagada y la otra mitad pendiente. Además, `LiquidarFolioAsync` no acepta `ClientRequestId` para idempotencia ante reintentos.
- **Solución recomendada:** Agregar endpoint transaccional `POST /api/folios/liquidar-lote` y soportar `ClientRequestId` en liquidaciones.

---

### 12. `[BAJO]` Listeners globales y `catch {}` silencioso en `EscPosPayloadBuilder.cs`
- **Ubicación:** `src/PanaderiaPOS.Api/Services/EscPosPayloadBuilder.cs` (L253) y `wwwroot/js/ui/posView.js` (6 listeners globales + `authView.js` 4 listeners + `terminalesWizard.js` 2 `setInterval`).
- **Problema exacto:** Un `catch { }` vacío en `EscPosPayloadBuilder.cs` oculta errores de parseo JSON de detalles; en frontend, aunque la mayoría de listeners tienen guardas o limpieza parcial, falta un ciclo formal `unmount()` / `AbortController` al cambiar entre roles o vistas sin recargar.
- **Solución recomendada:** Registrar el error de parseo con `ILogger` en `EscPosPayloadBuilder` y pasar un `AbortController.signal` común a todos los `addEventListener` de `renderPosView` para limpiarlos automáticamente al salir de la vista.

---

## 3. Plan de Saneamiento Pre-Fase 2 (Hoja de Ruta de 1 a 2 Semanas)

### Fase A — *Quick Wins* (1 a 2 días)
1. **Corregir cola offline de Apertura de Turno:** Ajustar `posView.js` (`syncQueue.enqueue('TurnoCaja', clientRequestId, 'OPEN', payload)`) y agregar el handler en `syncQueue.js` (`flushPendingFolios`) antes de procesar folios.
2. **Transacciones y unicidad de turno:** Envolver `CorteService.EjecutarCorteAsync` y `CajaService.AbrirTurnoAsync` en `SqlTransaction` y aplicar índice único filtrado `UX_TurnosCaja_UnicoAbierto` en `PanaderiaPOS_DB`.
3. **Limpieza e índices en BD:** Crear índices en `CortesCaja(TipoCorte, FechaCorte DESC)`, `TurnosCaja(Estado)` y `MovimientosCaja(TurnoId)`, y eliminar los 2 índices duplicados.
4. **Seguridad de secretos:** Mover `Jwt:SigningKey`, `TerminalPairingSecret` e `HubNegocio:InternalKey` a `appsettings.Production.json` en Nodo A y Nodo B fuera de Git y rotar la llave JWT.

### Fase B — Refactorización Estructural Pre-Mesas (3 a 5 días)
1. **Descomponer `posView.js` y `pos.css`:** Separar `modifiersModal.js`, `checkoutModal.js`, `pastelEventoModal.js`, `foliosBoards.js` y `cajaTurnoManager.js` (dejando `posView.js` < 1,200 líneas) y adoptar `AbortController` para limpieza de eventos al desmontar.
2. **Concurrencia multi-tableta en `pos.Folios`:**
   - Reemplazar `MAX(NumeroFolioConsecutivo) + 1 WITH (UPDLOCK, HOLDLOCK)` por `SEQUENCE` (`pos.SeqNumeroFolio`).
   - Agregar `RowVersion ROWVERSION` en `pos.Folios` para detectar ediciones simultáneas entre tabletas (`409 Conflict`).
   - Agregar `ClientRequestId` en `LiquidarFolioAsync` y endpoint atómico `POST /api/folios/liquidar-lote`.
3. **Estandarizar fechas UTC/Local:** Unificar comparación de fechas en `CorteService` y `CajaService` eliminando los `DATEADD(hour, -6, ...)` hardcodeados.
4. **Unificar modelo de impresión:** Definir un `TicketDocumentDto` único en backend para reducir la duplicidad entre los 4 constructores antes de añadir comandas por mesa/comensal.
