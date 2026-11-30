"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const CLAVE = "plania.aviso-cuil.cerrado";

function cerradoEnLaSesion(): boolean {
  try {
    return sessionStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}
// sessionStorage no avisa cambios en la misma pestaña: no hay a qué suscribirse.
const sinSuscripcion = () => () => {};

/**
 * "Cargá tu CUIL" — 30.11. Recordatorio, no bloqueo: se puede cerrar con
 * "Más tarde" y vuelve en la próxima sesión del navegador. Cuando se acerque el
 * paso a CiDiTuc, si hace falta, se vuelve obligatorio.
 *
 * El layout decide si corresponde (la persona no tiene CUIL y entra con CiDi);
 * acá solo se maneja el cerrarlo y no mostrarlo en Mi perfil, donde ya está el
 * campo.
 */
export function AvisoCuil() {
  const pathname = usePathname();
  // En el servidor cuenta como cerrado: sessionStorage solo existe en el
  // navegador, y así no aparece y desaparece al cargar.
  const yaCerrado = useSyncExternalStore(sinSuscripcion, cerradoEnLaSesion, () => true);
  const [cerradoAhora, setCerradoAhora] = useState(false);

  if (yaCerrado || cerradoAhora || pathname?.startsWith("/perfil")) return null;

  const cerrar = () => {
    setCerradoAhora(true);
    try {
      sessionStorage.setItem(CLAVE, "1");
    } catch {
      // Sin almacenamiento: se cierra igual hasta recargar.
    }
  };

  return (
    <div
      role="status"
      className="no-imprimir mb-4 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex flex-wrap items-center gap-3"
    >
      <span className="text-base leading-none">🪪</span>
      <p className="text-sm text-foreground flex-1 min-w-[220px]">
        <span className="font-semibold">Cargá tu CUIL.</span>{" "}
        <span className="text-muted">
          Pronto vas a entrar a PlanIA con CiDiTuc y así el sistema te reconoce de entrada.
        </span>
      </p>
      <div className="flex items-center gap-3">
        <Link
          href="/perfil#cuil"
          className="text-xs bg-primary text-white rounded-lg px-3 py-1.5 hover:bg-primary/90"
        >
          Cargar ahora
        </Link>
        <button onClick={cerrar} className="text-xs text-muted hover:text-foreground">
          Más tarde
        </button>
      </div>
    </div>
  );
}
