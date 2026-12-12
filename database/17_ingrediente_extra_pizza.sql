-- ============================================================================
-- v107: Ingrediente Extra estandarizado ($21.00) para Pizzas
-- Script idempotente para PanaderiaPOS_DB (Nodo A).
-- ============================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @CatIngredientesId INT;
SELECT TOP 1 @CatIngredientesId = [Id]
FROM [pos].[Categorias]
WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'INGREDIENTES';

IF @CatIngredientesId IS NULL
BEGIN
    RAISERROR('No existe la categoria INGREDIENTES en pos.Categorias.', 16, 1);
    RETURN;
END;

-- 1. Asegurar producto/modificador estandar 'Ingrediente Extra' con precio 21.00 y Activo = 1
IF EXISTS (
    SELECT 1
    FROM [pos].[Productos]
    WHERE [CategoriaId] = @CatIngredientesId
      AND UPPER(LTRIM(RTRIM([Nombre]))) = N'INGREDIENTE EXTRA'
)
BEGIN
    UPDATE [pos].[Productos]
    SET [Precio] = 21.00,
        [Activo] = 1
    WHERE [CategoriaId] = @CatIngredientesId
      AND UPPER(LTRIM(RTRIM([Nombre]))) = N'INGREDIENTE EXTRA';
END
ELSE
BEGIN
    INSERT INTO [pos].[Productos] ([Codigo], [Nombre], [Precio], [CategoriaId], [EsPrecioAbierto], [Activo])
    VALUES (N'11017', N'Ingrediente Extra', 21.00, @CatIngredientesId, 0, 1);
END;

-- 2. Desactivar cualquier especialidad de pizza dada de alta erroneamente con precio > 0 como extra
UPDATE [pos].[Productos]
SET [Activo] = 0
WHERE [CategoriaId] = @CatIngredientesId
  AND [Precio] > 0
  AND UPPER(LTRIM(RTRIM([Nombre]))) IN (
      N'ALDEANA', N'ALEMANA', N'ARIANA', N'CARNES FRIAS', N'CLASICA',
      N'ESPAÑOLA', N'ESPANOLA', N'HAWAIANA', N'ITALIANISIMA',
      N'MEXICANA', N'PEPERONI', N'TONNO', N'VEGETARIANA'
  );

-- Verificacion
SELECT [Id], [Codigo], [Nombre], [Precio], [Activo]
FROM [pos].[Productos]
WHERE [CategoriaId] = @CatIngredientesId
  AND ([Precio] > 0 OR UPPER([Nombre]) = N'INGREDIENTE EXTRA')
ORDER BY [Nombre];
GO

/*
-- ============================================================================
-- ROLLBACK (solo si es necesario revertir v107)
-- ============================================================================
DECLARE @CatId INT;
SELECT TOP 1 @CatId = [Id] FROM [pos].[Categorias] WHERE UPPER(LTRIM(RTRIM([Nombre]))) = N'INGREDIENTES';
IF @CatId IS NOT NULL
BEGIN
    DELETE FROM [pos].[Productos]
    WHERE [CategoriaId] = @CatId
      AND [Codigo] = N'11017'
      AND UPPER(LTRIM(RTRIM([Nombre]))) = N'INGREDIENTE EXTRA';
END;
*/
