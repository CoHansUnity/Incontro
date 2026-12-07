# Directivas Permanentes de Desarrollo y Alta Disponibilidad (HA) — Proyecto Incontro

> **Documento normativo obligatorio.** Todo desarrollador y agente de IA debe leer y respetar estas 8 reglas antes de modificar código, base de datos, configuración o infraestructura en **Nodo A (`100.127.7.44`)** y **Nodo B (`100.89.70.21`)**.

---

## 1. Flujo Git y Despliegue Dual (CI/CD)
- **Push obligatorio a `origin` (`main`) en GitHub:** El pipeline [.github/workflows/deploy.yml](file:///c:/Users/Administrator/Documents/Incontro/.github/workflows/deploy.yml) dispara automáticamente los runners `NODO-A-INCONTRO` (`nodo-a`) y `NODO-B-INCONTRO` (`nodo-b`). Hacer push únicamente a `forgejo` local deja desactualizado el Nodo B.
- **Verificación post-despliegue:** Confirmar que ambos jobs (`deploy-nodo-a` y `deploy-nodo-b`) terminen en verde y que en el **Nodo B** los sitios IIS permanezcan detenidos mientras `PanaderiaPOS_DB` se encuentre en estado `RESTORING`.
- **Regla obligatoria de despliegue manual en Nodo A:** Antes de detener pools para publicar en IIS, crear el archivo bandera `C:\inetpub\PanaderiaPOS\.deploying` (evita que el watchdog reinicie pools a mitad de copia); **nunca** ejecutar `dotnet.exe` manual sobre los puertos `:5150` o `:5155` mientras IIS esté activo; eliminar `.deploying` inmediatamente después de `Start-WebAppPool`, verificar explícitamente `(Get-WebAppPoolState -Name $pool).Value -eq 'Started'` tanto en `PanaderiaPOSPool` como en `PanaderiaPrintPool`, y **validar obligatoriamente `Invoke-RestMethod http://100.127.7.44:5150/api/health` con `HTTP 200` antes de reactivar `\HotStandby_Watchdog` en Nodo B** (evitando falsos failovers durante despliegues).

---

## 2. Caché PWA y Modo Offline (`IndexedDB` + `sw.js`)
- **Incremento obligatorio de Service Worker:** Toda modificación en archivos dentro de `wwwroot/` (HTML, CSS o JS) exige incrementar la versión de caché en `wwwroot/sw.js` (actualmente `panaderia-pos-shell-v14`) para forzar actualización limpia en las tabletas.
- **Retrocompatibilidad con cola offline:** Todo cambio en endpoints de ventas, pagos o cortes debe aceptar payloads pendientes almacenados previamente en `IndexedDB` (`syncOutbox`), manteniendo campos nuevos como opcionales y respetando estrictamente `ClienteUuid` como llave de idempotencia.

---

## 3. Paridad de Configuración y Secretos (`appsettings.json`)
- El flujo CI/CD protege `C:\inetpub\PanaderiaPOS\Api\appsettings.json` en ambos nodos para no sobrescribir configuraciones productivas ni `NodeName`.
- **Sincronización manual de claves nuevas:** Si se agrega una clave nueva en `appsettings.json` del Nodo A, debe replicarse manualmente en el Nodo B.
- **Llaves compartidas:** `Jwt:SigningKey` y `Security:TerminalPairingSecret` deben mantenerse **100% idénticos** entre Nodo A (`100.127.7.44`) y Nodo B (`100.89.70.21`) para que las sesiones JWT y los tokens de terminal (`X-Terminal-Token`) sobrevivan a un failover. **Nunca subir secretos reales a Git.**

---

## 4. Base de Datos SQL Server 2025 Express y Log Shipping
- **Integridad de cadena LSN:** `PanaderiaPOS_DB` y `kookayBD` operan en modelo de recuperación `FULL` enviando respaldos de log (`.trn`) cada 5 minutos al Nodo B. Está **prohibido** cambiar el modelo a `SIMPLE`, truncar logs manualmente o restaurar un `.bak` en Nodo A sin reinicializar el Nodo B mediante `01_init_standby_dbs.ps1`.
- **Migraciones idempotentes:** Prohibido duplicar migraciones o ejecutar resets destructivos (`EnsureDeleted`). Todo script SQL debe ser idempotente (`IF NOT EXISTS`, `IF OBJECT_ID(...) IS NULL`, `COL_LENGTH(...) IS NULL`).
- **Límite de 10 GB (SQL Server Express):** Evitar almacenar archivos binarios pesados en tablas y respetar las tareas programadas de purga de respaldos antiguos.
- **Logins de IIS en SQL Server Express:** Cualquier nodo nuevo o reinstalación de SQL Express debe incluir los logins de servidor `IIS APPPOOL\PanaderiaPOS` (y `IIS APPPOOL\PanaderiaPOSPool` si aplica) e `IIS APPPOOL\Kookay` con permisos de acceso a sus respectivas bases para que sobrevivan sin interrupciones tras restauraciones `.bak`.

---

## 5. Alta Disponibilidad, Failover y Anti-Split-Brain
- **Nodo A (`100.127.7.44` — Principal):** Mantiene activa la tarea `Incontro_Guardia_Arranque_NodoA` (`C:\Scripts\guardia_arranque_nodoa.ps1`). Al reiniciar tras una caída, verifica si el Nodo B está activo en `:5150`; de ser así, detiene inmediatamente su propio `cloudflared` y espera 3 minutos de estabilidad antes de ejecutar el Auto-Failback.
- **Nodo B (`100.89.70.21` — Hot Standby):** Mantiene `cloudflared` en modo `Manual (Stopped)` bajo control exclusivo de `HotStandby_Watchdog` (`03_failover_watchdog.ps1`). **Prohibido** encender `cloudflared` manualmente en Nodo B mientras el Nodo A esté atendiendo tráfico.
- **Identidad visual de nodo:** Mantener `/api/health` exponiendo `NodeName` (`NODO-A (Principal)` / `NODO-B (Respaldo Activo)`).

---

## 6. Seguridad Híbrida y Tráfico Cloudflare
- **IP real (`ClientIpResolver.cs`):** Confiar en `CF-Connecting-IP` (y `X-Forwarded-For`) únicamente cuando la conexión entre por loopback (`127.0.0.1` / `::1`, origen de `cloudflared`) para evitar *IP spoofing*.
- **Autenticación:** Conservar el bloqueo `403 Forbidden` (`TERMINAL_NO_AUTORIZADA`) sin `X-Terminal-Token` válido en `/api/auth/login`, PINs mínimos de 6 dígitos sin secuencias triviales, el **Circuit Breaker Global** (`LoginLockoutService.cs`) y el **Acceso Remoto** (`/api/auth/login-remoto`) por usuario/contraseña fuerte.

---

## 7. Arquitectura Modular y Separación de Auditoría
- **Separación estricta de responsabilidades:** Prohibido mezclar HTML, CSS y JS en archivos monolíticos o usar bloques `<script>` / `<style>` inline en vistas.
- **Métricas vs. Auditoría:** Mantener separados los cálculos operativos (ventas, caja, cortes X/Z) de las bitácoras de auditoría (`pos.AuditoriaFolios`, `pos.HistorialPrecios`).

---

## 8. Aplicaciones Hermanas en el Mismo Clúster (`Kookay`)
- **Kookay** (`kookayBD`, puerto `8090`, repositorio `CoHansUnity/kookay`) comparte el mismo túnel de Cloudflare, el mismo ciclo de Log Shipping cada 5 minutos y los mismos scripts de Failover y Auto-Failback del Nodo B. Cualquier cambio en la infraestructura compartida debe considerar su impacto sobre Kookay.
