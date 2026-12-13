-- ============================================================
-- MIGRACION 074: la POA 2026 del Tribunal de Faltas — 11.12
-- OJO (13.12): estos 4 proyectos ya estaban en Vía Pública (PRY271..274) y
-- esta migración los duplicó. La 076 los unificó: ver allí.
-- ============================================================
-- Pedido de Planificación (11.12): "nos faltó enviarles la POA del Tribunal de
-- Faltas [...] exportar solo lo del Tribunal de Faltas y ponerla en PlanIA para
-- que luego el director la revise y la haga como estamos haciendo
-- actualmente". Fuente: libro "FINAL POA 2026_Secretaria de Gobierno_OK
-- (10).pdf", páginas 47 a 52.
--
-- El Tribunal (DIR60) se creó en la 036, cuando los proyectos del 2026 ya
-- estaban importados, y nunca se le cargó ninguno. En septiembre el lector de
-- los libros (supabase/import/700) no lo separó de la Dirección de Vía Pública,
-- que es lo que va justo antes en el libro de Gobierno.
--
-- QUÉ HACE
--  1. Crea los 4 proyectos del libro en el Tribunal, en el período 2026, con
--     una meta por cada viñeta de "Metas" (15 en total). Igual que la
--     importación original: metas 'cuantitativo' sin valor objetivo, sin
--     indicadores y sin plazo. El director las cuantifica y les pone
--     indicadores desde la pantalla, como el resto.
--  2. Guarda en metadata.libro_poa la línea de base, las metas y el período del
--     libro, con el mismo formato que la carga de septiembre (710). Así el botón
--     "Traer del 2026" de la POA 2027 arma las fichas ya completas.
--  3. Arregla de paso lo que dejó mal la 710: al proyecto de Vía Pública
--     "Ordenamiento de venta de praliné y rubros similares" se le pegó en el
--     período el comienzo del capítulo del Tribunal. Se deja solo
--     "Mayo–Diciembre 2026. Evaluación: Trimestral." en el proyecto y en su
--     ficha 2027 si ya se trajo.
--
-- POR QUÉ NO GENERA CONFLICTOS
--  - No toca proyectos existentes: si el Tribunal ya tiene un proyecto con el
--    mismo nombre o el mismo código, ese se saltea. Volver a correrla no
--    duplica nada.
--  - El Panel no baja: una meta sin avance no cuenta en los promedios
--    (avanceAgregado y avanceGlobalPonderado ignoran las que no tienen dato), y
--    sin plazo no pasa a "vencida" el 31.12.
--  - No dispara avisos de "por vencer": esos salen de los indicadores, y no se
--    crea ninguno.
--  - Los cortes trimestrales ya guardados no cambian (son fotos). El del cuarto
--    trimestre los va a incluir, sin datos si el director no carga avances.
--  - La POA 2027 del Tribunal no cambia sola: los proyectos aparecen como
--    "Sin traer del 2026" hasta que el director los trae.
--
-- Formato para el editor SQL del Studio o psql: un solo bloque DO, que es
-- atómico (si algo falla, no queda nada a medias). Idempotente.
--
-- ANTES, para ver qué tiene hoy el Tribunal (lo normal: 0 proyectos 2026):
--   SELECT p.codigo, p.nombre, p.estado, pe.anio FROM public.proyecto p JOIN public.periodo pe ON pe.id = p.periodo_id JOIN public.unidad_organizacional u ON u.id = p.unidad_id WHERE u.codigo = 'DIR60' AND p.deleted_at IS NULL ORDER BY pe.anio, p.orden;
--   SELECT f.estado, f.programa FROM public.ficha_prisma f JOIN public.unidad_organizacional u ON u.id = f.unidad_id WHERE u.codigo = 'DIR60' AND f.anio = 2027;
--
-- DESPUÉS, para comprobar (4 filas, metas 3 / 7 / 3 / 4, con ficha del libro):
--   SELECT p.codigo, p.nombre, p.fecha_inicio, p.fecha_fin, (SELECT count(*) FROM public.meta m WHERE m.proyecto_id = p.id AND m.deleted_at IS NULL) AS metas, p.metadata->'libro_poa' IS NOT NULL AS con_ficha FROM public.proyecto p JOIN public.unidad_organizacional u ON u.id = p.unidad_id WHERE u.codigo = 'DIR60' AND p.codigo LIKE 'PY-TF-%' ORDER BY p.codigo;
--   SELECT nombre, metadata->'libro_poa'->>'periodo' AS periodo FROM public.proyecto WHERE nombre = 'Ordenamiento de venta de praliné y rubros similares';
--
-- PARA VOLVER ATRÁS (solo si el director todavía no les cargó avances):
--   DELETE FROM public.meta WHERE proyecto_id IN (SELECT p.id FROM public.proyecto p JOIN public.unidad_organizacional u ON u.id = p.unidad_id WHERE u.codigo = 'DIR60' AND p.codigo LIKE 'PY-TF-%' AND p.metadata->>'import_source' = 'libro_poa_2026_tribunal') AND NOT EXISTS (SELECT 1 FROM public.avance a WHERE a.meta_id = meta.id);
--   DELETE FROM public.proyecto p USING public.unidad_organizacional u WHERE u.id = p.unidad_id AND u.codigo = 'DIR60' AND p.codigo LIKE 'PY-TF-%' AND p.metadata->>'import_source' = 'libro_poa_2026_tribunal' AND NOT EXISTS (SELECT 1 FROM public.meta m WHERE m.proyecto_id = p.id);
-- ============================================================

