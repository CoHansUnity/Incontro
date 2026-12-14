param(
    [string]$Server = "np:\\.\pipe\MSSQL`$SQLEXPRESS\sql\query",
    [string]$Database = "PanaderiaPOS_DB"
)

$ErrorActionPreference = 'Stop'

$sql = @"
SET NOCOUNT ON;
BEGIN TRY
    BEGIN TRAN;

    DECLARE @E2EUsuarios TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2EUsuarios (Id)
    SELECT Id FROM [admin].[Usuarios]
    WHERE Nombre LIKE N'%E2E%' OR Username LIKE N'%e2e%';

    DECLARE @E2EClientes TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2EClientes (Id)
    SELECT Id FROM [pos].[Clientes]
    WHERE Nombre LIKE N'%E2E%';

    DECLARE @E2EProductos TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2EProductos (Id)
    SELECT Id FROM [pos].[Productos]
    WHERE Codigo LIKE N'E2E%'
       OR Codigo LIKE N'POS-EXT-%'
       OR Codigo = N'PRD-4579E957'
       OR Nombre LIKE N'%E2E%'
       OR Nombre LIKE N'%POS-EXT-%';

    DECLARE @E2ETurnos TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2ETurnos (Id)
    SELECT Id FROM [pos].[TurnosCaja]
    WHERE TerminalNombre = N'E2E-Playwright-Runner'
       OR NotaApertura LIKE N'%E2E%'
       OR CajeroId IN (SELECT Id FROM @E2EUsuarios);

    DECLARE @E2ECortes TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2ECortes (Id)
    SELECT Id FROM [pos].[CortesCaja]
    WHERE Notas LIKE N'%E2E%'
       OR Usuario LIKE N'%E2E%'
       OR TurnoId IN (SELECT Id FROM @E2ETurnos);

    DECLARE @E2EFolios TABLE (Id INT PRIMARY KEY);
    INSERT INTO @E2EFolios (Id)
    SELECT DISTINCT f.Id
    FROM [pos].[Folios] f
    WHERE f.NombreClienteOrden LIKE N'%E2E%'
       OR f.NombreClienteOrden LIKE N'%POS-EXT-%'
       OR f.MotivoEdicion LIKE N'%E2E%'
       OR f.CajeraId IN (SELECT Id FROM @E2EUsuarios)
       OR f.UsuarioVendedorId IN (SELECT Id FROM @E2EUsuarios)
       OR f.UsuarioValidaCajaId IN (SELECT Id FROM @E2EUsuarios)
       OR f.UsuarioEditaId IN (SELECT Id FROM @E2EUsuarios)
       OR f.ClienteId IN (SELECT Id FROM @E2EClientes)
       OR f.Id IN (SELECT FolioId FROM [pos].[FolioDetalles] WHERE ProductoId IN (SELECT Id FROM @E2EProductos) OR DescripcionLibre LIKE N'%E2E%')
       OR f.Id IN (SELECT FolioId FROM [pos].[FolioPagos] WHERE UsuarioId IN (SELECT Id FROM @E2EUsuarios) OR UsuarioRecibeId IN (SELECT Id FROM @E2EUsuarios) OR UsuarioNombre LIKE N'%E2E%')
       OR f.Id IN (SELECT FolioId FROM [pos].[AuditoriaFolios] WHERE Motivo LIKE N'%E2E%' OR Usuario LIKE N'%E2E%');

    -- Incluir folios enlazados por FolioOrigenId / FolioReemplazoId que también pertenezcan a la corrida
    INSERT INTO @E2EFolios (Id)
    SELECT f.Id FROM [pos].[Folios] f
    WHERE (f.FolioOrigenId IN (SELECT Id FROM @E2EFolios) OR f.FolioReemplazoId IN (SELECT Id FROM @E2EFolios))
      AND f.Id NOT IN (SELECT Id FROM @E2EFolios);

    DECLARE @dAuditoria INT = 0, @dPagos INT = 0, @dDetalles INT = 0, @dFolios INT = 0,
            @dMovs INT = 0, @dCortes INT = 0, @dTurnos INT = 0, @dClientes INT = 0,
            @dExtras INT = 0, @dHistorial INT = 0, @dProductos INT = 0,
            @dTickets INT = 0, @dUsuarios INT = 0;

    DELETE FROM [pos].[AuditoriaFolios]
    WHERE FolioId IN (SELECT Id FROM @E2EFolios)
       OR Usuario LIKE N'%E2E%'
       OR Motivo LIKE N'%E2E%';
    SET @dAuditoria = @@ROWCOUNT;

    DELETE FROM [pos].[FolioPagos]
    WHERE FolioId IN (SELECT Id FROM @E2EFolios)
       OR UsuarioId IN (SELECT Id FROM @E2EUsuarios)
       OR UsuarioRecibeId IN (SELECT Id FROM @E2EUsuarios)
       OR UsuarioNombre LIKE N'%E2E%';
    SET @dPagos = @@ROWCOUNT;

    DELETE FROM [pos].[FolioDetalles]
    WHERE FolioId IN (SELECT Id FROM @E2EFolios)
       OR ProductoId IN (SELECT Id FROM @E2EProductos);
    SET @dDetalles = @@ROWCOUNT;

    UPDATE [pos].[Folios]
    SET FolioOrigenId = NULL, FolioReemplazoId = NULL
    WHERE Id IN (SELECT Id FROM @E2EFolios)
       OR FolioOrigenId IN (SELECT Id FROM @E2EFolios)
       OR FolioReemplazoId IN (SELECT Id FROM @E2EFolios);

    DELETE FROM [pos].[Folios]
    WHERE Id IN (SELECT Id FROM @E2EFolios);
    SET @dFolios = @@ROWCOUNT;

    DELETE FROM [pos].[MovimientosCaja]
    WHERE Motivo LIKE N'%E2E%'
       OR TurnoId IN (SELECT Id FROM @E2ETurnos)
       OR CajeroId IN (SELECT Id FROM @E2EUsuarios)
       OR UsuarioAutorizaId IN (SELECT Id FROM @E2EUsuarios);
    SET @dMovs = @@ROWCOUNT;

    DELETE FROM [pos].[CortesCaja]
    WHERE Id IN (SELECT Id FROM @E2ECortes);
    SET @dCortes = @@ROWCOUNT;

    DELETE FROM [pos].[TurnosCaja]
    WHERE Id IN (SELECT Id FROM @E2ETurnos);
    SET @dTurnos = @@ROWCOUNT;

    DELETE c FROM [pos].[Clientes] c
    WHERE c.Id IN (SELECT Id FROM @E2EClientes)
      AND NOT EXISTS (SELECT 1 FROM [pos].[Folios] f WHERE f.ClienteId = c.Id);
    SET @dClientes = @@ROWCOUNT;

    DELETE FROM [pos].[ProductoExtras]
    WHERE ProductoId IN (SELECT Id FROM @E2EProductos)
       OR Nombre LIKE N'%E2E%';
    SET @dExtras = @@ROWCOUNT;

    DELETE FROM [pos].[HistorialPrecios]
    WHERE ProductoId IN (SELECT Id FROM @E2EProductos)
       OR Usuario LIKE N'%E2E%';
    SET @dHistorial = @@ROWCOUNT;

    DELETE FROM [pos].[Productos]
    WHERE Id IN (SELECT Id FROM @E2EProductos);
    SET @dProductos = @@ROWCOUNT;

    DELETE FROM [admin].[TicketsSoporte]
    WHERE Titulo LIKE N'%E2E%'
       OR Descripcion LIKE N'%E2E%'
       OR UsuarioNombre LIKE N'%E2E%'
       OR CreadoPor LIKE N'%E2E%';
    SET @dTickets = @@ROWCOUNT;

    DELETE u FROM [admin].[Usuarios] u
    WHERE u.Id IN (SELECT Id FROM @E2EUsuarios)
      AND NOT EXISTS (SELECT 1 FROM [pos].[Folios] f WHERE f.CajeraId = u.Id OR f.UsuarioVendedorId = u.Id OR f.UsuarioValidaCajaId = u.Id OR f.UsuarioEditaId = u.Id)
      AND NOT EXISTS (SELECT 1 FROM [pos].[FolioPagos] fp WHERE fp.UsuarioRecibeId = u.Id)
      AND NOT EXISTS (SELECT 1 FROM [pos].[MovimientosCaja] m WHERE m.UsuarioAutorizaId = u.Id);
    SET @dUsuarios = @@ROWCOUNT;

    COMMIT;

    -- Compactación IDENTITY (RESEED al máximo real actual)
    DECLARE @maxId INT;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[Folios]; DBCC CHECKIDENT ('[pos].[Folios]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[FolioDetalles]; DBCC CHECKIDENT ('[pos].[FolioDetalles]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(FolioPagoId), 0) FROM [pos].[FolioPagos]; DBCC CHECKIDENT ('[pos].[FolioPagos]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[AuditoriaFolios]; DBCC CHECKIDENT ('[pos].[AuditoriaFolios]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[MovimientosCaja]; DBCC CHECKIDENT ('[pos].[MovimientosCaja]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[CortesCaja]; DBCC CHECKIDENT ('[pos].[CortesCaja]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[TurnosCaja]; DBCC CHECKIDENT ('[pos].[TurnosCaja]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[Productos]; DBCC CHECKIDENT ('[pos].[Productos]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[ProductoExtras]; DBCC CHECKIDENT ('[pos].[ProductoExtras]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[HistorialPrecios]; DBCC CHECKIDENT ('[pos].[HistorialPrecios]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [pos].[Clientes]; DBCC CHECKIDENT ('[pos].[Clientes]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [admin].[Usuarios]; DBCC CHECKIDENT ('[admin].[Usuarios]', RESEED, @maxId) WITH NO_INFOMSGS;
    SELECT @maxId = ISNULL(MAX(Id), 0) FROM [admin].[TicketsSoporte]; DBCC CHECKIDENT ('[admin].[TicketsSoporte]', RESEED, @maxId) WITH NO_INFOMSGS;

    SELECT
        @dAuditoria AS AuditoriaFolios,
        @dPagos AS FolioPagos,
        @dDetalles AS FolioDetalles,
        @dFolios AS Folios,
        @dMovs AS MovimientosCaja,
        @dCortes AS CortesCaja,
        @dTurnos AS TurnosCaja,
        @dClientes AS Clientes,
        @dExtras AS ProductoExtras,
        @dHistorial AS HistorialPrecios,
        @dProductos AS Productos,
        @dTickets AS TicketsSoporte,
        @dUsuarios AS Usuarios;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH
"@

$out = sqlcmd -S $Server -E -b -d $Database -W -Q $sql
if ($LASTEXITCODE -ne 0) {
    $out | ForEach-Object { Write-Host $_ -ForegroundColor Red }
    throw "cleanup-e2e-artifacts.ps1: sqlcmd failed with exit code $LASTEXITCODE"
}
Write-Host "Limpieza integral E2E ejecutada (con RESEED IDENTITY):" -ForegroundColor DarkGray
$out | ForEach-Object { if ($_ -and $_.Trim() -ne '') { Write-Host "  $_" -ForegroundColor DarkGray } }
