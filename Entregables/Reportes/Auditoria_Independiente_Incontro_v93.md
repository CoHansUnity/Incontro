# Auditoría Técnica Independiente — Incontro (`v93`)

**Fecha:** 2026-12-11  
**Alcance:** Evaluación independiente desde cero y en modo estrictamente solo lectura sobre código fuente (`C:\Users\Administrator\Documents\Incontro`), respuestas HTTP en vivo (`http://100.127.7.44:5150`), base de datos `PanaderiaPOS_DB`, contenedores Docker, servicios IIS (`PanaderiaPOS`, `PanaderiaPOS_PrintAgent`), Nodo B (`100.89.70.21`) y Visor de Eventos de Windows.

---

## 1. Tabla de Calificación Independiente

| Área Auditada | Calificación | Resumen de Evidencia |
|---|---:|---|
| 1. PWA, Service Worker y Módulos Frontend | **9.5 / 10** | `75 / 75` assets de `sw.js` responden `HTTP 200` con MIME correcto; `0` imports rotos o desfasados |
| 2. Contratos API, Concurrencia e Impresión | **8.0 / 10** | `EditarFolioAsync` valida `RowVersion`, pero mutaciones de liquidación/anticipo aún no lo validan en C#; `TicketDocumentDto` adoptado parcialmente en JS |
| 3. Integridad Financiera y Salud de `PanaderiaPOS_DB` | **9.5 / 10** | `0` pagos huérfanos, `0` folios post-v79 sin pago, `1` turno abierto, secuencia `40` (`NO CACHE`) alineada con `MAX = 39` |
| 4. Seguridad y Credenciales en Repositorio | **9.5 / 10** | `0` secretos reales en `git ls-files`; `appsettings.Production.json` fuera de Git y sincronizado (`d67a84...0015`) entre Nodo A, Nodo B y `reactor5-hub` |
| 5. Operación en Vivo, Logs, Respaldos y HA | **9.0 / 10** | `0` errores desde despliegue `v93`, Log Shipping cada 1 min activo en Nodo B, Full `COPY_ONLY` diario (`03:00 AM`), `PrintAgent` en `DryRun: true` |
| **Promedio General** | **9.1 / 10** | **Sistema listo para operación diaria continua en producción** |

---

## 2. Hallazgos Reales Encontrados

> **Sin hallazgos `CRÍTICO` ni `ALTO` en `v93`.**  
> Las áreas 1 (PWA/SW), 3 (Integridad BD/Financiera) y 4 (Seguridad/Secretos) no presentan defectos relevantes tras la verificación en vivo.

### MEDIO

#### M-01. Validación de `RowVersion` en backend limitada a `EditarFolioAsync`
- **Evidencia:**
  - En `src\PanaderiaPOS.Api\Models\FolioModels.cs:99,208,259` y `src\PanaderiaPOS.Api\Services\FolioService.cs:965–996`, únicamente `EditarFolioRequest` / `EditarFolioAsync` declara y valida `[RowVersion] = @RowVersion`.
  - Los DTOs de liquidación, anticipo y agregado de partidas en `posView.js` ya envían `rowVersion` y manejan `HTTP 409` (`FOLIO_MODIFICADO`), pero sus modelos/métodos correspondientes en C# (`LiquidarFolio`, `DarAnticipo`, `AgregarPartidasPedido`) aún no validan `@RowVersion`. Adicionalmente, `editarFolio` en `folioApi.js` no tiene aún un flujo de edición en `posView.js` que lo invoque.
- **Impacto:** En operaciones de cobro/abono concurrentes sobre un mismo folio pendiente entre dos tabletas, el backend procesará la segunda solicitud en orden de llegada sin rechazar por `RowVersion` desactualizado (aunque las transacciones SQL evitan corrupción de saldo).

#### M-02. Adopción parcial de `TicketDocumentDto` en vista previa y fallback JS
- **Evidencia:**
  - `src\PanaderiaPOS.Api\wwwroot\js\utils\ticketPreview.js:133–134` extrae `totalEnLetras` y `pieLegal` desde `ticketDocument`, pero no los consume en el renderizado HTML.
  - `src\PanaderiaPOS.Api\wwwroot\js\services\escposFallbackBuilder.js:116` solo consulta `ticketDocument.pagos`.
