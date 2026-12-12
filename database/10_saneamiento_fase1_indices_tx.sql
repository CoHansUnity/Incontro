-- =============================================================================
-- 10_saneamiento_fase1_indices_tx.sql
-- Fase 1 de Saneamiento Técnico (v88):
--   1. Índice único filtrado en pos.TurnosCaja para evitar dos turnos abiertos
--   2. Índices faltantes en CortesCaja, TurnosCaja y MovimientosCaja
--   3. Eliminación segura de índices duplicados en admin.Usuarios y pos.Folios
-- 100% idempotente.
-- =============================================================================

SET NOCOUNT ON;

-- 1. Verificar que no existan dos turnos abiertos simultáneos antes de crear UX
IF (SELECT COUNT(1) FROM [pos].[TurnosCaja] WHERE [Estado] = N'Abierto') > 1
BEGIN
    RAISERROR(N'Existen múltiples turnos con Estado = ''Abierto'' en pos.TurnosCaja. Resuelva manualmente antes de crear UX_TurnosCaja_UnicoAbierto.', 16, 1);
    RETURN;
END

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[TurnosCaja]')
      AND name = N'UX_TurnosCaja_UnicoAbierto'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UX_TurnosCaja_UnicoAbierto]
        ON [pos].[TurnosCaja] ([Estado])
        WHERE ([Estado] = N'Abierto');
END
GO

-- 2. Índices faltantes de alto impacto
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[CortesCaja]')
      AND name = N'IX_CortesCaja_Tipo_Fecha'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_CortesCaja_Tipo_Fecha]
        ON [pos].[CortesCaja] ([TipoCorte] ASC, [FechaCorte] DESC, [Id] DESC);
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[TurnosCaja]')
      AND name = N'IX_TurnosCaja_Estado'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_TurnosCaja_Estado]
        ON [pos].[TurnosCaja] ([Estado] ASC, [Id] DESC);
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[MovimientosCaja]')
      AND name = N'IX_MovimientosCaja_TurnoId'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IX_MovimientosCaja_TurnoId]
        ON [pos].[MovimientosCaja] ([TurnoId] ASC, [FechaCreacion] DESC);
END
GO

-- 3. Eliminación segura de índices redundantes (solo si NO son PK ni UNIQUE CONSTRAINT)
IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[admin].[Usuarios]')
      AND name = N'UQ_Admin_Usuarios_Username'
      AND is_primary_key = 0
      AND is_unique_constraint = 0
)
AND EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[admin].[Usuarios]')
      AND name = N'UX_admin_Usuarios_Username'
)
BEGIN
    DROP INDEX [UQ_Admin_Usuarios_Username] ON [admin].[Usuarios];
END
GO

IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[Folios]')
      AND name = N'IX_Folios_NumeroFolioConsecutivo'
      AND is_primary_key = 0
      AND is_unique_constraint = 0
)
AND EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'[pos].[Folios]')
      AND name = N'UQ_pos_Folios_NumeroFolioConsecutivo'
)
BEGIN
    DROP INDEX [IX_Folios_NumeroFolioConsecutivo] ON [pos].[Folios];
END
GO

/*
-- =============================================================================
-- ROLLBACK (comentado)
-- =============================================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[TurnosCaja]') AND name = N'UX_TurnosCaja_UnicoAbierto')
    DROP INDEX [UX_TurnosCaja_UnicoAbierto] ON [pos].[TurnosCaja];

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[CortesCaja]') AND name = N'IX_CortesCaja_Tipo_Fecha')
    DROP INDEX [IX_CortesCaja_Tipo_Fecha] ON [pos].[CortesCaja];

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[TurnosCaja]') AND name = N'IX_TurnosCaja_Estado')
    DROP INDEX [IX_TurnosCaja_Estado] ON [pos].[TurnosCaja];

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[MovimientosCaja]') AND name = N'IX_MovimientosCaja_TurnoId')
    DROP INDEX [IX_MovimientosCaja_TurnoId] ON [pos].[MovimientosCaja];

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[admin].[Usuarios]') AND name = N'UQ_Admin_Usuarios_Username')
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Admin_Usuarios_Username] ON [admin].[Usuarios] ([Username]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[pos].[Folios]') AND name = N'IX_Folios_NumeroFolioConsecutivo')
    CREATE NONCLUSTERED INDEX [IX_Folios_NumeroFolioConsecutivo] ON [pos].[Folios] ([NumeroFolioConsecutivo]);
*/
