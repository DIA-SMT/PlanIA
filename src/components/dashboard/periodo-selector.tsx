"use client";

import { useTransition } from "react";
import { useSearchParams, usePathname } from "next/navigation";
import { elegirAnio } from "@/lib/actions-anio";

/**
 * El año con el que se ve la aplicación — 30.11 en el Panel, 18.12 también en
 * Proyectos.
 *
 * 30.11: "en el panel ejecutivo donde está el reloj de cumplimiento
 * necesitaríamos al lado, a la derecha, un desplegable que diga 2026, 2027".
 * 18.12: "al aplicar el filtro 2027 en el panel ejecutivo, todas las
 * herramientas se modifiquen y muestren la información de 2027". El año ya no
 * vive en la URL del Panel sino en una cookie que leen todas las pantallas
 * (getPeriodoActivo).
 */
export function PeriodoSelector({ anios, elegido }: { anios: number[]; elegido: number }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pendiente, startTransition] = useTransition();

  const elegir = (anio: number) =>
    startTransition(async () => {
      const r = await elegirAnio(anio);
      if (!r.success) return;
      // El ámbito o el filtro de estado elegidos pueden no existir en el otro
      // año; los de la URL se conservan salvo el viejo ?anio.
      const params = new URLSearchParams(searchParams.toString());
      params.delete("anio");
      const q = params.toString();
      // Recarga entera: cambia el año de toda la aplicación, y una navegación
      // del cliente podía quedarse con lo que ya tenía en memoria.
      window.location.assign(q ? `${pathname}?${q}` : pathname);
    });

  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <span className="shrink-0">Año:</span>
      <select
        value={elegido}
        disabled={pendiente}
        onChange={(e) => elegir(Number(e.target.value))}
        aria-label="Año que se muestra"
        className="bg-background border border-border rounded-lg px-2 py-1.5 text-foreground text-xs font-semibold disabled:opacity-60"
      >
        {anios.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </label>
  );
}
