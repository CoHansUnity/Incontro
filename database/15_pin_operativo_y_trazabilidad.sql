-- 15_pin_operativo_y_trazabilidad.sql
-- 1) Agrega UsuarioVendedorId INT NULL a [pos].[Folios] con FK hacia [admin].[Usuarios](Id) e índice compuesto.
-- 2) Agrega UsuarioRecibeId INT NULL a [pos].[FolioPagos] con FK hacia [admin].[Usuarios](Id).
-- 3) Inspecciona [admin].[Usuarios] activos para detectar posibles PINs duplicados (informativo).

SET NOCOUNT ON;

IF OBJECT_ID(N'[pos].[Folios]', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'pos.Folios', N'UsuarioVendedorId') IS NULL
    BEGIN
        ALTER TABLE [pos].[Folios]
            ADD [UsuarioVendedorId] INT NULL;
    END

    IF OBJECT_ID(N'[pos].[FK_pos_Folios_UsuarioVendedor]', N'F') IS NULL
    BEGIN
        ALTER TABLE [pos].[Folios]
            ADD CONSTRAINT [FK_pos_Folios_UsuarioVendedor]
            FOREIGN KEY ([UsuarioVendedorId]) REFERENCES [admin].[Usuarios]([Id]);
    END

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'[pos].[Folios]')
          AND name = N'IX_pos_Folios_UsuarioVendedor_Fecha'
    )
    BEGIN
        CREATE NONCLUSTERED INDEX [IX_pos_Folios_UsuarioVendedor_Fecha]
            ON [pos].[Folios]([UsuarioVendedorId], [FechaCreacion])
            INCLUDE ([Estado], [Subtotal]);
    END
END

IF OBJECT_ID(N'[pos].[FolioPagos]', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'pos.FolioPagos', N'UsuarioRecibeId') IS NULL
    BEGIN
        ALTER TABLE [pos].[FolioPagos]
            ADD [UsuarioRecibeId] INT NULL;
    END

    IF OBJECT_ID(N'[pos].[FK_pos_FolioPagos_UsuarioRecibe]', N'F') IS NULL
    BEGIN
        ALTER TABLE [pos].[FolioPagos]
            ADD CONSTRAINT [FK_pos_FolioPagos_UsuarioRecibe]
            FOREIGN KEY ([UsuarioRecibeId]) REFERENCES [admin].[Usuarios]([Id]);
    END
END

IF EXISTS (
    SELECT 1
    FROM [admin].[Usuarios]
    WHERE [Activo] = 1 AND [PinHash] IS NOT NULL
    GROUP BY [PinHash]
    HAVING COUNT(1) > 1
)
BEGIN
    PRINT N'ADVERTENCIA: Se detectaron usuarios activos con PinHash idéntico en [admin].[Usuarios].';
END
ELSE
BEGIN
    PRINT N'OK: Sin PinHash duplicados entre usuarios activos de [admin].[Usuarios].';
END
GO

/*
-- ============================================================
-- ROLLBACK (comentado)
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[Folios]') AND name = N'IX_pos_Folios_UsuarioVendedor_Fecha')
    DROP INDEX [IX_pos_Folios_UsuarioVendedor_Fecha] ON [pos].[Folios];

IF OBJECT_ID(N'[pos].[FK_pos_Folios_UsuarioVendedor]', N'F') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [FK_pos_Folios_UsuarioVendedor];

IF COL_LENGTH(N'pos.Folios', N'UsuarioVendedorId') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [UsuarioVendedorId];

IF OBJECT_ID(N'[pos].[FK_pos_FolioPagos_UsuarioRecibe]', N'F') IS NOT NULL
    ALTER TABLE [pos].[FolioPagos] DROP CONSTRAINT [FK_pos_FolioPagos_UsuarioRecibe];

IF COL_LENGTH(N'pos.FolioPagos', N'UsuarioRecibeId') IS NOT NULL
    ALTER TABLE [pos].[FolioPagos] DROP COLUMN [UsuarioRecibeId];
*/
