"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { guardarMiCuil } from "@/lib/actions-cuenta";
import { formatCuil, normalizarCuil } from "@/lib/utils";

/**
 * Mi CUIL — 30.11. El ingreso a PlanIA va a pasar a CiDiTuc, que reconoce a
 * cada persona por su CUIL. Si queda cargado acá antes del cambio, el primer
 * ingreso por CiDi encuentra su cuenta directo.
 *
 * La validación de acá es comodidad (avisa mientras escribe); la que manda es
 * la del Server Action, y detrás el CHECK de la base.
 */
export function CargarCuil({ cuilActual }: { cuilActual: string | null }) {
  const router = useRouter();
  const [editando, setEditando] = useState(!cuilActual);
  const [valor, setValor] = useState(cuilActual ? formatCuil(cuilActual) : "");
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [isPending, startTransition] = useTransition();

  const previa = normalizarCuil(valor);
  const completo = valor.replace(/\D/g, "").length >= 11;

  const guardar = () => {
    setError(null);
    setListo(false);
    if (!previa.ok) {
      setError(previa.error);
      return;
    }
    if (!previa.valor) {
      setError("Escribí tu CUIL.");
      return;
    }
    startTransition(async () => {
      const r = await guardarMiCuil({ cuil: valor });
      if (!r.success) {
        setError(r.error);
        return;
      }
      setValor(formatCuil(r.cuil));
      setEditando(false);
      setListo(true);
      router.refresh();
    });
  };

  return (
    <section className="rounded-xl border border-border bg-surface p-5 space-y-4 max-w-md">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Mi CUIL</h2>
        <p className="text-xs text-muted mt-1">
          Pronto vas a entrar a PlanIA con tu cuenta de CiDiTuc. Con tu CUIL cargado, el
          sistema te reconoce de entrada y seguís con tu misma cuenta y tus mismas áreas.
        </p>
      </div>

      {!editando ? (
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] text-muted uppercase tracking-wider">CUIL cargado</p>
            <p className="text-sm text-foreground font-medium tabular-nums">{formatCuil(cuilActual)}</p>
          </div>
          <button
            onClick={() => {
              setEditando(true);
              setListo(false);
            }}
            className="text-xs text-primary hover:underline"
          >
            Corregir
          </button>
        </div>
      ) : (
        <>
          <label className="block">
            <span className="text-xs text-muted">CUIL (11 números, con o sin guiones)</span>
            <input
              value={valor}
              onChange={(e) => {
                setValor(e.target.value);
                setError(null);
                setListo(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") guardar();
              }}
              inputMode="numeric"
              autoComplete="off"
              maxLength={16}
              placeholder="20-12345678-9"
              className="mt-1 w-full text-sm bg-background border border-border rounded px-3 py-2 text-foreground tabular-nums"
            />
          </label>
          {completo && !previa.ok && !error && <p className="text-xs text-warning">{previa.error}</p>}
          {error && (
            <p className="text-xs text-danger border border-danger/30 bg-danger/5 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <button
              onClick={guardar}
              disabled={isPending || !completo || !previa.ok}
              className="text-sm bg-primary text-white rounded-lg px-4 py-2 hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? "Guardando…" : "Guardar CUIL"}
            </button>
            {cuilActual && (
              <button
                onClick={() => {
                  setEditando(false);
                  setValor(formatCuil(cuilActual));
                  setError(null);
                }}
                className="text-xs text-muted hover:text-foreground"
              >
                Cancelar
              </button>
            )}
          </div>
        </>
      )}

      {listo && (
        <p className="text-xs text-success border border-success/30 bg-success/5 rounded-lg px-3 py-2">
          Listo, tu CUIL quedó guardado.
        </p>
      )}
      <p className="text-[11px] text-muted/70 border-t border-border pt-3">
        Lo ven solo vos y los administradores de PlanIA.
      </p>
    </section>
  );
}
