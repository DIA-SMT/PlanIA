"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Cliente Supabase para Client Components.
 * Lee la sesión de cookies del navegador; usar para acciones interactivas
 * (signIn, signOut, suscripciones realtime, etc).
 *
 * 30.11: con Supabase en la VPS, el navegador no va a api-plania.…sslip.io
 * sino a la misma dirección por la que se abrió la app (nginx pasa /auth/v1/,
 * /rest/v1/ y /storage/v1/ al Supabase local). Algunas redes no resuelven
 * sslip.io: entraban a la app por nip.io y el login daba "Failed to fetch"
 * porque la API seguía en sslip.io. Se activa con
 * NEXT_PUBLIC_SUPABASE_MISMO_ORIGEN=1.
 *
 * La cookie de la sesión conserva el nombre que sale de la URL pública, que es
 * el que lee el servidor (middleware y server.ts). Sin fijarlo, @supabase/ssr
 * lo armaría con el nombre de la dirección de la app y el servidor no vería la
 * sesión.
 */
const URL_PUBLICA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const MISMO_ORIGEN = process.env.NEXT_PUBLIC_SUPABASE_MISMO_ORIGEN === "1";

export function getSupabaseBrowser() {
  if (!MISMO_ORIGEN || typeof window === "undefined") {
    return createBrowserClient(URL_PUBLICA, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  }
  return createBrowserClient(window.location.origin, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { name: `sb-${new URL(URL_PUBLICA).hostname.split(".")[0]}-auth-token` },
  });
}
