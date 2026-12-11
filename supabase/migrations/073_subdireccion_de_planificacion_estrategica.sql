-- ============================================================
-- MIGRACION 073: la Subdirección de Planificación Estratégica — 11.12
-- ============================================================
-- Pedido de Planificación (11.12): "necesito que creen la Subdirección de
-- Planificación Estratégica y que tenga los mismos permisos en el sistema a
-- una dirección. Por supuesto que depende de mi área. O sea que yo pueda ver
-- lo que hacen."
--
-- Va DEBAJO de la Dirección de Planificación Estratégica (Subsecretaría de
-- Gestión Estratégica y Documentación, Secretaría General), en el nivel 3,
-- como los cuatro museos bajo la Dirección de Museos. Así:
--   - Su usuario es un Director con esta área: carga proyectos, metas,
--     indicadores y su POA 2027 igual que una dirección. Desde el 11.12 la
--     pantalla de usuarios ofrece las áreas de nivel 3 al rol Director.
--   - La Dirección de Planificación Estratégica la ve, porque queda debajo, y
--     su POA 2027 le llega a ella, como la de una dirección a su subsecretaría.
--   - En el Panel, los reportes y Proyectos sale dentro de la Dirección.
--
-- tipo 'departamento' porque es el tipo de nivel 3 (no hay uno "subdirección").
--
-- El nombre de la Dirección se busca sin importar tildes (en la base hay
-- nombres con y sin). Si no hay exactamente UNA dirección activa con ese
-- nombre, no se crea nada y la comprobación sale vacía.
--
-- Formato para el editor SQL del Studio: sin BEGIN/COMMIT. Idempotente: se
-- puede volver a correr.
--
-- DESPUÉS, para comprobar (una fila: nivel 3, activa, padre la Dirección):
--   SELECT u.nombre, u.tipo, u.nivel, u.activa, p.nombre AS padre, a.nombre AS abuelo FROM public.unidad_organizacional u JOIN public.unidad_organizacional p ON p.id = u.parent_id LEFT JOIN public.unidad_organizacional a ON a.id = p.parent_id WHERE u.nombre = 'Subdirección de Planificación Estratégica';
-- Si sale vacía, ver cómo se llama la Dirección:
--   SELECT id, nombre, codigo, activa FROM public.unidad_organizacional WHERE nombre ILIKE '%planificaci_n estrat_gica%';
--
-- PARA VOLVER ATRÁS (solo si no tiene usuarios ni nada cargado):
--   UPDATE public.unidad_organizacional SET activa = false WHERE nombre = 'Subdirección de Planificación Estratégica';
-- ============================================================

INSERT INTO public.unidad_organizacional
  (parent_id, nombre, nombre_corto, tipo, nivel, orden, activa, responsable_nombre, metadata)
SELECT d.id, 'Subdirección de Planificación Estratégica', 'Subdirección de Planificación Estratégica', 'departamento', 3, 1, true, NULL, '{}'::jsonb
FROM public.unidad_organizacional d
WHERE d.activa
  AND d.tipo = 'direccion'
  AND d.nombre ILIKE 'Direcci_n de Planificaci_n Estrat_gica'
  AND (
    SELECT count(*) FROM public.unidad_organizacional x
    WHERE x.activa AND x.tipo = 'direccion' AND x.nombre ILIKE 'Direcci_n de Planificaci_n Estrat_gica'
  ) = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.unidad_organizacional y
    WHERE y.nombre = 'Subdirección de Planificación Estratégica'
  );
