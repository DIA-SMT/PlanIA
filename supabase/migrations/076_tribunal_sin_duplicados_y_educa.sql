-- ============================================================
-- MIGRACION 076: sin duplicados — Tribunal de Faltas y EDUCÁ — 13.12
-- ============================================================
-- Lo que apareció al revisar la base del VPS antes de correr la 075:
--
-- 1. TRIBUNAL DE FALTAS. Los 4 proyectos de su POA 2026 ya estaban en PlanIA
--    desde la importación de junio (Excel "poa 26 - indicadores"), pero en la
--    Dirección de Vía Pública (Secretaría de Ordenamiento y Convivencia):
--    PRY271..PRY274, con 15 metas y 23 indicadores, porque el Tribunal se creó
--    después (036). La 074 buscó duplicados solo dentro del Tribunal y creó
--    otra copia (PY-TF-001..004). Quedaron dos juegos.
--
--    Se queda con los ORIGINALES, que son los que tienen historia: los
--    indicadores, 3 cortes trimestrales cada uno, la imputación al Plan
--    Rector de PRY272 y PRY273 y una ficha 2027 propuesta cada uno.
--      a. PRY271..PRY274 pasan al Tribunal (mismo id: no se pierde nada).
--      b. Se completan con lo que trajo la 074 del libro, solo donde están
--         vacíos: descripción, fechas y metadata.libro_poa.
--      c. A PRY271 le faltan 2 de las 3 metas del libro (el Excel traía una):
--         se le pasan las de PY-TF-001 que no tiene. Los otros tres ya tienen
--         todas las del libro.
--      d. Sus 4 fichas 2027 (propuestas, sin meta) pasan también al Tribunal,
--         y se completan con la meta, la línea de base y el período del
--         libro, solo donde están vacías.
--      e. PY-TF-001..004 se dan de baja (deleted_at, como el botón Borrar de
--         la app), con sus metas. No tienen avances, indicadores, cortes,
--         fichas ni nada que las use: se comprueba antes.
--    Los cortes ya guardados no cambian: son la foto de cada trimestre, con
--    Vía Pública. El próximo los toma en el Tribunal.
--
-- 2. EDUCÁ. Hay dos fichas prioritarias 2027: una en la Secretaría de
--    Ambiente, cargada (creada el 13.11, editada el 01.12), y otra en la
--    Dirección de Ambiente, vacía (creada el 09.12, nunca editada). Se da de
--    baja la vacía. La 075 no movió nada justamente porque había dos.
--
-- CADA PARTE SE FRENA SOLA si los datos no son los esperados (avisa con
-- NOTICE y no toca nada de esa parte). Un solo bloque DO: atómico.
-- Idempotente.
--
-- DESPUÉS, para comprobar:
--   SELECT p.codigo, u.nombre AS area, p.fecha_inicio, (SELECT count(*) FROM public.meta m WHERE m.proyecto_id = p.id AND m.deleted_at IS NULL) AS metas, p.metadata ? 'libro_poa' AS con_libro, p.deleted_at IS NOT NULL AS baja FROM public.proyecto p JOIN public.unidad_organizacional u ON u.id = p.unidad_id WHERE p.codigo IN ('PRY271','PRY272','PRY273','PRY274','PY-TF-001','PY-TF-002','PY-TF-003','PY-TF-004') ORDER BY p.codigo;
--   SELECT u.nombre AS area, f.estado, left(f.programa, 50), f.meta_anual IS NOT NULL AS con_meta FROM public.ficha_prisma f JOIN public.unidad_organizacional u ON u.id = f.unidad_id JOIN public.proyecto p ON p.id = f.proyecto_origen_id WHERE p.codigo LIKE 'PRY27_';
--   SELECT f.id, u.nombre, f.deleted_at IS NOT NULL AS baja FROM public.proyecto_prioritario f JOIN public.unidad_organizacional u ON u.id = f.unidad_id WHERE f.nombre ILIKE 'EDUC%';
--
-- PARA VOLVER ATRÁS: los ids y los valores anteriores están en el resultado de
-- las consultas de arriba corridas antes. Las bajas se deshacen con
-- deleted_at = NULL; los traslados, con unidad_id = Vía Pública.
-- ============================================================