DO $migracion$
DECLARE
  v_unidad  uuid;
  v_periodo uuid;
  v_py      jsonb;
  v_meta    text;
  v_id      uuid;
  v_orden   int;
  v_creados int := 0;
  v_libro   constant text := 'FINAL POA 2026_Secretaria de Gobierno_OK (10).pdf';
  v_datos   constant jsonb := $json$
  [
    {
      "codigo": "PY-TF-001",
      "nombre": "Fortalecimiento de la Gestión Jurisdiccional y Administrativa",
      "descripcion": "El proyecto tiene por objetivo optimizar la gestión jurisdiccional y administrativa del Tribunal Municipal de Faltas mediante la consolidación del esquema de descentralización, la estandarización de procedimientos y el fortalecimiento de la Oficina de Gestión Administrativa de Causas (OGAC), con el fin de mejorar la capacidad resolutiva, reducir tiempos de tramitación y garantizar mayor eficiencia institucional.",
      "inicio": "2026-01-01", "fin": "2026-12-31",
      "periodo": "Enero / Diciembre de 2026.",
      "linea_base": "● Relación entre sentencias dictadas (4.579) y actas ingresadas (97.495) en 2025 = 4,7%. ● Tiempo promedio de tramitación: 60 días.",
      "metas": [
        "Elevar la relación entre sentencias dictadas y actas ingresadas al 10,0 % en 2026.",
        "Disminuir el tiempo promedio de tramitación en un 50% (de 60 a 30 días).",
        "Consolidar el funcionamiento integral de la OGAC en la totalidad de los juzgados."
      ]
    },
    {
      "codigo": "PY-TF-002",
      "nombre": "Modernización Tecnológica y Digitalización de Expedientes",
      "descripcion": "El proyecto tiene por objetivo profundizar la modernización tecnológica del Tribunal mediante la implementación y expansión del Sistema Administrativo de Expedientes (SAE), la digitalización de procesos y la incorporación de herramientas tecnológicas que permitan mejorar la trazabilidad, seguridad de la información y eficiencia operativa.",
      "inicio": "2026-01-01", "fin": "2026-12-31",
      "periodo": "Enero / Diciembre 2026.",
      "linea_base": "● Implementación parcial del Sistema Administrativo de Expedientes (SAE) en 2025. ● Causas pendientes y nuevas sin digitalizar. ● Inexistencia de un sistema de respaldo y continuidad operativa para los sistemas críticos —que abarque desde la captación de la infracción hasta la creación de la cuenta judicial—. ● Falta de un módulo de pagos en el SAE. ● Imposibilidad de ofrecer al ciudadano un medio de pago a través de una página web institucional. ● Inexistencia de una cuenta contable única para el cobro de infracciones. ● Convenio del Municipio con ACARA con cláusulas poco convenientes para el municipio. ● Infraestructura tecnológica obsoleta y caída del sistema CIT.",
      "metas": [
        "Implementar el Sistema Administrativo de Expedientes (SAE) en el 100 % de las áreas al 31 de diciembre de 2026.",
        "Digitalizar al menos el 90 % de las causas pendientes y el 100 % de las nuevas causas.",
        "Desarrollar y poner en funcionamiento un sistema de respaldo y continuidad operativa para los sistemas críticos —que abarque desde la captación de la infracción hasta la creación de la cuenta judicial.",
        "Desarrollar y poner en funcionamiento el Módulo de Pagos del SAE y, luego, integrar medio de pago web institucional.",
        "Crear la Cuenta Contable Única para el cobro de infracciones.",
        "Revisar el Convenio del Municipio con ACARA y pactar cláusulas más convenientes para el municipio.",
        "Gestionar el aumento de la inversión en infraestructura tecnológica y, luego, ejecutar el Plan de inversiones."
      ]
    },
    {
      "codigo": "PY-TF-003",
      "nombre": "Mejora de la Atención Ciudadana y Canales Digitales",
      "descripcion": "El proyecto tiene por objetivo mejorar la atención a la ciudadanía mediante la ampliación y consolidación de canales digitales de consulta, notificación y pago, reduciendo la presencialidad innecesaria y promoviendo un acceso más ágil, transparente y equitativo a los servicios del Tribunal. Entre sus principales ventajas se encuentran la disminución de los costos en notificación postal. Para su correcto funcionamiento, requiere de alta visibilidad de los canales de consulta y pago de infracciones. A su vez, deben actualizarse las normas del Código de Faltas en lo atinente a domicilio de notificaciones y formalidades de la notificación.",
      "inicio": "2026-01-01", "fin": "2026-12-31",
      "periodo": "Enero / Diciembre de 2026.",
      "linea_base": "● 14.475 consultas atendidas por la Oficina de Gestión Virtual (OGV) en 2025. ● Recaudación digital de $78.823.275,88 en 2025. ● Inexistencia de notificaciones electrónicas en las actuaciones administrativas.",
      "metas": [
        "Aumentar en un 50 % las consultas atendidas a través de la Oficina de Gestión Virtual (de 14.475 a 21.700).",
        "Aumentar en un 50% la recaudación digital (de $78.823.275,88 a $118.234.913,82).",
        "Implementar las notificaciones electrónicas en al menos el 90 % de las actuaciones administrativas."
      ]
    },
    {
      "codigo": "PY-TF-004",
      "nombre": "Fortalecimiento Institucional y Capacitación del Personal",
      "descripcion": "El proyecto tiene por objetivo fortalecer las capacidades institucionales del Tribunal mediante la capacitación continua del personal en gestión administrativa, herramientas digitales y procedimientos jurisdiccionales, promoviendo una cultura organizacional orientada a la eficiencia, la innovación y la mejora continua como soporte transversal de los procesos de modernización y descentralización del Tribunal.",
      "inicio": "2026-04-01", "fin": "2026-12-31",
      "periodo": "Abril / Diciembre de 2026.",
      "linea_base": "● Capacitaciones no sistematizadas durante 2025. ● Fuerte resistencia al cambio de sistema de gestión de causas (SAE) por parte de jueces, secretarios y empleados. ● Fuerte resistencia a la Descentralización del Tribunal por parte de algunos jueces.",
      "metas": [
        "Diseñar e implementar un Plan Anual de Capacitación sistematizado que incluya al 100% del personal del Tribunal de Faltas (OGAC y Juzgados de Faltas) en el uso del Sistema Administrativo de Expedientes (SAE).",
        "Lograr que el 100 % de los juzgados del Tribunal de Faltas gestionen sus causas activas mediante el sistema SAE al 31/12/2026.",
        "Lograr que el 90 % de las causas iniciadas en 2026 se registren, tramiten y cierren íntegramente en el sistema SAE.",
        "El 100 % de jueces, secretarios y empleados reciben capacitación formal en el uso del SAE y cuentan con instructivos operativos estandarizados."
      ]
    }
  ]
  $json$;
