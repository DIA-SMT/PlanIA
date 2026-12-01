"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  enviarInformesPorCorreo,
  estadoEnvioInforme,
  type EstadoEnvioInforme,
  type ResultadoEnvioInformes,
} from "@/lib/actions-informe";

/**
 * Manda el informe de avance por correo a los responsables — 18.09, párrafo 1033.
 *
 * Pide confirmación antes: son 68 correos a secretarios, subsecretarios y
 * directores, y no hay forma de deshacerlo. Primero se ofrece el ensayo, que
 * cuenta a cuántos les llegaría sin mandar nada.
 *
 * 01.12: una vez mandado, dice a cuántos les llegó ("entregado a 70 de 74"),
 * a quién no y por qué (lee los rebotes de la casilla que envía), y reenvía
 * SOLO a esos.
 */

const ROLES: Record<string, string> = {
  secretario: "Secretario/a",
  subsecretario: "Subsecretario/a",
  director: "Director/a",
};

const ESTADOS: Record<string, string> = {
  rebotado: "Rebotó",
  error: "No salió",
  sin_correo: "Sin correo",
  nunca: "No se le mandó",
};

function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Tucuman",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function textoResultado(r: ResultadoEnvioInformes, ensayo: boolean, reenvio: boolean): string {
  const extras = [
    r.fallidos ? `${r.fallidos} no salieron` : null,
    r.sinCorreo ? `${r.sinCorreo} sin correo válido` : null,
    r.dominioMalo ? `${r.dominioMalo} con el dominio mal escrito` : null,
    r.omitidos ? `${r.omitidos} salteados porque su correo sigue siendo el que rebotó` : null,
    !reenvio && r.areasSinResponsable ? `${r.areasSinResponsable} áreas sin responsable` : null,
    r.detalle ?? null,
  ].filter(Boolean);
  const base = ensayo
    ? `Ensayo: le llegaría a ${r.enviados} personas.`
    : reenvio
      ? `Reenviado a ${r.enviados} personas.`
      : `Informe enviado a ${r.enviados} personas.`;
  return base + (extras.length ? ` (${extras.join(" · ")})` : "");
}

