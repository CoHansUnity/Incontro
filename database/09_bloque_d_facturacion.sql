/*
===============================================================================
  Incontro (PanaderiaPOS_DB) — Punto 9 (v83)
  Ciclo completo de facturación en pos.Folios:
  - RequiereFactura (ya existente, asegurado BIT NOT NULL DEFAULT 0)
  - FacturaEmitida BIT NOT NULL DEFAULT 0
  - FechaSolicitudFactura DATETIME2 NULL
  - FechaFacturaEmitida DATETIME2 NULL
  - FacturaNombre NVARCHAR(180) NULL
  - FacturaTelefono NVARCHAR(20) NULL
  - Índice filtrado IX_Folios_FacturasPendientes
  Script 100% idempotente. Incluye sección de ROLLBACK al final.
===============================================================================
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH('pos.Folios', 'RequiereFactura') IS NULL
        ALTER TABLE [pos].[Folios] ADD [RequiereFactura] BIT NOT NULL CONSTRAINT [DF_Folios_RequiereFactura] DEFAULT (0);

    IF COL_LENGTH('pos.Folios', 'FacturaEmitida') IS NULL
        ALTER TABLE [pos].[Folios] ADD [FacturaEmitida] BIT NOT NULL CONSTRAINT [DF_Folios_FacturaEmitida] DEFAULT (0);

    IF COL_LENGTH('pos.Folios', 'FechaSolicitudFactura') IS NULL
        ALTER TABLE [pos].[Folios] ADD [FechaSolicitudFactura] DATETIME2 NULL;

    IF COL_LENGTH('pos.Folios', 'FechaFacturaEmitida') IS NULL
        ALTER TABLE [pos].[Folios] ADD [FechaFacturaEmitida] DATETIME2 NULL;

    IF COL_LENGTH('pos.Folios', 'FacturaNombre') IS NULL
        ALTER TABLE [pos].[Folios] ADD [FacturaNombre] NVARCHAR(180) NULL;

    IF COL_LENGTH('pos.Folios', 'FacturaTelefono') IS NULL
        ALTER TABLE [pos].[Folios] ADD [FacturaTelefono] NVARCHAR(20) NULL;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE name = N'IX_Folios_FacturasPendientes'
          AND object_id = OBJECT_ID(N'pos.Folios')
    )
    BEGIN
        EXEC(N'
            CREATE INDEX [IX_Folios_FacturasPendientes]
            ON [pos].[Folios]([RequiereFactura], [FacturaEmitida], [FechaSolicitudFactura])
            WHERE [RequiereFactura] = 1 AND [FacturaEmitida] = 0;
        ');
        PRINT 'Índice filtrado IX_Folios_FacturasPendientes creado.';
    END

    COMMIT TRANSACTION;
    PRINT 'Script 09_bloque_d_facturacion.sql ejecutado correctamente.';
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
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Folios_FacturasPendientes' AND object_id = OBJECT_ID(N'pos.Folios'))
    DROP INDEX [IX_Folios_FacturasPendientes] ON [pos].[Folios];

IF COL_LENGTH('pos.Folios', 'FacturaTelefono') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FacturaTelefono];
IF COL_LENGTH('pos.Folios', 'FacturaNombre') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FacturaNombre];
IF COL_LENGTH('pos.Folios', 'FechaFacturaEmitida') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FechaFacturaEmitida];
IF COL_LENGTH('pos.Folios', 'FechaSolicitudFactura') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FechaSolicitudFactura];
IF COL_LENGTH('pos.Folios', 'FacturaEmitida') IS NOT NULL
BEGIN
    DECLARE @df NVARCHAR(128);
    SELECT @df = d.name FROM sys.default_constraints d
    INNER JOIN sys.columns c ON d.parent_object_id = c.object_id AND d.parent_column_id = c.column_id
    WHERE d.parent_object_id = OBJECT_ID(N'pos.Folios') AND c.name = N'FacturaEmitida';
    IF @df IS NOT NULL EXEC(N'ALTER TABLE [pos].[Folios] DROP CONSTRAINT [' + @df + N'];');
    ALTER TABLE [pos].[Folios] DROP COLUMN [FacturaEmitida];
END
COMMIT TRANSACTION;
*/
