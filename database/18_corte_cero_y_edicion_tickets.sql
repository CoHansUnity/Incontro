-- ============================================================================
-- v108: Corte Z en $0.00 + Edicion Atomica de Tickets (Baja y Reemplazo)
-- Script idempotente para PanaderiaPOS_DB (Nodo A).
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

-- 1. Actualizar CHECK constraint CK_pos_Folios_Estado para incluir 'Reemplazada'
IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'pos.Folios')
      AND cc.name = N'CK_pos_Folios_Estado'
      AND cc.definition LIKE N'%Reemplazada%'
)
BEGIN
    IF OBJECT_ID(N'pos.CK_pos_Folios_Estado', N'C') IS NOT NULL
    BEGIN
        ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_Estado];
    END;

    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [CK_pos_Folios_Estado]
    CHECK ([Estado] IN (N'Abierta', N'EnRuta', N'Pagada', N'Cancelada', N'PendienteValidacionCaja', N'Reemplazada'));
END;
GO

-- 2. Columnas de trazabilidad de edicion sobre [pos].[Folios]
IF COL_LENGTH(N'pos.Folios', N'FolioOrigenId') IS NULL
    ALTER TABLE [pos].[Folios] ADD [FolioOrigenId] INT NULL;

IF COL_LENGTH(N'pos.Folios', N'FolioReemplazoId') IS NULL
    ALTER TABLE [pos].[Folios] ADD [FolioReemplazoId] INT NULL;

IF COL_LENGTH(N'pos.Folios', N'MotivoEdicion') IS NULL
    ALTER TABLE [pos].[Folios] ADD [MotivoEdicion] NVARCHAR(300) NULL;

IF COL_LENGTH(N'pos.Folios', N'UsuarioEditaId') IS NULL
    ALTER TABLE [pos].[Folios] ADD [UsuarioEditaId] INT NULL;

IF COL_LENGTH(N'pos.Folios', N'FechaEdicion') IS NULL
    ALTER TABLE [pos].[Folios] ADD [FechaEdicion] DATETIME2 NULL;
GO

IF OBJECT_ID(N'pos.FK_pos_Folios_FolioOrigen', N'F') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [FK_pos_Folios_FolioOrigen]
    FOREIGN KEY ([FolioOrigenId]) REFERENCES [pos].[Folios]([Id]);
END;

IF OBJECT_ID(N'pos.FK_pos_Folios_FolioReemplazo', N'F') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [FK_pos_Folios_FolioReemplazo]
    FOREIGN KEY ([FolioReemplazoId]) REFERENCES [pos].[Folios]([Id]);
END;

IF OBJECT_ID(N'pos.FK_pos_Folios_UsuarioEdita', N'F') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [FK_pos_Folios_UsuarioEdita]
    FOREIGN KEY ([UsuarioEditaId]) REFERENCES [admin].[Usuarios]([Id]);
END;
GO

-- 3. Indices por FechaCreacion y FolioOrigenId
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'pos.Folios')
      AND name = N'IX_pos_Folios_FechaCreacion_Desc'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_pos_Folios_FechaCreacion_Desc]
    ON [pos].[Folios]([FechaCreacion] DESC, [Id] DESC);
END;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'pos.Folios')
      AND name = N'IX_pos_Folios_FolioOrigenId'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_pos_Folios_FolioOrigenId]
    ON [pos].[Folios]([FolioOrigenId])
    WHERE [FolioOrigenId] IS NOT NULL;
END;
GO

-- Verificacion
SELECT cc.name AS CheckConstraint, cc.definition
FROM sys.check_constraints cc
WHERE cc.parent_object_id = OBJECT_ID(N'pos.Folios')
  AND cc.name = N'CK_pos_Folios_Estado';

SELECT
    COL_LENGTH(N'pos.Folios', N'FolioOrigenId') AS ColFolioOrigenId,
    COL_LENGTH(N'pos.Folios', N'FolioReemplazoId') AS ColFolioReemplazoId,
    COL_LENGTH(N'pos.Folios', N'MotivoEdicion') AS ColMotivoEdicion,
    COL_LENGTH(N'pos.Folios', N'UsuarioEditaId') AS ColUsuarioEditaId,
    COL_LENGTH(N'pos.Folios', N'FechaEdicion') AS ColFechaEdicion;
GO

/*
-- ============================================================================
-- ROLLBACK (solo si es necesario revertir v108)
-- ============================================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_FolioOrigenId')
    DROP INDEX [IX_pos_Folios_FolioOrigenId] ON [pos].[Folios];

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_FechaCreacion_Desc')
    DROP INDEX [IX_pos_Folios_FechaCreacion_Desc] ON [pos].[Folios];

IF OBJECT_ID(N'pos.FK_pos_Folios_UsuarioEdita', N'F') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [FK_pos_Folios_UsuarioEdita];

IF OBJECT_ID(N'pos.FK_pos_Folios_FolioReemplazo', N'F') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [FK_pos_Folios_FolioReemplazo];

IF OBJECT_ID(N'pos.FK_pos_Folios_FolioOrigen', N'F') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [FK_pos_Folios_FolioOrigen];

IF COL_LENGTH(N'pos.Folios', N'FechaEdicion') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FechaEdicion];

IF COL_LENGTH(N'pos.Folios', N'UsuarioEditaId') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [UsuarioEditaId];

IF COL_LENGTH(N'pos.Folios', N'MotivoEdicion') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [MotivoEdicion];

IF COL_LENGTH(N'pos.Folios', N'FolioReemplazoId') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FolioReemplazoId];

IF COL_LENGTH(N'pos.Folios', N'FolioOrigenId') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FolioOrigenId];

IF OBJECT_ID(N'pos.CK_pos_Folios_Estado', N'C') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_Estado];

ALTER TABLE [pos].[Folios] WITH CHECK
ADD CONSTRAINT [CK_pos_Folios_Estado]
CHECK ([Estado] IN (N'Abierta', N'EnRuta', N'Pagada', N'Cancelada', N'PendienteValidacionCaja'));
*/