DO $migracion$
DECLARE
  v_tribunal uuid;
  v_via      uuid;
  v_par      record;
  v_n        int;
BEGIN
  SELECT id INTO v_tribunal FROM public.unidad_organizacional WHERE codigo = 'DIR60' AND activa;
  SELECT id INTO v_via FROM public.unidad_organizacional WHERE nombre = 'Dirección de Vía Pública' AND activa;

  -- ---------------------------------------------------------------------------
  -- 1. Tribunal de Faltas
  -- ---------------------------------------------------------------------------
  -- Los pares original / copia, por nombre. Tienen que ser exactamente 4, con
  -- el original en Vía Pública (o ya en el Tribunal, si se vuelve a correr) y
  -- la copia sin nada que la use.
  CREATE TEMP TABLE par ON COMMIT DROP AS
  SELECT o.id AS orig, c.id AS copia, o.codigo AS orig_cod, c.codigo AS copia_cod
    FROM public.proyecto c
    JOIN public.proyecto o ON lower(btrim(o.nombre)) = lower(btrim(c.nombre))
                          AND o.codigo IN ('PRY271','PRY272','PRY273','PRY274')
                          AND o.deleted_at IS NULL
   WHERE c.codigo IN ('PY-TF-001','PY-TF-002','PY-TF-003','PY-TF-004')
     AND c.unidad_id = v_tribunal
     AND c.deleted_at IS NULL
     AND o.unidad_id IN (v_via, v_tribunal);

  SELECT count(*) INTO v_n FROM par;
  IF v_tribunal IS NULL OR v_via IS NULL THEN
    RAISE NOTICE 'Parte 1: no se encontró el Tribunal (DIR60) o la Dirección de Vía Pública. No se tocó nada.';
  ELSIF v_n = 0 THEN
    RAISE NOTICE 'Parte 1: no hay copias PY-TF activas para unificar (¿ya se corrió?). No se tocó nada.';
  ELSIF v_n <> 4 THEN
    RAISE NOTICE 'Parte 1: se esperaban 4 pares original/copia y hay %. No se tocó nada.', v_n;
  ELSIF EXISTS (
    SELECT 1 FROM par p WHERE
         EXISTS (SELECT 1 FROM public.avance x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.avance x JOIN public.meta m ON m.id = x.meta_id WHERE m.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.indicador i JOIN public.meta m ON m.id = i.meta_id WHERE m.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.corte_trimestral_proyecto x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.ficha_prisma x WHERE x.proyecto_origen_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.proyecto_prioritario x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.proyecto_plan_rector x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.proyecto_pr_exclusion x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.plan_rector_vinculo_historial x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.actividad x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.hito x WHERE x.proyecto_id = p.copia)
      OR EXISTS (SELECT 1 FROM public.propuesta_carga x WHERE x.proyecto_id = p.copia)
  ) THEN
    RAISE NOTICE 'Parte 1: alguna copia PY-TF ya tiene datos cargados (avances, indicadores, fichas...). No se tocó nada.';
  ELSE
    -- a + b. Originales al Tribunal, completados con el libro donde están vacíos.
    UPDATE public.proyecto o
       SET unidad_id    = v_tribunal,
           descripcion  = COALESCE(NULLIF(btrim(o.descripcion), ''), c.descripcion),
           fecha_inicio = COALESCE(o.fecha_inicio, c.fecha_inicio),
           fecha_fin    = COALESCE(o.fecha_fin, c.fecha_fin),
           metadata     = CASE WHEN COALESCE(o.metadata, '{}'::jsonb) ? 'libro_poa' THEN o.metadata
                               ELSE COALESCE(o.metadata, '{}'::jsonb) || jsonb_build_object('libro_poa', c.metadata->'libro_poa', 'trasladado_desde', 'Dirección de Vía Pública (076)') END
      FROM par p JOIN public.proyecto c ON c.id = p.copia
     WHERE o.id = p.orig;

    -- c. Las metas del libro que el original no tiene. Se comparan los
    --    primeros 45 caracteres sin el "Lograr que" inicial: el Excel y el
    --    libro redactan igual la meta pero no siempre empiezan igual ("Lograr
    --    que el 100 % de jueces... reciban" / "El 100 % de jueces... reciben").
    --    Orden: el del libro. La única que trae el Excel en PRY271 es la 2.ª
    --    del libro, así que las otras van una antes y una después de ella.
    UPDATE public.meta m
       SET proyecto_id = p.orig,
           orden = (SELECT min(mo.orden) FROM public.meta mo WHERE mo.proyecto_id = p.orig AND mo.deleted_at IS NULL) + m.orden - 2,
           metadata = COALESCE(m.metadata, '{}'::jsonb) || '{"trasladada_desde_copia": true}'::jsonb
      FROM par p
     WHERE m.proyecto_id = p.copia
       AND m.deleted_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.meta mo
          WHERE mo.proyecto_id = p.orig AND mo.deleted_at IS NULL
            AND left(regexp_replace(lower(regexp_replace(btrim(mo.nombre), '\s+', ' ', 'g')), '^lograr que ', ''), 45)
              = left(regexp_replace(lower(regexp_replace(btrim(m.nombre), '\s+', ' ', 'g')), '^lograr que ', ''), 45)
       );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE 'Parte 1: metas del libro agregadas a los originales: %', v_n;

    -- d. Sus fichas 2027 al Tribunal, completadas con el libro donde están vacías.
    UPDATE public.ficha_prisma f
       SET unidad_id  = v_tribunal,
           meta_anual = COALESCE(NULLIF(btrim(f.meta_anual), ''), o.metadata->'libro_poa'->>'meta'),
           ancla      = COALESCE(NULLIF(btrim(f.ancla), ''), o.metadata->'libro_poa'->>'linea_base'),
           periodo    = COALESCE(NULLIF(btrim(f.periodo), ''), o.metadata->'libro_poa'->>'periodo'),
           relevancia = COALESCE(NULLIF(btrim(f.relevancia), ''), o.descripcion)
      FROM par p JOIN public.proyecto o ON o.id = p.orig
     WHERE f.proyecto_origen_id = p.orig
       AND f.anio = 2027
       AND f.unidad_id = v_via;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE 'Parte 1: fichas 2027 pasadas al Tribunal: %', v_n;

    -- e. Baja de las copias y de las metas que les quedaron.
    UPDATE public.meta SET deleted_at = now()
     WHERE proyecto_id IN (SELECT copia FROM par) AND deleted_at IS NULL;
    UPDATE public.proyecto SET deleted_at = now(), estado = 'cancelado'
     WHERE id IN (SELECT copia FROM par);

    FOR v_par IN SELECT * FROM par ORDER BY orig_cod LOOP
      RAISE NOTICE 'Parte 1: % queda en el Tribunal; % dado de baja.', v_par.orig_cod, v_par.copia_cod;
    END LOOP;
  END IF;

  -- ---------------------------------------------------------------------------
  -- 2. EDUCÁ: baja de la ficha vacía de la Dirección de Ambiente
  -- ---------------------------------------------------------------------------
  UPDATE public.proyecto_prioritario f
     SET deleted_at = now()
    FROM public.unidad_organizacional u
   WHERE u.id = f.unidad_id
     AND u.nombre ILIKE 'Direcci_n de Ambiente'
     AND u.parent_id = (SELECT id FROM public.unidad_organizacional WHERE codigo = 'SEC07')
     AND f.nombre ILIKE 'EDUC%' AND f.anio = 2027 AND f.deleted_at IS NULL
     -- vacía: nada escrito fuera de lo que trae una ficha nueva
     AND f.proyecto_id IS NULL AND f.diagnostico IS NULL AND f.unidad_medida IS NULL
     AND f.meta_anual IS NULL AND f.linea_base_total IS NULL AND f.linea_base_pendiente IS NULL
     AND f.updated_at < f.created_at + interval '1 minute'
     -- y la Secretaría tiene la suya
     AND EXISTS (
       SELECT 1 FROM public.proyecto_prioritario s
        WHERE s.unidad_id = (SELECT id FROM public.unidad_organizacional WHERE codigo = 'SEC07')
          AND s.nombre ILIKE 'EDUC%' AND s.anio = 2027 AND s.deleted_at IS NULL
     );
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'Parte 2: fichas EDUCÁ vacías dadas de baja en la Dirección de Ambiente: %', v_n;
END
$migracion$;
