-- ============================================================================
-- Fase 3 (v106): Validacion de Pagos en Caja (TomaOrdenes -> PendienteValidacionCaja)
-- Script idempotente para PanaderiaPOS_DB (Nodo A).
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

-- 1. Ampliar [pos].[Folios].[Estado] a NVARCHAR(30) para admitir 'PendienteValidacionCaja' (23 chars)
IF COL_LENGTH(N'pos.Folios', N'Estado') < 60
BEGIN
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_PendienteValidacionCaja')
        DROP INDEX [IX_pos_Folios_PendienteValidacionCaja] ON [pos].[Folios];
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_UsuarioVendedor_Fecha')
        DROP INDEX [IX_pos_Folios_UsuarioVendedor_Fecha] ON [pos].[Folios];
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_Estado_FechaCreacion')
        DROP INDEX [IX_pos_Folios_Estado_FechaCreacion] ON [pos].[Folios];
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_Folios_FechaCreacion_Estado')
        DROP INDEX [IX_Folios_FechaCreacion_Estado] ON [pos].[Folios];
    IF OBJECT_ID(N'pos.CK_pos_Folios_Estado', N'C') IS NOT NULL
        ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_Estado];

    ALTER TABLE [pos].[Folios] ALTER COLUMN [Estado] NVARCHAR(30) NOT NULL;

    CREATE NONCLUSTERED INDEX [IX_pos_Folios_Estado_FechaCreacion]
    ON [pos].[Folios]([Estado], [FechaCreacion] DESC);

    CREATE NONCLUSTERED INDEX [IX_Folios_FechaCreacion_Estado]
    ON [pos].[Folios]([FechaCreacion], [Estado]);

    IF COL_LENGTH(N'pos.Folios', N'UsuarioVendedorId') IS NOT NULL
    BEGIN
        CREATE NONCLUSTERED INDEX [IX_pos_Folios_UsuarioVendedor_Fecha]
        ON [pos].[Folios]([UsuarioVendedorId], [FechaCreacion])
        INCLUDE ([Estado], [Subtotal]);
    END;
END;
GO

-- 1b. Actualizar CHECK constraint CK_pos_Folios_Estado para incluir 'PendienteValidacionCaja'
IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'pos.Folios')
      AND cc.name = N'CK_pos_Folios_Estado'
      AND cc.definition LIKE N'%PendienteValidacionCaja%'
)
BEGIN
    IF OBJECT_ID(N'pos.CK_pos_Folios_Estado', N'C') IS NOT NULL
    BEGIN
        ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_Estado];
    END;

    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [CK_pos_Folios_Estado]
    CHECK ([Estado] IN (N'Abierta', N'EnRuta', N'Pagada', N'Cancelada', N'PendienteValidacionCaja'));
END;
GO

-- 2. Columnas de validacion en caja sobre [pos].[Folios]
IF COL_LENGTH(N'pos.Folios', N'MetodoPagoReportado') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] ADD [MetodoPagoReportado] NVARCHAR(30) NULL;
END;

IF COL_LENGTH(N'pos.Folios', N'ValidadoPorCaja') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
    ADD [ValidadoPorCaja] BIT NOT NULL
        CONSTRAINT [DF_pos_Folios_ValidadoPorCaja] DEFAULT (1);
END;

IF COL_LENGTH(N'pos.Folios', N'FechaValidacionCaja') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] ADD [FechaValidacionCaja] DATETIME2 NULL;
END;

IF COL_LENGTH(N'pos.Folios', N'UsuarioValidaCajaId') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] ADD [UsuarioValidaCajaId] INT NULL;
END;
GO

IF OBJECT_ID(N'pos.FK_pos_Folios_UsuarioValidaCaja', N'F') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios] WITH CHECK
    ADD CONSTRAINT [FK_pos_Folios_UsuarioValidaCaja]
    FOREIGN KEY ([UsuarioValidaCajaId]) REFERENCES [admin].[Usuarios]([Id]);
END;
GO

-- 3. Indice filtrado para consultas rapidas de bandeja PendienteValidacionCaja
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'pos.Folios')
      AND name = N'IX_pos_Folios_PendienteValidacionCaja'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_pos_Folios_PendienteValidacionCaja]
    ON [pos].[Folios]([FechaCreacion] DESC)
    INCLUDE ([NumeroFolioConsecutivo], [Subtotal], [NombreClienteOrden], [MetodoPagoReportado], [UsuarioVendedorId])
    WHERE [Estado] = N'PendienteValidacionCaja';
END;
GO

-- Verificacion
SELECT
    cc.name AS CheckConstraint,
    cc.definition
FROM sys.check_constraints cc
WHERE cc.parent_object_id = OBJECT_ID(N'pos.Folios')
  AND cc.name = N'CK_pos_Folios_Estado';

SELECT
    COL_LENGTH(N'pos.Folios', N'MetodoPagoReportado') AS ColMetodoReportado,
    COL_LENGTH(N'pos.Folios', N'ValidadoPorCaja') AS ColValidadoPorCaja,
    COL_LENGTH(N'pos.Folios', N'FechaValidacionCaja') AS ColFechaValidacion,
    COL_LENGTH(N'pos.Folios', N'UsuarioValidaCajaId') AS ColUsuarioValida;
GO

/*
-- ============================================================================
-- ROLLBACK (solo si es necesario revertir Fase 3 v106)
-- ============================================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'pos.Folios') AND name = N'IX_pos_Folios_PendienteValidacionCaja')
    DROP INDEX [IX_pos_Folios_PendienteValidacionCaja] ON [pos].[Folios];

IF OBJECT_ID(N'pos.FK_pos_Folios_UsuarioValidaCaja', N'F') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [FK_pos_Folios_UsuarioValidaCaja];

IF COL_LENGTH(N'pos.Folios', N'UsuarioValidaCajaId') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [UsuarioValidaCajaId];

IF COL_LENGTH(N'pos.Folios', N'FechaValidacionCaja') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [FechaValidacionCaja];

IF OBJECT_ID(N'pos.DF_pos_Folios_ValidadoPorCaja', N'D') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [DF_pos_Folios_ValidadoPorCaja];

IF COL_LENGTH(N'pos.Folios', N'ValidadoPorCaja') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [ValidadoPorCaja];

IF COL_LENGTH(N'pos.Folios', N'MetodoPagoReportado') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP COLUMN [MetodoPagoReportado];

IF OBJECT_ID(N'pos.CK_pos_Folios_Estado', N'C') IS NOT NULL
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_Estado];

ALTER TABLE [pos].[Folios] WITH CHECK
ADD CONSTRAINT [CK_pos_Folios_Estado]
CHECK ([Estado] IN (N'Abierta', N'EnRuta', N'Pagada', N'Cancelada'));
*/
