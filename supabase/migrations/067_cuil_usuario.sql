-- ============================================================
-- 067 — CUIL de cada usuario, antes del ingreso con CiDiTuc — 30.11
-- ============================================================
--
-- "¿Qué opinás si agregamos una opción de que cargue su CUIL? Así antes de
-- hacer el salto a CiDiTuc ya tenemos ese dato y es más fácil."
--
-- El ingreso va a pasar a CiDiTuc, que identifica a la persona por su CUIL. Si
-- cada uno lo deja cargado en PlanIA antes del cambio, el primer ingreso por
-- CiDi encuentra su cuenta sin depender de cómo está escrito el nombre.
--
-- Lo carga cada persona desde Mi perfil (no Planificación). Nadie lo verifica
-- en ese momento, así que el día que se conecte CiDi el CUIL NO alcanza solo:
-- tiene que coincidir también el nombre que devuelve CiDi con el de la cuenta,
-- y si no cierra queda pendiente para un admin. Si no, alguien que cargue el
-- CUIL de otro se quedaría con su ingreso.
--
-- NO es único a propósito: la misma persona puede tener dos cuentas (por
-- ejemplo, responsable de dos áreas) y con CiDi va a entrar a las dos y elegir
-- con cuál trabajar. Va con índice para la búsqueda de ese momento.
--
-- La regla de validez es la misma que `normalizarCuil` (lib/utils.ts): 11
-- dígitos, prefijo de persona (20, 23, 24, 25, 26, 27) y dígito verificador
-- correcto. Este CHECK es la red de seguridad si algo escribe directo.
--
-- No hace falta tocar RLS: el usuario no puede actualizar su propio perfil
-- (perfil_update_admin), así que el guardado va por un Server Action que
-- escribe SOLO esta columna y SOLO en la fila de quien tiene la sesión
-- (guardarMiCuil, lib/actions-cuenta.ts).
--
-- Es idempotente. Correrla en la base antes de publicar.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.cuil_valido(p_cuil text)
  RETURNS boolean AS $$
  SELECT CASE
    WHEN p_cuil IS NULL OR p_cuil !~ '^(20|23|24|25|26|27)[0-9]{9}$' THEN false
    ELSE (
      SELECT CASE 11 - (sum(substr(p_cuil, t.i::int, 1)::int * t.w) % 11)
               WHEN 11 THEN 0
               WHEN 10 THEN -1   -- con resto 1 no hay dígito válido para ese prefijo
               ELSE 11 - (sum(substr(p_cuil, t.i::int, 1)::int * t.w) % 11)
             END
      FROM unnest(ARRAY[5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) WITH ORDINALITY AS t(w, i)
    ) = substr(p_cuil, 11, 1)::int
  END;
$$ LANGUAGE SQL IMMUTABLE;

COMMENT ON FUNCTION public.cuil_valido(text) IS
  'CUIL de persona: 11 dígitos, prefijo 20/23/24/25/26/27 y dígito verificador (30.11).';

ALTER TABLE public.perfil_usuario ADD COLUMN IF NOT EXISTS cuil text;
ALTER TABLE public.perfil_usuario ADD COLUMN IF NOT EXISTS cuil_cargado_at timestamptz;

ALTER TABLE public.perfil_usuario DROP CONSTRAINT IF EXISTS chk_perfil_cuil;
ALTER TABLE public.perfil_usuario
  ADD CONSTRAINT chk_perfil_cuil CHECK (cuil IS NULL OR public.cuil_valido(cuil));

CREATE INDEX IF NOT EXISTS idx_perfil_cuil ON public.perfil_usuario(cuil) WHERE cuil IS NOT NULL;

COMMENT ON COLUMN public.perfil_usuario.cuil IS
  'CUIL declarado por la persona en Mi perfil, solo dígitos (30.11). Para reconocerla al pasar a CiDiTuc. No es único: una persona puede tener dos cuentas.';
COMMENT ON COLUMN public.perfil_usuario.cuil_cargado_at IS
  'Cuándo cargó o cambió el CUIL la persona (30.11).';

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Para revertir:
--   ALTER TABLE public.perfil_usuario DROP CONSTRAINT IF EXISTS chk_perfil_cuil;
--   DROP INDEX IF EXISTS public.idx_perfil_cuil;
--   ALTER TABLE public.perfil_usuario DROP COLUMN IF EXISTS cuil_cargado_at;
--   ALTER TABLE public.perfil_usuario DROP COLUMN IF EXISTS cuil;
--   DROP FUNCTION IF EXISTS public.cuil_valido(text);