- **Impacto:** Posible divergencia menor de formato entre tickets generados por servidor/PrintAgent y el fallback del navegador cuando no hay conexión.

### BAJO / INFORMATIVO

#### B-01. `PanaderiaPOS_PrintAgent` en Nodo A configurado con `"DryRun": true`
- **Evidencia:** `C:\inetpub\PanaderiaPOS\PrintAgent\appsettings.json` (`"IpAddress": "192.168.100.200"`, `"Port": 9100`, `"DryRun": true`).
- **Impacto:** Intencional si el servidor Nodo A no tiene acceso TCP directo a la impresora térmica local y la impresión física ocurre desde las terminales/tabletas; si se requiere impresión directa desde el servidor, debe cambiarse a `false`.

#### B-02. Errores históricos en Event Log previos al despliegue `v93`
- **Evidencia:** En las últimas 24 horas se registraron `39` errores en el log `Application` (`36` de `.NET Runtime` y `3` de `ActionsRunnerService`) y `0` en `System`. El último error de `.NET Runtime` ocurrió a las `23:28:34` (antes de desplegar `v93`); desde el despliegue no hay errores registrados.

---

## 3. Evidencia Verificada por Área

1. **PWA / Service Worker (`sw.js`):**
   - `http://100.127.7.44:5150/sw.js` define `APP_SHELL_ASSETS` con **`75` rutas**; todas respondieron **`HTTP 200`** con MIME type válido (`0` fallos, `0` caídas en fallback HTML).
   - `0` imports rotos y `0` imports con versión distinta de `?v=93` en `wwwroot/js/**/*.js`.
2. **Base de Datos (`PanaderiaPOS_DB`):**
   - `TurnosAbiertos = 1`, `FoliosPagadosSinFolioPagos_PostV79 = 0`, `FolioPagosHuerfanos = 0`, `MovimientosCajaHuerfanos = 0`.
   - `MAX(NumeroFolioConsecutivo) = 39` y `SeqNumeroFolioConsecutivo.current_value = 40` (`is_cached = 0`).
3. **Seguridad y Configuración:**
   - `appsettings.Production.json` no está rastreado en Git (`False`).
   - `HubNegocio:InternalKey` (`d67a84...0015`) coincide exactamente entre Nodo A, Nodo B y `C:\Homepage\data\crm_internal.key` del contenedor `reactor5-hub`.
4. **Operación y Alta Disponibilidad:**
   - `GET http://100.127.7.44:5150/api/health` → `200 OK` (`NODO-A (Principal)`, `80.00 MB`, `341.28 GB` libres, `39` folios).
   - Nodo B (`100.89.70.21`): `HotStandby_ApplyLogs`, `HotStandby_ApplyKookaySync` y `HotStandby_Watchdog` en estado `Ready`; último `.trn` aplicado a las `23:44:33`.
   - Contenedor `reactor5-hub`: `Up` en puertos `3000` y `2283`.
   - Último respaldo `FULL` (`COPY_ONLY`): `2026-12-11 03:00:16` (`8.08 MB`); último respaldo `LOG`: `2026-12-11 23:44:55`.

---

## 4. Dictamen Objetivo de Preparación para Producción

**Dictamen: APTO PARA OPERACIÓN DIARIA CONTINUA.**  
El sistema se encuentra estable, limpio en logs, con replicación Log Shipping activa hacia Nodo B, respaldos diarios vigentes, precaché PWA completo (`75/75` recursos validados por HTTP) e integridad financiera consistente. Los únicos puntos a vigilar a mediano plazo (sin bloquear la operación actual) son extender la validación de `RowVersion` en backend a los endpoints de liquidación/anticipo antes de habilitar edición concurrente intensiva en mesas, y completar el uso de `TicketDocumentDto` en los renderizadores fallback de JS.