export function EnviarInformesBoton({ corteId, etiqueta }: { corteId?: string; etiqueta: string }) {
  const [pendiente, startTransition] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<null | "todos" | "faltantes">(null);
  const [estado, setEstado] = useState<EstadoEnvioInforme | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [verLista, setVerLista] = useState(false);
  const reRevision = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revisar = useCallback(async () => {
    if (!corteId) return;
    setRevisando(true);
    try {
      setEstado(await estadoEnvioInforme(corteId));
    } catch (e) {
      setEstado({ success: false, enviado: false, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setRevisando(false);
    }
  }, [corteId]);

  useEffect(() => {
    revisar();
    return () => {
      if (reRevision.current) clearTimeout(reRevision.current);
    };
  }, [revisar]);

  const correr = (modo: { ensayo: boolean; soloFaltantes?: boolean }) => {
    setAviso(null);
    setError(null);
    startTransition(async () => {
      const r = await enviarInformesPorCorreo({ corteId, ...modo });
      setConfirmando(null);
      if (!r.success) {
        setError(r.error ?? "No se pudo enviar");
        return;
      }
      setAviso(textoResultado(r, modo.ensayo, !!modo.soloFaltantes));
      if (!modo.ensayo) {
        await revisar();
        // Los rebotes llegan uno o dos minutos después: se vuelve a mirar sola.
        if (reRevision.current) clearTimeout(reRevision.current);
        reRevision.current = setTimeout(revisar, 90_000);
      }
    });
  };

  const yaEnviado = !!estado?.success && estado.enviado;
  const pct =
    yaEnviado && estado.total ? Math.round(((estado.entregados ?? 0) / estado.total) * 100) : 0;

  return (
    <div className="space-y-3">
      {/* ---- Lo que pasó con el envío ---- */}
      {revisando && !estado && <p className="text-[11px] text-muted">Revisando a quién le llegó…</p>}

      {estado && !estado.success && estado.error && (
        <p className="text-[11px] text-warning border border-warning/30 bg-warning/5 rounded px-2 py-1.5">
          {estado.error}
        </p>
      )}

      {yaEnviado && (
        <div className="rounded-lg border border-border bg-background/50 p-3 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-foreground">
              Entregado a {estado.entregados} de {estado.total}
            </p>
            <p className="text-[11px] text-muted">
              {estado.envios && estado.envios > 1
                ? `Primer envío ${fechaHora(estado.primerEnvio)} · último ${fechaHora(estado.ultimoEnvio)}`
                : `Enviado el ${fechaHora(estado.ultimoEnvio)}`}
            </p>
          </div>
          <div className="h-2 rounded-full bg-border overflow-hidden" aria-hidden>
            <div className="h-full bg-success" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11px] text-muted leading-relaxed">
            Entregado quiere decir que el servidor de correo lo aceptó y no volvió ningún aviso de
            rebote. Los rebotes tardan unos minutos en llegar.
            {revisando ? " Revisando…" : ""}
          </p>
          {estado.avisoRebotes && (
            <p className="text-[11px] text-warning">{estado.avisoRebotes}</p>
          )}

          {(estado.pendientes?.length ?? 0) > 0 && (
            <div>
              <button
                onClick={() => setVerLista((v) => !v)}
                className="text-xs text-primary hover:underline"
                aria-expanded={verLista}
              >
                {verLista ? "Ocultar" : "Ver"} a quién no le llegó ({estado.pendientes!.length})
              </button>
              {verLista && (
                <ul className="mt-2 divide-y divide-border border border-border rounded-lg">
                  {estado.pendientes!.map((p, i) => (
                    <li key={i} className="p-2 text-xs space-y-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold text-foreground">{p.nombre?.trim() || "Sin nombre"}</span>
                        <span className="text-muted">{ROLES[p.rol] ?? p.rol} · {p.area}</span>
                        <span className="ml-auto text-[10px] uppercase tracking-wide text-danger">
                          {ESTADOS[p.estado] ?? p.estado}
                        </span>
                      </div>
                      <div className="text-muted break-all">{p.email || "—"}</div>
                      <div className="text-foreground">{p.motivo}</div>
                      {p.correoCorregido && (
                        <div className="text-success">
                          El correo ya se corrigió: el reenvío va a la dirección nueva.
                        </div>
                      )}
                      {p.saltearia && (
                        <div className="text-warning">
                          El reenvío lo saltea hasta que se corrija su correo en{" "}
                          <Link href="/admin/usuarios" className="underline">Usuarios</Link>.
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(estado.areasSinResponsable?.length ?? 0) > 0 && (
            <p className="text-[11px] text-muted leading-relaxed">
              <strong className="text-foreground">Áreas sin responsable cargado</strong> (su informe
              no le llega a nadie):{" "}
              {estado.areasSinResponsable!.map((a) => `${a.nombre} (${a.proyectos})`).join(", ")}.
              Se cargan en <Link href="/admin/usuarios" className="underline">Usuarios</Link> y
              después se reenvía.
            </p>
          )}
        </div>
      )}

      {/* ---- Botones ---- */}
      <div className="flex flex-wrap items-center gap-2">
        {yaEnviado ? (
          <>
            {confirmando === "faltantes" ? (
              <>
                <button
                  onClick={() => correr({ ensayo: false, soloFaltantes: true })}
                  disabled={pendiente}
                  className="text-xs bg-danger text-white rounded-lg px-3 py-1.5 hover:bg-danger/90 disabled:opacity-50"
                >
                  {pendiente ? "Enviando…" : "Sí, reenviar ahora"}
                </button>
                <button
                  onClick={() => setConfirmando(null)}
                  className="text-xs text-muted hover:text-foreground underline"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirmando("faltantes")}
                disabled={pendiente || !estado.reenviables}
                className="text-xs bg-primary text-white rounded-lg px-3 py-1.5 hover:bg-primary/90 disabled:opacity-50"
              >
                Reenviar a los que no les llegó ({estado.reenviables ?? 0})
              </button>
            )}
            <button
              onClick={revisar}
              disabled={revisando || pendiente}
              className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover disabled:opacity-50"
            >
              {revisando ? "Revisando…" : "Actualizar"}
            </button>
            {confirmando === "todos" ? (
              <>
                <button
                  onClick={() => correr({ ensayo: false })}
                  disabled={pendiente}
                  className="text-xs bg-danger text-white rounded-lg px-3 py-1.5 hover:bg-danger/90 disabled:opacity-50"
                >
                  {pendiente ? "Enviando…" : "Sí, a todos otra vez"}
                </button>
                <button
                  onClick={() => setConfirmando(null)}
                  className="text-xs text-muted hover:text-foreground underline"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirmando("todos")}
                disabled={pendiente}
                className="text-xs text-muted hover:text-foreground underline ml-auto"
              >
                Enviar de nuevo a todos
              </button>
            )}
          </>
        ) : (
          <>
            <button
              onClick={() => correr({ ensayo: true })}
              disabled={pendiente}
              className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover disabled:opacity-50"
            >
              {pendiente ? "…" : "Probar sin enviar"}
            </button>
            {confirmando === "todos" ? (
              <>
                <button
                  onClick={() => correr({ ensayo: false })}
                  disabled={pendiente}
                  className="text-xs bg-danger text-white rounded-lg px-3 py-1.5 hover:bg-danger/90 disabled:opacity-50"
                >
                  {pendiente ? "Enviando…" : "Sí, enviar ahora"}
                </button>
                <button
                  onClick={() => setConfirmando(null)}
                  className="text-xs text-muted hover:text-foreground underline"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirmando("todos")}
                disabled={pendiente}
                className="text-xs bg-primary text-white rounded-lg px-3 py-1.5 hover:bg-primary/90 disabled:opacity-50"
              >
                Enviar el informe por correo
              </button>
            )}
          </>
        )}
      </div>

      {confirmando === "todos" && (
        <p className="text-[11px] text-warning">
          {yaEnviado
            ? `Le llega OTRA VEZ a cada secretario, subsecretario y director, también a los que ya lo recibieron (${etiqueta}). No se puede deshacer.`
            : `Le va a llegar a cada secretario, subsecretario y director el informe de su área (${etiqueta}). No se puede deshacer.`}
        </p>
      )}
      {confirmando === "faltantes" && (
        <p className="text-[11px] text-warning">
          Le llega solo a los {estado?.reenviables} que todavía no lo recibieron ({etiqueta}). No se
          puede deshacer.
        </p>
      )}
      {aviso && (
        <p className="text-[11px] text-success border border-success/30 bg-success/5 rounded px-2 py-1.5">
          {aviso}
        </p>
      )}
      {error && (
        <p className="text-[11px] text-danger border border-danger/30 bg-danger/5 rounded px-2 py-1.5">
          {error}
        </p>
      )}
    </div>
  );
}
