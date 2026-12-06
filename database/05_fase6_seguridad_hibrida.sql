-- Fase 6: Seguridad Híbrida, Terminales Autorizadas y Códigos de Vinculación
USE [PanaderiaPOS_DB];
GO

IF COL_LENGTH('admin.Usuarios', 'Username') IS NULL
BEGIN
    ALTER TABLE [admin].[Usuarios]
        ADD [Username] NVARCHAR(60) NULL;
END
GO

IF COL_LENGTH('admin.Usuarios', 'PasswordHash') IS NULL
BEGIN
    ALTER TABLE [admin].[Usuarios]
        ADD [PasswordHash] NVARCHAR(256) NULL;
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'UQ_Admin_Usuarios_Username'
      AND object_id = OBJECT_ID(N'admin.Usuarios')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Admin_Usuarios_Username]
        ON [admin].[Usuarios]([Username])
        WHERE [Username] IS NOT NULL;
END
GO

IF OBJECT_ID(N'admin.TerminalesAutorizadas', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[TerminalesAutorizadas] (
        [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [NombreTerminal] NVARCHAR(100) NOT NULL,
        [TokenHash] NVARCHAR(256) NOT NULL UNIQUE,
        [UserAgentResumen] NVARCHAR(250) NOT NULL,
        [IpRegistro] NVARCHAR(64) NOT NULL,
        [Activa] BIT NOT NULL CONSTRAINT [DF_TerminalesAutorizadas_Activa] DEFAULT (1),
        [FechaRegistro] DATETIME2 NOT NULL CONSTRAINT [DF_TerminalesAutorizadas_FechaRegistro] DEFAULT (SYSUTCDATETIME()),
        [UltimoAcceso] DATETIME2 NULL
    );
END
GO

IF OBJECT_ID(N'admin.CodigosVinculacion', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[CodigosVinculacion] (
        [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [CodigoHash] NVARCHAR(256) NOT NULL UNIQUE,
        [NombreTerminalSugerido] NVARCHAR(100) NOT NULL,
        [ExpiraEn] DATETIME2 NOT NULL,
        [Usado] BIT NOT NULL CONSTRAINT [DF_CodigosVinculacion_Usado] DEFAULT (0),
        [TerminalIdVinculada] INT NULL,
        [CreadoPor] NVARCHAR(100) NOT NULL
    );
END
GO