BEGIN
  SELECT id INTO v_unidad FROM public.unidad_organizacional WHERE codigo = 'DIR60' AND activa;
  IF v_unidad IS NULL THEN
    RAISE EXCEPTION 'No hay una unidad activa con código DIR60 (Tribunal de Faltas). No se cargó nada.';
  END IF;

  SELECT id INTO v_periodo FROM public.periodo WHERE anio = 2026;
  IF v_periodo IS NULL THEN
    RAISE EXCEPTION 'No existe el período 2026. No se cargó nada.';
  END IF;

  -- 1 y 2. Proyectos y metas del Tribunal -------------------------------------
  FOR v_py IN SELECT * FROM jsonb_array_elements(v_datos) LOOP
    IF EXISTS (
      SELECT 1 FROM public.proyecto p
       WHERE p.unidad_id = v_unidad
         AND p.deleted_at IS NULL
         AND (p.codigo = v_py->>'codigo'
              OR lower(btrim(p.nombre)) = lower(v_py->>'nombre'))
    ) THEN
      RAISE NOTICE 'Ya existe, se saltea: %', v_py->>'nombre';
      CONTINUE;
    END IF;

    INSERT INTO public.proyecto
      (periodo_id, unidad_id, codigo, nombre, descripcion, fecha_inicio, fecha_fin, estado, orden, metadata)
    VALUES (
      v_periodo, v_unidad, v_py->>'codigo', v_py->>'nombre', v_py->>'descripcion',
      (v_py->>'inicio')::date, (v_py->>'fin')::date, 'activo',
      right(v_py->>'codigo', 1)::int,
      jsonb_build_object(
        'import_source', 'libro_poa_2026_tribunal',
        'libro_poa', jsonb_build_object(
          'linea_base', v_py->>'linea_base',
          'meta', (SELECT string_agg('● ' || m, ' ') FROM jsonb_array_elements_text(v_py->'metas') m),
          'hito', NULL,
          'responsable', NULL,
          'periodo', v_py->>'periodo',
          'direccion', 'Tribunal de Faltas Municipal',
          'libro', v_libro
        )
      )
    )
    RETURNING id INTO v_id;

    v_orden := 0;
    FOR v_meta IN SELECT * FROM jsonb_array_elements_text(v_py->'metas') LOOP
      v_orden := v_orden + 1;
      INSERT INTO public.meta
        (proyecto_id, codigo, nombre, tipo_medicion, estado_semaforo, orden, metadata)
      VALUES (
        v_id, replace(v_py->>'codigo', 'PY-', 'M-') || '-' || v_orden, v_meta,
        'cuantitativo', 'sin_datos', v_orden,
        jsonb_build_object('import_source', 'libro_poa_2026_tribunal')
      );
    END LOOP;

    v_creados := v_creados + 1;
  END LOOP;

  RAISE NOTICE 'Proyectos del Tribunal creados: %', v_creados;

  -- 3. Vía Pública: el período del libro sin el texto del Tribunal ------------
  UPDATE public.proyecto
     SET metadata = jsonb_set(
           metadata, '{libro_poa,periodo}',
           to_jsonb(btrim(split_part(metadata->'libro_poa'->>'periodo', 'Tribunal de Faltas Municipal', 1)))
         )
   WHERE metadata->'libro_poa'->>'periodo' LIKE '%Tribunal de Faltas Municipal Como resultado%';

  UPDATE public.ficha_prisma
     SET periodo = btrim(split_part(periodo, 'Tribunal de Faltas Municipal', 1))
   WHERE periodo LIKE '%Tribunal de Faltas Municipal Como resultado%';
END
$migracion$;
