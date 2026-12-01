-- ============================================================
-- 069 — Registro de a quién le llegó el informe por correo — 01.12
-- ============================================================
--
-- El 01.12 se mandó el informe del T4 y la única forma de saber a quién no le
-- llegó era mirar los rebotes en la casilla que envía. Y para mandárselo a los
-- que faltaban había que mandárselo de nuevo a todos.
--
-- Una fila por destinatario y por envío. Con esto la pantalla de cortes dice
-- "entregado a 70 de 74", lista a los que no y por qué (dirección inexistente,
-- dominio mal escrito, sin correo cargado...) y reenvía solo a esos.
--
-- estado:
--   enviado     el servidor de correo lo aceptó. Puede rebotar después.
--   rebotado    llegó un aviso de rebote a la casilla que envía (se leen por IMAP)
--   error       el servidor de correo no lo aceptó, o el dominio no recibe correo
--   sin_correo  el responsable no tiene un correo válido cargado
--
-- corte_id es SET NULL y no CASCADE: tomar la foto dos veces el mismo día borra
-- y vuelve a crear el corte, y el registro de lo que ya se mandó no se pierde.
-- Sin corte, esas filas quedan como historia y la pantalla no las cuenta.
--
-- Sin políticas: la lee y la escribe solo el servidor (service role), después
-- de comprobar que quien pide es Planificación Estratégica.
--
-- Es idempotente.

CREATE TABLE IF NOT EXISTS public.informe_envio_destinatario (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  corte_id       uuid REFERENCES public.corte_trimestral(id) ON DELETE SET NULL,
  corte_etiqueta text NOT NULL,
  -- Un mismo apretar del botón: el primer envío y cada reenvío son tandas distintas.
  tanda          uuid NOT NULL,
  enviado_at     timestamptz NOT NULL DEFAULT now(),
  enviado_por    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  nombre         text,
  rol            text,
  email          text,
  unidad_id      uuid,
  unidad_nombre  text,
  estado         text NOT NULL CHECK (estado IN ('enviado', 'rebotado', 'error', 'sin_correo')),
  motivo         text,
  -- El Message-ID del correo: el aviso de rebote lo trae y así se sabe de qué
  -- envío es (a la misma casilla le pueden rebotar también otros correos).
  message_id     text,
  -- El código del aviso de rebote (5.1.1, 5.2.2...) y cuándo llegó.
  rebote_codigo  text,
  rebote_at      timestamptz
);

CREATE INDEX IF NOT EXISTS informe_envio_destinatario_corte
  ON public.informe_envio_destinatario (corte_id, enviado_at DESC);
CREATE INDEX IF NOT EXISTS informe_envio_destinatario_email
  ON public.informe_envio_destinatario (lower(email));

ALTER TABLE public.informe_envio_destinatario ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.informe_envio_destinatario FROM anon, authenticated;
