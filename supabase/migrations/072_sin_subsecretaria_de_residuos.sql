-- ============================================================
-- MIGRACION 072: fuera la Subsecretaría de Gestión Integral de Residuos — 11.12
-- ============================================================
-- Planificación (11.12): "esa subse no existe y no se sabe cómo borrarla".
--
-- La creó la 065 a partir del organigrama de noviembre, bajo Ambiente (SEC07),
-- y le pasó las tres direcciones que colgaban directo de la secretaría: DIR44,
-- DIR45 y DIR46. Esto lo deshace:
--
-- 1. Las áreas que cuelgan de la subsecretaría vuelven a la Secretaría de
--    Ambiente. Como en la 065, mover una dirección no toca sus proyectos ni
--    sus usuarios.
--
-- 2. Los cortes guardados desde el 17.11 (el del T4 incluido) anotaron esa
--    subsecretaría en las filas de esas direcciones, y el informe de Ambiente
--    la mostraba como sección. Se le borra en esas filas: el proyecto queda
--    colgando directo de la secretaría, como el día que se cargó. No cambia
--    ningún número del corte, solo el agrupado.
--
-- 3. La subsecretaría se DESACTIVA, como las Direcciones de Despacho (070): no
--    sale más en ningún selector, listado, Panel, reporte ni POA 2027. Solo si
--    no tiene nada propio: proyectos, usuarios (área principal o adicional),
--    fichas de la POA 2027, proyectos prioritarios, textos de la POA ni áreas
--    activas debajo. Si algo de eso aparece, NO se toca y la comprobación de
--    abajo dice qué es.
--
-- Formato para el editor SQL del Studio: sin BEGIN/COMMIT. Idempotente: se
-- puede volver a correr.
--
-- DESPUÉS, para comprobar:
--   a) La subsecretaría, con activa = false y 0 áreas debajo:
--      SELECT u.nombre, u.activa, (SELECT count(*) FROM public.unidad_organizacional h WHERE h.parent_id = u.id) AS areas_debajo FROM public.unidad_organizacional u WHERE u.tipo = 'subsecretaria' AND u.nombre = 'Subsecretaría de Gestión Integral de Residuos';
--   b) Las tres direcciones, con padre la Secretaría de Ambiente:
--      SELECT d.codigo, d.nombre, p.nombre AS padre FROM public.unidad_organizacional d JOIN public.unidad_organizacional p ON p.id = d.parent_id WHERE d.codigo IN ('DIR44','DIR45','DIR46') ORDER BY d.codigo;
--   c) Si en a) sigue activa, qué tiene cargado:
--      SELECT (SELECT count(*) FROM public.proyecto WHERE unidad_id = u.id AND deleted_at IS NULL) AS proyectos, (SELECT count(*) FROM public.perfil_usuario WHERE unidad_id = u.id OR u.id = ANY (unidades_extra)) AS usuarios, (SELECT count(*) FROM public.ficha_prisma WHERE unidad_id = u.id AND deleted_at IS NULL) AS fichas, (SELECT count(*) FROM public.proyecto_prioritario WHERE unidad_id = u.id AND deleted_at IS NULL) AS prioritarios, (SELECT count(*) FROM public.poa_texto WHERE unidad_id = u.id AND deleted_at IS NULL) AS textos FROM public.unidad_organizacional u WHERE u.tipo = 'subsecretaria' AND u.nombre = 'Subsecretaría de Gestión Integral de Residuos';
--
-- PARA VOLVER ATRÁS:
--   UPDATE public.unidad_organizacional SET activa = true WHERE tipo = 'subsecretaria' AND nombre = 'Subsecretaría de Gestión Integral de Residuos';
--   UPDATE public.unidad_organizacional d SET parent_id = sub.id FROM public.unidad_organizacional sub WHERE sub.tipo = 'subsecretaria' AND sub.nombre = 'Subsecretaría de Gestión Integral de Residuos' AND d.codigo IN ('DIR44','DIR45','DIR46');
--   (las filas de los cortes no se restauran: se recuperan tomando el corte de nuevo)
-- ============================================================

-- 1. Lo que cuelga de la subsecretaría vuelve a la Secretaría de Ambiente.

UPDATE public.unidad_organizacional d
SET parent_id = sub.parent_id
FROM public.unidad_organizacional sub
JOIN public.unidad_organizacional s ON s.id = sub.parent_id AND s.codigo = 'SEC07'
WHERE sub.tipo = 'subsecretaria'
  AND sub.nombre = 'Subsecretaría de Gestión Integral de Residuos'
  AND d.parent_id = sub.id;

-- 2. Los cortes guardados dejan de agruparlas bajo la subsecretaría. Las filas
--    de proyectos cargados en la subsecretaría misma (si hubiera) no se tocan.

UPDATE public.corte_trimestral_proyecto c
SET subsecretaria_id = NULL, subsecretaria_nombre = NULL
FROM public.unidad_organizacional sub
JOIN public.unidad_organizacional s ON s.id = sub.parent_id AND s.codigo = 'SEC07'
WHERE sub.tipo = 'subsecretaria'
  AND sub.nombre = 'Subsecretaría de Gestión Integral de Residuos'
  AND c.subsecretaria_id = sub.id
  AND c.unidad_id IS DISTINCT FROM sub.id;

-- 3. La subsecretaría, desactivada si no tiene nada propio.

UPDATE public.unidad_organizacional u
SET activa = false
FROM public.unidad_organizacional s
WHERE s.id = u.parent_id
  AND s.codigo = 'SEC07'
  AND u.activa
  AND u.tipo = 'subsecretaria'
  AND u.nombre = 'Subsecretaría de Gestión Integral de Residuos'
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
    SELECT 1 FROM public.proyecto_prioritario pp
    WHERE pp.unidad_id = u.id AND pp.deleted_at IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.poa_texto t
    WHERE t.unidad_id = u.id AND t.deleted_at IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.unidad_organizacional h
    WHERE h.parent_id = u.id AND h.activa
  );
