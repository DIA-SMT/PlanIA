-- ============================================================
-- 068 — Permisos de lectura calculados una vez por consulta — 30.11
-- ============================================================
--
-- En la VPS aparecían "canceling statement due to statement timeout" (8 s para
-- el rol authenticated). La consulta que se cortaba es la de getIndicadoresAvance
-- (Panel, Proyectos, Metas, Avance por direcciones, TV): medida como la arma
-- PostgREST, 1,7 a 4,8 s para quien ve todo el municipio con el servidor
-- cargado, y se repite por cada página de 1000. Con varias pantallas y usuarios
-- a la vez pasaba los 8 s.
--
-- POR QUÉ. Las políticas de lectura llamaban a usuario_puede_ver_unidad(x)
-- FILA POR FILA. Es SECURITY DEFINER (Postgres no la puede "abrir" dentro de la
-- consulta) y cada llamada vuelve a leer el perfil, a decodificar el JWT
-- (auth.uid()) y a recorrer el organigrama con CTE recursivas. Indicador anida
-- además las políticas de meta y de proyecto: miles de llamadas por consulta.
--
-- QUÉ CAMBIA. Se calcula UNA vez por consulta lo que ve el usuario:
--   usuario_ve_todo()            → intendenta, admins o acceso_global
--   unidades_visibles_usuario()  → las unidades que ve (uuid[])
-- y las políticas comparan cada fila contra eso. Ir envueltas en (SELECT ...)
-- es lo que hace que Postgres las evalúe una sola vez (initPlan) y no por fila:
-- es el patrón que recomienda Supabase para RLS.
--
-- LA REGLA NO CAMBIA. unidades_visibles_usuario() es usuario_puede_ver_unidad
-- (066) dada vuelta: de cada área a cargo (la principal y las de
-- unidades_extra), ella y todo lo que cuelga; el director suma además los
-- ancestros de su área. Se comprobó contra la función vieja para cada perfil y
-- cada unidad, y contando filas por usuario en cada tabla antes y después.
--
-- Solo se reescriben las políticas de SELECT. La de INSERT de
-- ficha_observacion y las de carga (usuario_puede_cargar_unidad) quedan como
-- estaban: escriben de a una fila y no son el problema.
-- usuario_puede_ver_unidad se deja: la pueden usar otras cosas y no estorba.
--
-- Las políticas se reescriben leyendo su definición ACTUAL de la base, así que
-- no dependen de que este archivo tenga copiada la última versión de cada una.
--
-- Es idempotente. Correrla en la base antes de publicar (no necesita código
-- nuevo de la app).
-- ============================================================

BEGIN;

-- ALTER POLICY toma un bloqueo exclusivo de cada tabla (un instante). Si hay
-- una consulta larga en curso, mejor fallar y reintentar que dejar a todos
-- esperando detrás.
SET LOCAL lock_timeout = '5s';

-- Quién ve todo: los mismos roles globales y el acceso_global de usuario_puede_ver_unidad.
CREATE OR REPLACE FUNCTION public.usuario_ve_todo()
  RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perfil_usuario p
    WHERE p.user_id = auth.uid()
      AND p.activo = true
      AND (p.rol IN ('intendenta', 'admin_funcional', 'admin_tecnico') OR p.acceso_global = true)
  );
$$;

-- Las unidades que ve el resto. Vacío (nunca NULL) si no tiene perfil activo.
CREATE OR REPLACE FUNCTION public.unidades_visibles_usuario()
  RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  SELECT coalesce(array_agg(DISTINCT v.id) FILTER (WHERE v.id IS NOT NULL), '{}')
  FROM public.perfil_usuario p
  CROSS JOIN LATERAL unnest(array_prepend(p.unidad_id, p.unidades_extra)) AS mia(unidad_id)
  CROSS JOIN LATERAL (
    SELECT d.id FROM public.unidades_descendientes(mia.unidad_id) d
    UNION
    SELECT a.id FROM public.unidades_ancestras(mia.unidad_id) a WHERE p.rol = 'director'
  ) v
  WHERE p.user_id = auth.uid()
    AND p.activo = true;
$$;

COMMENT ON FUNCTION public.usuario_ve_todo() IS
  'Para RLS (068): el usuario ve todas las unidades. Usar envuelta en (SELECT ...) para que se evalúe una vez por consulta.';
COMMENT ON FUNCTION public.unidades_visibles_usuario() IS
  'Para RLS (068): unidades que ve el usuario, misma regla que usuario_puede_ver_unidad (066). Usar envuelta en (SELECT ...).';

GRANT EXECUTE ON FUNCTION public.usuario_ve_todo() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.unidades_visibles_usuario() TO authenticated, anon;

-- Reescribir cada política de lectura que llama a usuario_puede_ver_unidad(x):
--   usuario_puede_ver_unidad(x)
--   → ((SELECT usuario_ve_todo()) OR x = ANY ((SELECT unidades_visibles_usuario())::uuid[]))
DO $$
DECLARE
  pol record;
  nueva text;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, qual
    FROM pg_policies
    WHERE cmd = 'SELECT' AND qual ~ 'usuario_puede_ver_unidad\('
  LOOP
    nueva := regexp_replace(
      pol.qual,
      '(public\.)?usuario_puede_ver_unidad\(([^()]+)\)',
      '((SELECT public.usuario_ve_todo()) OR \2 = ANY ((SELECT public.unidades_visibles_usuario())::uuid[]))',
      'g'
    );
    IF nueva ~ 'usuario_puede_ver_unidad\(' THEN
      RAISE EXCEPTION 'No se pudo reescribir %.%: %', pol.tablename, pol.policyname, pol.qual;
    END IF;
    EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)', pol.policyname, pol.schemaname, pol.tablename, nueva);
    RAISE NOTICE 'reescrita %.%', pol.tablename, pol.policyname;
  END LOOP;
END $$;

COMMIT;

-- Para revertir: volver a poner usuario_puede_ver_unidad(x) en cada política.
-- Postgres guarda la expresión reescrita como
--   (( SELECT usuario_ve_todo() AS usuario_ve_todo) OR (x = ANY (( SELECT
--    unidades_visibles_usuario() AS unidades_visibles_usuario)::uuid[])))
-- y este bloque la devuelve a la original (probado el 30.11: las 18 políticas
-- quedan idénticas a las de antes de la 068):
--
-- DO $$ DECLARE pol record; BEGIN
--   FOR pol IN SELECT schemaname, tablename, policyname, qual FROM pg_policies
--              WHERE cmd = 'SELECT' AND qual ~ 'unidades_visibles_usuario' LOOP
--     EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)', pol.policyname, pol.schemaname, pol.tablename,
--       regexp_replace(pol.qual,
--         '\(\( SELECT (public\.)?usuario_ve_todo\(\) AS usuario_ve_todo\) OR \(([a-z_.]+) = ANY \(\( SELECT (public\.)?unidades_visibles_usuario\(\) AS unidades_visibles_usuario\)::uuid\[\]\)\)\)',
--         'usuario_puede_ver_unidad(\2)', 'g'));
--   END LOOP; END $$;
