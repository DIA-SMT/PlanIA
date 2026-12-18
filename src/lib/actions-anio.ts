"use server";

import { cookies } from "next/headers";
import { requireSesion } from "./auth";
import { getPeriodos } from "./queries";
import { periodoVigente } from "./utils";
import { COOKIE_ANIO } from "./anio";

/**
 * Elegir el año con el que se ve la aplicación — 18.12.
 *
 * Lo guarda en una cookie de sesión: dura hasta que se cierra el navegador.
 * Así quien mira 2026 en enero de 2027 vuelve solo a 2027 la próxima vez,
 * que es lo que pidieron ("tiene que salir primero, de forma predeterminada,
 * la información de 2027"). Elegir el año en curso borra la cookie.
 */
export async function elegirAnio(anio: number): Promise<{ success: boolean; error?: string }> {
  await requireSesion();
  const periodos = await getPeriodos();
  if (!periodos.some((p) => p.anio === anio)) {
    return { success: false, error: "Ese año no tiene período cargado." };
  }
  const jar = await cookies();
  if (periodoVigente(periodos)?.anio === anio) jar.delete(COOKIE_ANIO);
  else jar.set(COOKIE_ANIO, String(anio), { path: "/", sameSite: "lax", httpOnly: true });

  return { success: true };
}
