# 03. Despliegue y Migración 100% Local

## 1. Operación en Servidor (Año 1)
- **Web API + PWA:** `PanaderiaPOS.Api` escuchando en `http://0.0.0.0:5150` (HTTP LAN para tablets en `http://<IP_SERVIDOR>:5150`).
- **Base de Datos:** SQL Server Express (`MSSQL$SQLEXPRESS`, base `PanaderiaPOS_DB`).
- **Agente de Impresión:** `PanaderiaPOS.PrintAgent` en el mismo host LAN escuchando en `http://0.0.0.0:5155`, apuntando a la IP Ethernet de la impresora térmica en puerto `9100` (`DryRun: false` en producción).

## 2. Procedimiento de Migración a Máquina 100% Local del Cliente
Si al finalizar el primer año se decide operar en una PC dedicada dentro de la panadería sin servidor externo:

1. **Respaldo de Base de Datos:**
   ```sql
   BACKUP DATABASE [PanaderiaPOS_DB]
   TO DISK = N'C:\Backups\PanaderiaPOS_DB.bak'
   WITH FORMAT, INIT;
   ```
2. **Instalación en PC Local:**
   - Instalar **.NET 8 Hosting Bundle / Runtime** y **SQL Server Express** en la máquina destino.
   - Restaurar `PanaderiaPOS_DB.bak` en la nueva instancia SQL Express.
3. **Publicación Autónoma (Self-Contained o Framework-Dependent):**
   ```powershell
   dotnet publish src\PanaderiaPOS.Api\PanaderiaPOS.Api.csproj -c Release -o C:\PanaderiaPOS\Api
   dotnet publish src\PanaderiaPOS.PrintAgent\PanaderiaPOS.PrintAgent.csproj -c Release -o C:\PanaderiaPOS\PrintAgent
   ```
4. **Configuración de Producción:**
   - Ajustar `ConnectionStrings:PanaderiaPosDb` y `Jwt:SigningKey` (mínimo 32 caracteres aleatorios) en `C:\PanaderiaPOS\Api\appsettings.json`.
   - Configurar `Printer:IpAddress` y `Printer:DryRun = false` en `C:\PanaderiaPOS\PrintAgent\appsettings.json`.
   - Abrir puertos TCP `5150` y `5155` en el Firewall de Windows para la red local (perfil Privado).
5. **Registro como Servicios Windows (NSSM o `sc.exe`):**
   - Registrar `PanaderiaPOS.Api.exe --urls http://0.0.0.0:5150` y `PanaderiaPOS.PrintAgent.exe` con inicio automático al encender el equipo.
