/*
===============================================================================
  Incontro (PanaderiaPOS_DB) — Puntos 3a y 11 (v81)
  1. Asegura soporte en pos.FolioDetalles para partidas abiertas (ProductoId NULL)
     y crea producto base oculto PASTEL PARA EVENTO ($0.00) si se requiere referencia.
  2. Asegura columnas en pos.Folios para entregas programadas y cruces.
  3. Verifica índices en pos.FolioPagos (EsAnticipo, FechaPago).
  Script 100% idempotente. Incluye sección de ROLLBACK al final.
===============================================================================
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Asegurar que pos.FolioDetalles.ProductoId permita NULL para texto libre
    IF EXISTS (
        SELECT 1
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'pos'
          AND TABLE_NAME = 'FolioDetalles'
          AND COLUMN_NAME = 'ProductoId'
          AND IS_NULLABLE = 'NO'
    )
    BEGIN
        ALTER TABLE [pos].[FolioDetalles] ALTER COLUMN [ProductoId] INT NULL;
        PRINT 'pos.FolioDetalles.ProductoId actualizado a NULL.';
    END

    -- Asegurar columna ClienteCruces en pos.Folios si no existe
    IF COL_LENGTH('pos.Folios', 'ClienteCruces') IS NULL
    BEGIN
        ALTER TABLE [pos].[Folios] ADD [ClienteCruces] NVARCHAR(250) NULL;
        PRINT 'Columna ClienteCruces agregada a pos.Folios.';
    END

    -- 2. Producto base de catálogo oculto para Pasteles para Eventos (si no existe)
    DECLARE @CatPastelesId INT = (
        SELECT TOP 1 [Id] FROM [pos].[Categorias] WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'PASTELES'
    );
    IF @CatPastelesId IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM [pos].[Productos] WHERE [Codigo] = N'27999' OR UPPER(LTRIM(RTRIM([Nombre]))) = N'PASTEL PARA EVENTO')
    BEGIN
        INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo], [Icono])
        VALUES (N'27999', N'PASTEL PARA EVENTO', 0.00, @CatPastelesId, 1, 1, N'pastel');
        PRINT 'Producto PASTEL PARA EVENTO ($0.00) creado en categoría PASTELES.';
    END

    -- 3. Índice auxiliar en pos.FolioPagos para consultas de Cortes X/Z por EsAnticipo
    IF OBJECT_ID(N'pos.FolioPagos', N'U') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_FolioPagos_EsAnticipo_Fecha' AND object_id = OBJECT_ID(N'pos.FolioPagos'))
    BEGIN
        CREATE INDEX [IX_FolioPagos_EsAnticipo_Fecha] ON [pos].[FolioPagos]([EsAnticipo], [FechaPago]) INCLUDE ([MetodoPago], [Monto]);
        PRINT 'Índice IX_FolioPagos_EsAnticipo_Fecha creado.';
    END

    COMMIT TRANSACTION;
    PRINT 'Script 08_bloque_c_pasteles_eventos_anticipos.sql ejecutado correctamente.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/*
===============================================================================
  SECCIÓN DE ROLLBACK MANUAL (Solo ejecutar si se desea revertir)
===============================================================================
BEGIN TRANSACTION;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_FolioPagos_EsAnticipo_Fecha' AND object_id = OBJECT_ID(N'pos.FolioPagos'))
    DROP INDEX [IX_FolioPagos_EsAnticipo_Fecha] ON [pos].[FolioPagos];

DELETE FROM [pos].[Productos]
WHERE [Codigo] = N'27999' AND UPPER(LTRIM(RTRIM([Nombre]))) = N'PASTEL PARA EVENTO'
  AND NOT EXISTS (SELECT 1 FROM [pos].[FolioDetalles] d WHERE d.[ProductoId] = [pos].[Productos].[Id]);

IF COL_LENGTH('pos.Folios', 'ClienteCruces') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [ClienteCruces];
COMMIT TRANSACTION;
*/
