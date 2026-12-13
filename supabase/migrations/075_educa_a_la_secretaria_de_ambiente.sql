-- ============================================================
-- MIGRACION 075: la ficha prioritaria EDUCÁ pasa a la Secretaría de Ambiente — 13.12
-- OJO (13.12): no se corrió. La Secretaría ya tenía su EDUCÁ y la de la
-- Dirección estaba vacía: la 076 la dio de baja. Correrla ahora no hace nada.
-- ============================================================
-- Pedido (13.12), con captura de "Proyectos prioritarios · Dirección de
-- Ambiente": "El EDUCÁ no es un proyecto de la Dirección de Ambiente, es de la
-- Secretaría de Ambiente".
--
-- No es un error de la pantalla: cada ficha prioritaria guarda su área
-- (proyecto_prioritario.unidad_id) y la pantalla lista las del área. EDUCÁ se
-- generó con la Dirección de Ambiente como área. La Secretaría de Ambiente
-- (SEC07) tiene proyectos prioritarios desde la 064, así que alcanza con
-- cambiarle el área a la ficha. Todo lo cargado en ella (metas, indicadores,
-- historial, justificación) viaja con la ficha.
--
-- Después de esto la ficha la ven y la editan la Secretaría y sus
-- coordinadores, y Planificación. La Dirección de Ambiente deja de editarla.
--
-- CUÁNDO NO HACE NADA (y avisa con un NOTICE):
--  - si en la Dirección no hay exactamente una ficha 2027 que empiece con
--    "EDUC";
--  - si la Secretaría ya tiene una ficha "EDUC...": habría dos y hay que
--    decidir a mano cuál queda;
--  - si la ficha está vinculada a un proyecto 2026 de la Dirección: entonces
--    sí era de la Dirección, y hay que preguntar antes de moverla. Si está
--    vinculada a uno de la Secretaría, o a ninguno, se mueve.
--
-- Formato para el editor SQL del Studio o psql: un bloque DO (atómico).
-- Idempotente: una vez movida, no encuentra nada en la Dirección.
--
-- ANTES, para ver las fichas EDUC de Ambiente y a qué proyecto apuntan:
--   SELECT f.id, f.nombre, u.nombre AS area, p.nombre AS proyecto_2026, pu.nombre AS area_del_proyecto FROM public.proyecto_prioritario f JOIN public.unidad_organizacional u ON u.id = f.unidad_id LEFT JOIN public.proyecto p ON p.id = f.proyecto_id LEFT JOIN public.unidad_organizacional pu ON pu.id = p.unidad_id WHERE f.deleted_at IS NULL AND f.anio = 2027 AND f.nombre ILIKE 'EDUC%' AND (u.codigo = 'SEC07' OR u.parent_id = (SELECT id FROM public.unidad_organizacional WHERE codigo = 'SEC07'));
--
-- DESPUÉS, la misma consulta: la ficha tiene que salir con area = "Secretaria de
-- Ambiente y Desarrollo Sustentable".
--
-- PARA VOLVER ATRÁS: UPDATE public.proyecto_prioritario SET unidad_id = '<id de la Dirección de Ambiente>' WHERE id = '<id de la ficha que muestra el NOTICE>';
-- ============================================================

DO $migracion$
DECLARE
  v_sec      uuid;
  v_dir      uuid;
  v_ficha    uuid;
  v_nombre   text;
  v_proy_uni uuid;
  v_cuantas  int;
BEGIN
  SELECT id INTO v_sec FROM public.unidad_organizacional WHERE codigo = 'SEC07' AND activa;
  SELECT id INTO v_dir FROM public.unidad_organizacional
   WHERE parent_id = v_sec AND activa AND nombre ILIKE 'Direcci_n de Ambiente';
  IF v_sec IS NULL OR v_dir IS NULL THEN
    RAISE NOTICE 'No se encontró la Secretaría de Ambiente (SEC07) o su Dirección de Ambiente. No se movió nada.';
    RETURN;
  END IF;

  SELECT count(*) INTO v_cuantas FROM public.proyecto_prioritario
   WHERE unidad_id = v_dir AND anio = 2027 AND deleted_at IS NULL AND nombre ILIKE 'EDUC%';
  IF v_cuantas <> 1 THEN
    RAISE NOTICE 'La Dirección de Ambiente tiene % fichas que empiezan con EDUC (se esperaba 1). No se movió nada.', v_cuantas;
    RETURN;
  END IF;

  SELECT f.id, f.nombre, p.unidad_id INTO v_ficha, v_nombre, v_proy_uni
    FROM public.proyecto_prioritario f
    LEFT JOIN public.proyecto p ON p.id = f.proyecto_id AND p.deleted_at IS NULL
   WHERE f.unidad_id = v_dir AND f.anio = 2027 AND f.deleted_at IS NULL AND f.nombre ILIKE 'EDUC%';

  IF EXISTS (SELECT 1 FROM public.proyecto_prioritario
              WHERE unidad_id = v_sec AND anio = 2027 AND deleted_at IS NULL AND nombre ILIKE 'EDUC%') THEN
    RAISE NOTICE 'La Secretaría ya tiene una ficha EDUC: quedarían dos. No se movió nada (ficha de la Dirección: %).', v_ficha;
    RETURN;
  END IF;

  IF v_proy_uni IS NOT NULL AND v_proy_uni <> v_sec THEN
    RAISE NOTICE 'La ficha % está vinculada a un proyecto 2026 que no es de la Secretaría. No se movió nada.', v_ficha;
    RETURN;
  END IF;

  UPDATE public.proyecto_prioritario SET unidad_id = v_sec WHERE id = v_ficha;
  RAISE NOTICE 'Movida a la Secretaría de Ambiente: "%" (ficha %).', v_nombre, v_ficha;
END
$migracion$;
