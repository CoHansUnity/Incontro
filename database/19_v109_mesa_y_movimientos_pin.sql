-- Migración v109: Modalidad Mesa (Comer Aquí) y trazabilidad PIN en Movimientos de Caja
-- Idempotente y segura para re-ejecución.

USE [PanaderiaPOS_DB];
GO

-- 1. Ampliar CHECK constraint de [pos].[Folios].[TipoCanal] para admitir 'Mesa' y 'Para Llevar'
IF EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_pos_Folios_TipoCanal'
      AND parent_object_id = OBJECT_ID(N'pos.Folios')
)
BEGIN
    ALTER TABLE [pos].[Folios] DROP CONSTRAINT [CK_pos_Folios_TipoCanal];
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_pos_Folios_TipoCanal'
      AND parent_object_id = OBJECT_ID(N'pos.Folios')
)
BEGIN
    ALTER TABLE [pos].[Folios]
    ADD CONSTRAINT [CK_pos_Folios_TipoCanal]
    CHECK ([TipoCanal] IN (N'Mostrador', N'Domicilio', N'Mesa', N'Para Llevar'));
END
GO

-- 2. Trazabilidad de usuario que autoriza movimientos de caja con PIN
IF COL_LENGTH(N'pos.MovimientosCaja', N'UsuarioAutorizaId') IS NULL
BEGIN
    ALTER TABLE [pos].[MovimientosCaja]
    ADD [UsuarioAutorizaId] INT NULL;
END
GO

IF COL_LENGTH(N'pos.MovimientosCaja', N'UsuarioAutorizaNombre') IS NULL
BEGIN
    ALTER TABLE [pos].[MovimientosCaja]
    ADD [UsuarioAutorizaNombre] NVARCHAR(120) NULL;
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = N'FK_pos_MovimientosCaja_UsuarioAutoriza'
      AND parent_object_id = OBJECT_ID(N'pos.MovimientosCaja')
)
BEGIN
    ALTER TABLE [pos].[MovimientosCaja]
    ADD CONSTRAINT [FK_pos_MovimientosCaja_UsuarioAutoriza]
    FOREIGN KEY ([UsuarioAutorizaId]) REFERENCES [admin].[Usuarios]([Id]);
END
GO

/*
-- ROLLBACK MANUAL:
ALTER TABLE [pos].[MovimientosCaja] DROP CONSTRAINT IF EXISTS [FK_pos_MovimientosCaja_UsuarioAutoriza];
ALTER TABLE [pos].[MovimientosCaja] DROP COLUMN IF EXISTS [UsuarioAutorizaNombre];
ALTER TABLE [pos].[MovimientosCaja] DROP COLUMN IF EXISTS [UsuarioAutorizaId];
ALTER TABLE [pos].[Folios] DROP CONSTRAINT IF EXISTS [CK_pos_Folios_TipoCanal];
ALTER TABLE [pos].[Folios] ADD CONSTRAINT [CK_pos_Folios_TipoCanal] CHECK ([TipoCanal] IN (N'Mostrador', N'Domicilio'));
*/
