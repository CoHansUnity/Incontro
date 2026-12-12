-- 14_cliente_orden_y_rol_piso.sql
-- 1) Agrega rol 'TomaOrdenes' a CK_admin_Usuarios_Rol.
-- 2) Agrega NombreClienteOrden NVARCHAR(120) NULL a [pos].[Folios].
-- Idempotente y sin impacto en filas existentes.

SET NOCOUNT ON;

IF OBJECT_ID(N'[admin].[Usuarios]', N'U') IS NOT NULL
BEGIN
    IF OBJECT_ID(N'[admin].[CK_admin_Usuarios_Rol]', N'C') IS NOT NULL
    BEGIN
        ALTER TABLE [admin].[Usuarios]
            DROP CONSTRAINT [CK_admin_Usuarios_Rol];
    END

    ALTER TABLE [admin].[Usuarios] WITH CHECK
        ADD CONSTRAINT [CK_admin_Usuarios_Rol]
        CHECK ([Rol] IN (N'Cajera', N'TomaOrdenes', N'Administrador', N'SuperAdmin'));
END

IF OBJECT_ID(N'[pos].[Folios]', N'U') IS NOT NULL
   AND COL_LENGTH(N'pos.Folios', N'NombreClienteOrden') IS NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        ADD [NombreClienteOrden] NVARCHAR(120) NULL;
END
GO

/*
-- ============================================================
-- ROLLBACK (comentado)
-- ============================================================
IF OBJECT_ID(N'[pos].[Folios]', N'U') IS NOT NULL
   AND COL_LENGTH(N'pos.Folios', N'NombreClienteOrden') IS NOT NULL
BEGIN
    ALTER TABLE [pos].[Folios]
        DROP COLUMN [NombreClienteOrden];
END

IF OBJECT_ID(N'[admin].[CK_admin_Usuarios_Rol]', N'C') IS NOT NULL
BEGIN
    ALTER TABLE [admin].[Usuarios]
        DROP CONSTRAINT [CK_admin_Usuarios_Rol];
END

ALTER TABLE [admin].[Usuarios] WITH NOCHECK
    ADD CONSTRAINT [CK_admin_Usuarios_Rol]
    CHECK ([Rol] IN (N'Cajera', N'Administrador', N'SuperAdmin'));
*/
