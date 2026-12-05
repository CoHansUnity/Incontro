USE [PanaderiaPOS_DB];
GO

IF OBJECT_ID(N'admin.CK_admin_Usuarios_Rol', N'C') IS NOT NULL
BEGIN
    ALTER TABLE [admin].[Usuarios] DROP CONSTRAINT [CK_admin_Usuarios_Rol];
END
GO

UPDATE [admin].[Usuarios]
SET [Rol] = N'Administrador'
WHERE [Rol] = N'Maestro';
GO

ALTER TABLE [admin].[Usuarios]
    ADD CONSTRAINT [CK_admin_Usuarios_Rol]
    CHECK ([Rol] IN (N'Cajera', N'Administrador', N'SuperAdmin'));
GO
