-- ============================================================
-- MIGRACION 070: fuera las Direcciones de Despacho — 09.12
-- ============================================================
-- Pedido de Planificación (09.12): "en el sistema aparecen las direcciones de
-- despacho, ellos no harán Planificación, las pueden eliminar del buscador".
-- Consultado si eran todas: "sí, todas".
--
-- Son las que agregó la 065, una por secretaría (DIR67, DIR70 a DIR74, DIR78,
-- DIR81, DIR84 a DIR86). DIR43, la de Atención Ciudadana, ya estaba inactiva.
--
-- No se borran: se DESACTIVAN, como DIR43. Todos los selectores y listados de
-- áreas leen solo las unidades activas (Panel, reportes, usuarios, POA 2027,
-- prioritarios, agenda, chat), así que dejan de aparecer en todos. Y si algún
-- día Despacho planifica, se vuelve a activar sin recrear nada.
--
-- Al 09.12 ninguna tiene nada cargado: 0 proyectos, 0 usuarios (ni como área
-- principal ni como adicional), 0 fichas de la POA 2027, 0 agendas y ninguna
-- unidad debajo. Igual el UPDATE lo vuelve a comprobar: una que para cuando
-- se corra esto tenga proyectos, usuarios, fichas o áreas debajo NO se toca,
-- para no dejar datos colgando de un área invisible.
--
-- Formato para el editor SQL del Studio: sin BEGIN/COMMIT. Idempotente: se
-- puede volver a correr.
--
-- DESPUÉS, para comprobar (tienen que salir las 12 con activa = false):
--   SELECT codigo, nombre, nombre_corto, activa FROM public.unidad_organizacional WHERE nombre ILIKE '%despacho%' OR nombre_corto ILIKE '%despacho%' ORDER BY codigo;
--
-- PARA VOLVER ATRÁS:
--   UPDATE public.unidad_organizacional SET activa = true WHERE codigo IN ('DIR67','DIR70','DIR71','DIR72','DIR73','DIR74','DIR78','DIR81','DIR84','DIR85','DIR86');
-- ============================================================

UPDATE public.unidad_organizacional u
SET activa = false
WHERE u.activa
  AND u.tipo = 'direccion'
  AND (u.nombre ILIKE '%despacho%' OR u.nombre_corto ILIKE '%despacho%')
  AND NOT EXISTS (
    SELECT 1 FROM public.proyecto p
    WHERE p.unidad_id = u.id AND p.deleted_at IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.perfil_usuario pu
    WHERE pu.unidad_id = u.id OR u.id = ANY (pu.unidades_extra)
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.ficha_prisma f
    WHERE f.unidad_id = u.id AND f.deleted_at IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.unidad_organizacional h
    WHERE h.parent_id = u.id AND h.activa
  );
