USE [PanaderiaPOS_DB];
GO

IF COL_LENGTH(N'admin.Usuarios', N'Username') IS NULL
BEGIN
    ALTER TABLE [admin].[Usuarios]
        ADD [Username] NVARCHAR(60) NULL,
            [PasswordHash] NVARCHAR(256) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_admin_Usuarios_Username' AND object_id = OBJECT_ID(N'admin.Usuarios'))
BEGIN
    CREATE UNIQUE INDEX [UX_admin_Usuarios_Username]
        ON [admin].[Usuarios] ([Username])
        WHERE [Username] IS NOT NULL;
END
GO

IF OBJECT_ID(N'admin.TerminalesAutorizadas', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[TerminalesAutorizadas] (
        [Id]               INT IDENTITY(1,1) NOT NULL,
        [NombreTerminal]   NVARCHAR(100)     NOT NULL,
        [TokenHash]        NVARCHAR(256)     NOT NULL,
        [UserAgentResumen] NVARCHAR(250)     NULL,
        [IpRegistro]       NVARCHAR(64)      NULL,
        [Activa]           BIT               NOT NULL CONSTRAINT [DF_TerminalesAutorizadas_Activa] DEFAULT (1),
        [FechaRegistro]    DATETIME2(0)      NOT NULL CONSTRAINT [DF_TerminalesAutorizadas_FechaRegistro] DEFAULT (SYSDATETIME()),
        [UltimoAcceso]     DATETIME2(0)      NULL,
        CONSTRAINT [PK_admin_TerminalesAutorizadas] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_admin_TerminalesAutorizadas_TokenHash] UNIQUE ([TokenHash])
    );
END
GO

IF OBJECT_ID(N'admin.CodigosVinculacion', N'U') IS NULL
BEGIN
    CREATE TABLE [admin].[CodigosVinculacion] (
        [Id]                     INT IDENTITY(1,1) NOT NULL,
        [CodigoHash]             NVARCHAR(256)     NOT NULL,
        [NombreTerminalSugerido] NVARCHAR(100)     NOT NULL,
        [ExpiraEn]               DATETIME2(0)      NOT NULL,
        [Usado]                  BIT               NOT NULL CONSTRAINT [DF_CodigosVinculacion_Usado] DEFAULT (0),
        [TerminalIdVinculada]    INT               NULL,
        [CreadoPor]              NVARCHAR(100)     NOT NULL,
        CONSTRAINT [PK_admin_CodigosVinculacion] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_admin_CodigosVinculacion_CodigoHash] UNIQUE ([CodigoHash])
    );
END
GO
