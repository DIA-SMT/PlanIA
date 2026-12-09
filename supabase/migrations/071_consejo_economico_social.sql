-- ============================================================
-- MIGRACION 071: el CES, Consejo Económico Social — 09.12
-- ============================================================
-- Pedido: "agregar un nuevo perfil que se llame CES, consejo económico
-- social. Provisoriamente dirección. En realidad es agregar la posibilidad de
-- crearle un usuario a esa dirección".
--
-- Para darle un usuario hace falta que exista como área: el usuario director
-- se ata a una unidad de nivel 2 (chk_perfil_unidad y la pantalla de usuarios).
-- Así que esto no crea un rol nuevo: crea el área, y el usuario se le da desde
-- Administración de Usuarios con el rol Director, como a cualquier dirección.
--
-- Va SUELTA, sin secretaría (consultado el 09.12): tipo dirección, nivel 2 y
-- sin padre. Lo que eso implica:
--   - En los desplegables de áreas sale entre las Direcciones.
--   - En el Panel y en Proyectos, si tiene proyectos, sale como su propio
--     grupo, al lado de las secretarías.
--   - Su POA 2027 no se envía a nadie: es su propia POA final.
--   - En el informe de avance no tiene con quién compararse.
-- Si después se la ubica bajo una secretaría, alcanza con cambiarle parent_id.
--
-- Código DIR87: el primero libre después de DIR86 (065).
--
-- Formato para el editor SQL del Studio: sin BEGIN/COMMIT. Idempotente: se
-- puede volver a correr.
--
-- DESPUÉS, para comprobar (tiene que salir una fila, activa, sin padre):
--   SELECT codigo, tipo, nivel, nombre, nombre_corto, parent_id, activa FROM public.unidad_organizacional WHERE codigo = 'DIR87';
--
-- PARA VOLVER ATRÁS (solo si no tiene usuarios ni fichas cargadas):
--   UPDATE public.unidad_organizacional SET activa = false WHERE codigo = 'DIR87';
-- ============================================================

INSERT INTO public.unidad_organizacional
  (parent_id, nombre, nombre_corto, tipo, nivel, orden, activa, codigo, responsable_nombre, metadata)
SELECT NULL, 'Consejo Económico Social', 'CES · Consejo Económico Social', 'direccion', 2, 68, true, 'DIR87', NULL, '{}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.unidad_organizacional WHERE codigo = 'DIR87');
