param(
    [string]$Server = "np:\\.\pipe\MSSQL`$SQLEXPRESS\sql\query",
    [string]$Database = "PanaderiaPOS_DB"
)

$ErrorActionPreference = 'Stop'

$sql = @"
SET NOCOUNT ON;
BEGIN TRY
    BEGIN TRAN;

    DECLARE @TargetProducts TABLE (Id INT PRIMARY KEY);
    INSERT INTO @TargetProducts (Id)
    SELECT Id FROM [pos].[Productos]
    WHERE Codigo LIKE N'E2E%'
       OR Codigo LIKE N'POS-EXT-%'
       OR Codigo = N'PRD-4579E957'
       OR Nombre LIKE N'E2E ADMIN PROD%'
       OR Nombre LIKE N'%POS-EXT-%';

    DELETE FROM [pos].[ProductoExtras]
    WHERE ProductoId IN (SELECT Id FROM @TargetProducts)
       OR Nombre LIKE N'%E2E%';

    DELETE FROM [pos].[HistorialPrecios]
    WHERE ProductoId IN (SELECT Id FROM @TargetProducts);

    DELETE FROM [pos].[FolioDetalles]
    WHERE ProductoId IN (SELECT Id FROM @TargetProducts);

    DELETE FROM [pos].[Productos]
    WHERE Id IN (SELECT Id FROM @TargetProducts);

    DELETE FROM [admin].[TicketsSoporte]
    WHERE Titulo LIKE N'Ticket E2E Admin%';

    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH
"@

sqlcmd -S $Server -E -b -d $Database -Q $sql | Out-Null
Write-Host "Limpieza E2E: productos, extras, historial y tickets temporales eliminados físicamente." -ForegroundColor DarkGray
