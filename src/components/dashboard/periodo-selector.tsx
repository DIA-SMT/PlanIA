"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";

/**
 * El año del Panel Ejecutivo — 30.11: "en el panel ejecutivo donde está el
 * reloj de cumplimiento necesitaríamos al lado, a la derecha, un desplegable
 * que diga 2026, 2027 para cambiar la vista del panel".
 *
 * Vive en la URL (`anio`) como el resto de los filtros del Panel. El año del
 * período activo no ensucia la URL: sin parámetro, el Panel abre en él.
 */
export function PeriodoSelector({
  anios,
  elegido,
  activo,
}: {
  anios: number[];
  elegido: number;
  activo: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const elegir = (anio: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (anio === activo) params.delete("anio");
    else params.set("anio", String(anio));
    const q = params.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <span className="shrink-0">Año:</span>
      <select
        value={elegido}
        onChange={(e) => elegir(Number(e.target.value))}
        aria-label="Año del Panel"
        className="bg-background border border-border rounded-lg px-2 py-1.5 text-foreground text-xs font-semibold"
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
