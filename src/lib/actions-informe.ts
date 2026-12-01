"use server";

import { getPerfilActual, getPerfilReal } from "./auth";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  armarReporte,
  getUnidadesParaReporte,
  type ConteoEstados,
  type UnidadReporte,
} from "./reporte-trimestral";
import { calcularFotoCorte } from "./corte-trimestral";

/**
 * Manda el informe de avance por correo a cada responsable de área.
 *
 * 18.09, párrafo 1033: "la idea es que le llegue el informe a cada mail, a cada
 * secretario, subsecretario y director".
 *
 * QUIÉN LO RECIBE: el perfil activo con correo cargado cuyo rol sea secretario,
 * subsecretario o director, y cuya unidad tenga proyectos. Cada uno recibe el
 * informe DE SU ÁREA y solo el de su área — el mismo criterio que la pantalla.
 * Si dos personas comparten unidad, las dos lo reciben.
 *
 * QUIÉN LO DISPARA: Planificación Estratégica, desde la pantalla de cortes, y a
 * mano. No sale solo al cerrar el trimestre a propósito: son 68 correos y el día
 * que el cierre caiga en un feriado o falte cargar la mitad del POA, conviene
 * que alguien decida cuándo se manda.
 *
 * El correo lleva los números del área y el enlace al informe completo, no un
 * PDF adjunto: el PDF lo genera el navegador al imprimir, y armarlo en el
 * servidor obligaría a meter un navegador entero en el despliegue.
 *
 * 01.12: A QUIÉN LE LLEGÓ. Cada envío queda registrado por destinatario
 * (migración 069), los rebotes se leen de la casilla que envía, y se puede
 * reenviar SOLO a los que no les llegó: antes, para mandárselo a uno había que
 * mandárselo de nuevo a los 74.
 */

export interface ResultadoEnvioInformes {
  success: boolean;
  error?: string;
  /** Cuántas personas recibieron el correo (o lo recibirían, en el ensayo). */
  enviados?: number;
  /** Cuántos el servidor de correo no aceptó. */
  fallidos?: number;
  /** Responsables sin un correo válido cargado, que no pudieron recibirlo. */
  sinCorreo?: number;
  /** Direcciones cuyo dominio no existe o no recibe correo: no se intentó. */
  dominioMalo?: number;
  /** En el reenvío: los que no se intentaron porque el correo sigue siendo el que rebotó. */
  omitidos?: number;
  /** Áreas sin ningún responsable cargado: nadie recibió su informe. */
  areasSinResponsable?: number;
  detalle?: string;
}

const ROLES_QUE_RECIBEN = ["secretario", "subsecretario", "director"];
const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Rebotes que se repiten seguro si se manda a la misma dirección. */
const REBOTE_DEFINITIVO = /^5\.(1|4)\./;

/** Las tres líneas de números que van en el cuerpo. */
function resumen(t: ConteoEstados): string {
  const pct = (n: number) => (t.proyectos === 0 ? 0 : Math.round((n / t.proyectos) * 100));
  return [
    // El mismo numero que el informe y que el velocimetro del Panel (05.10).
    `Grado de avance: ${t.pct == null ? "sin datos" : `${t.pct} %`} — promedio del avance de cada proyecto` +
      (t.sin_datos > 0 ? ` con datos cargados (${t.proyectos - t.sin_datos} de ${t.proyectos})` : ` (${t.proyectos})`),
    `Proyectos registrados en SIPEM: ${t.proyectos}`,
    `  Finalizados: ${t.finalizados} (${pct(t.finalizados)} %)`,
    `  En ejecución: ${t.en_ejecucion} (${pct(t.en_ejecucion)} %)`,
    `  No iniciados: ${t.no_iniciados} (${pct(t.no_iniciados)} %)`,
    `  Sin datos: ${t.sin_datos} (${pct(t.sin_datos)} %)`,
  ].join("\n");
}

interface Destinatario {
  user_id: string;
  nombre: string | null;
  rol: string;
  email: string | null;
  unidad: UnidadReporte;
  asunto: string;
  texto: string;
}

interface AreaSinResponsable {
  nombre: string;
  proyectos: number;
}

/** A quién le corresponde el informe de un corte, con su correo ya armado. */
async function destinatariosDelCorte(corteId?: string): Promise<
  | { ok: true; etiqueta: string; lista: Destinatario[]; areasSinResponsable: AreaSinResponsable[] }
  | { ok: false; error: string }
> {
  const sb = getSupabaseAdmin();

  // ---- Las filas del informe ----
  let filas: unknown[];
  let etiqueta: string;
  if (corteId) {
    const { data: corte, error } = await sb
      .from("corte_trimestral")
      .select("id, anio, trimestre, fecha_corte")
      .eq("id", corteId)
      .single();
    if (error || !corte) return { ok: false, error: "No se encontró ese corte." };
    const { data, error: eFilas } = await sb
      .from("corte_trimestral_proyecto")
      .select("*")
      .eq("corte_id", corteId);
    if (eFilas) return { ok: false, error: eFilas.message };
    filas = data ?? [];
    const c = corte as { anio: number; trimestre: number };
    etiqueta = `${c.trimestre}° trimestre ${c.anio}`;
  } else {
    const foto = await calcularFotoCorte();
    filas = foto.filas;
    etiqueta = "estado del día";
  }

  // ---- Quién recibe qué ----
  const unidades = await getUnidadesParaReporte();
  const { data: perfiles, error: ePerfiles } = await sb
    .from("perfil_usuario")
    .select("user_id, email, nombre, rol, unidad_id, activo")
    .eq("activo", true);
  if (ePerfiles) return { ok: false, error: ePerfiles.message };

  const responsables = ((perfiles ?? []) as Array<{
    user_id: string;
    email: string | null;
    nombre: string | null;
    rol: string;
    unidad_id: string | null;
  }>).filter((p) => ROLES_QUE_RECIBEN.includes(p.rol) && p.unidad_id);

  const base = process.env.PLANIA_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? null;
  const lista: Destinatario[] = [];

  for (const p of responsables) {
    const unidad = unidades.find((u) => u.id === p.unidad_id);
    if (!unidad) continue;

    const reporte = armarReporte(filas as never[], null, "corte", unidad, unidades);
    // Un área sin un solo proyecto no recibe un informe en blanco.
    if (reporte.totalUnidad.proyectos === 0) continue;

    const enlace = base ? `${base.replace(/\/$/, "")}/reportes?u=${unidad.id}&corte=ultimo` : null;
    lista.push({
      user_id: p.user_id,
      nombre: p.nombre,
      rol: p.rol,
      email: p.email?.trim() || null,
      unidad,
      asunto: `SIPEM: Informe de Avance ${etiqueta} — ${unidad.nombre}`,
      texto:
        `Informe de Avance de la Planificación Operativa Anual — ${etiqueta}\n` +
        `${unidad.nombre}\n\n` +
        `${resumen(reporte.totalUnidad)}\n` +
        (enlace ? `\nEl informe completo, con el detalle de cada proyecto:\n${enlace}\n` : "") +
        `\n— Dirección de Planificación Estratégica, Municipalidad de San Miguel de Tucumán.`,
    });
  }

  // Áreas con proyectos propios y sin nadie cargado a cargo.
  const porUnidad = new Map<string, number>();
  for (const f of filas as Array<{ unidad_id?: string }>) {
    if (f.unidad_id) porUnidad.set(f.unidad_id, (porUnidad.get(f.unidad_id) ?? 0) + 1);
  }
  const areasSinResponsable = [...porUnidad]
    .filter(([id]) => !responsables.some((p) => p.unidad_id === id))
    .map(([id, proyectos]) => ({
      nombre: unidades.find((u) => u.id === id)?.nombre_largo ?? "Área sin nombre",
      proyectos,
    }))
    .sort((a, b) => b.proyectos - a.proyectos);

  return { ok: true, etiqueta, lista, areasSinResponsable };
}

interface FilaEnvio {
  id: string;
  tanda: string;
  enviado_at: string;
  user_id: string | null;
  nombre: string | null;
  email: string | null;
  estado: "enviado" | "rebotado" | "error" | "sin_correo";
  motivo: string | null;
  message_id: string | null;
  rebote_codigo: string | null;
  rebote_at: string | null;
}

async function filasDelCorte(corteId: string): Promise<{ filas: FilaEnvio[]; error?: string }> {
  const { data, error } = await getSupabaseAdmin()
    .from("informe_envio_destinatario")
    .select("id, tanda, enviado_at, user_id, nombre, email, estado, motivo, message_id, rebote_codigo, rebote_at")
    .eq("corte_id", corteId)
    .order("enviado_at", { ascending: false });
  if (error) return { filas: [], error: error.message };
  return { filas: (data ?? []) as FilaEnvio[] };
}

const mismoCorreo = (a: string | null, b: string | null) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Si al responsable ya le llegó este corte (algún envío aceptado y sin rebote),
 * o por qué no conviene reintentar. Las filas vienen de la más nueva a la más vieja.
 */
function situacion(
  p: Destinatario,
  filas: FilaEnvio[]
): { entregado: boolean; ultima: FilaEnvio | null; repetiriaRebote: boolean } {
  const suyas = filas.filter((f) => f.user_id === p.user_id);
  const ultima = suyas[0] ?? null;
  return {
    entregado: suyas.some((f) => f.estado === "enviado"),
    ultima,
    repetiriaRebote:
      !!ultima &&
      ultima.estado === "rebotado" &&
      mismoCorreo(ultima.email, p.email) &&
      REBOTE_DEFINITIVO.test(ultima.rebote_codigo ?? "5.1.1"),
  };
}

export async function enviarInformesPorCorreo(opciones: {
  /** El corte del que salen los números. Sin él, los datos del día. */
  corteId?: string;
  /** Si es true no manda nada: solo cuenta a cuántos les llegaría. */
  ensayo?: boolean;
  /** Solo a los que todavía no les llegó este corte. */
  soloFaltantes?: boolean;
}): Promise<ResultadoEnvioInformes> {
  const perfil = await getPerfilActual();
  if (!perfil) return { success: false, error: "No autenticado" };
  if (perfil.rol !== "admin_funcional") {
    return { success: false, error: "Solo Planificación Estratégica puede enviar los informes." };
  }
  if (opciones.soloFaltantes && !opciones.corteId) {
    return { success: false, error: "El reenvío es de un corte: elegí uno." };
  }

  const d = await destinatariosDelCorte(opciones.corteId);
  if (!d.ok) return { success: false, error: d.error };

  // Lo que ya se mandó de este corte. Si la tabla no está (falta la 069), el
  // envío completo sigue andando como antes, sin registro.
  let previas: FilaEnvio[] = [];
  let sinRegistro: string | null = null;
  if (opciones.corteId) {
    const r = await filasDelCorte(opciones.corteId);
    if (r.error) {
      if (opciones.soloFaltantes) {
        return { success: false, error: `No se puede saber a quién le faltó: ${r.error}. ¿Falta aplicar la migración 069?` };
      }
      sinRegistro = r.error;
    }
    previas = r.filas;
  }

  const { problemaDelDominio } = await import("./rebotes-correo");
  const dominios = new Map<string, Promise<string | null>>();
  const revisarDominio = (email: string) => {
    const dom = email.split("@")[1]?.toLowerCase() ?? "";
    if (!dominios.has(dom)) dominios.set(dom, problemaDelDominio(email));
    return dominios.get(dom)!;
  };

  type Fila = Omit<FilaEnvio, "id" | "tanda" | "enviado_at" | "rebote_codigo" | "rebote_at"> & {
    rol: string;
    unidad_id: string;
    unidad_nombre: string;
  };
  const registro: Fila[] = [];
  const aMandar: Destinatario[] = [];
  let omitidos = 0;

  for (const p of d.lista) {
    if (opciones.soloFaltantes) {
      const s = situacion(p, previas);
      if (s.entregado) continue;
      if (s.repetiriaRebote) {
        omitidos++;
        continue;
      }
    }
    const base = {
      user_id: p.user_id,
      nombre: p.nombre,
      rol: p.rol,
      email: p.email,
      unidad_id: p.unidad.id,
      unidad_nombre: p.unidad.nombre_largo,
      message_id: null,
    };
    if (!p.email || !CORREO_VALIDO.test(p.email)) {
      registro.push({
        ...base,
        estado: "sin_correo",
        motivo: p.email ? `El correo cargado no es válido: "${p.email}".` : "No tiene correo cargado.",
      });
      continue;
    }
    const problema = await revisarDominio(p.email);
    if (problema) {
      registro.push({ ...base, estado: "error", motivo: problema });
      continue;
    }
    aMandar.push(p);
  }

  const sinCorreo = registro.filter((f) => f.estado === "sin_correo").length;
  const dominioMalo = registro.filter((f) => f.estado === "error").length;

  if (opciones.ensayo) {
    return {
      success: true,
      enviados: aMandar.length,
      sinCorreo,
      dominioMalo,
      omitidos,
      areasSinResponsable: d.areasSinResponsable.length,
    };
  }

  const { enviarMensajesIndividuales } = await import("./correo");
  const r = await enviarMensajesIndividuales(
    aMandar.map((p) => ({ para: p.email!, asunto: p.asunto, texto: p.texto }))
  );
  if (!r.configurado) {
    return {
      success: false,
      error: "El envío de correo no está configurado. Cargá las variables de SMTP y volvé a intentar.",
    };
  }

  const porDireccion = new Map(r.resultados.map((x) => [x.para, x]));
  for (const p of aMandar) {
    const x = porDireccion.get(p.email!);
    registro.push({
      user_id: p.user_id,
      nombre: p.nombre,
      rol: p.rol,
      email: p.email,
      unidad_id: p.unidad.id,
      unidad_nombre: p.unidad.nombre_largo,
      estado: x?.ok ? "enviado" : "error",
      motivo: x?.ok ? null : `El servidor de correo no lo aceptó: ${x?.error ?? "sin respuesta"}`,
      message_id: x?.messageId ? x.messageId.replace(/^<|>$/g, "").toLowerCase() : null,
    });
  }

  const enviados = registro.filter((f) => f.estado === "enviado").length;
  const fallidos = registro.filter((f) => f.estado === "error").length - dominioMalo;

  if (opciones.corteId && !sinRegistro && registro.length > 0) {
    const real = await getPerfilReal();
    const tanda = crypto.randomUUID();
    const { error } = await getSupabaseAdmin()
      .from("informe_envio_destinatario")
      .insert(
        registro.map((f) => ({
          ...f,
          corte_id: opciones.corteId,
          corte_etiqueta: d.etiqueta,
          tanda,
          enviado_por: real?.user_id ?? null,
        }))
      );
    if (error) sinRegistro = error.message;
  }

  const primerError = r.resultados.find((x) => !x.ok)?.error;
  return {
    success: true,
    enviados,
    fallidos,
    sinCorreo,
    dominioMalo,
    omitidos,
    areasSinResponsable: d.areasSinResponsable.length,
    detalle:
      [
        primerError ? `Primer error: ${primerError}` : null,
        sinRegistro ? `No quedó registrado a quién le llegó (${sinRegistro}).` : null,
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  };
}

// ============================================================
// Estado de entrega de un corte
// ============================================================

export interface PendienteDeEntrega {
  nombre: string | null;
  rol: string;
  email: string | null;
  area: string;
  /** rebotado, error, sin_correo, o "nunca" si no estaba cuando se mandó. */
  estado: FilaEnvio["estado"] | "nunca";
  motivo: string;
  cuando: string | null;
  /** El correo del perfil cambió desde que rebotó: el reenvío va a la dirección nueva. */
  correoCorregido: boolean;
  /** El reenvío lo saltea: rebotaría igual porque la dirección no cambió. */
  saltearia: boolean;
}

export interface EstadoEnvioInforme {
  success: boolean;
  error?: string;
  /** Si este corte ya se mandó alguna vez. */
  enviado: boolean;
  primerEnvio?: string;
  ultimoEnvio?: string;
  envios?: number;
  /** Responsables que hoy corresponden al informe. */
  total?: number;
  entregados?: number;
  pendientes?: PendienteDeEntrega[];
  /** Cuántos manda "reenviar a los que no les llegó". */
  reenviables?: number;
  areasSinResponsable?: AreaSinResponsable[];
  /** Si se pudieron leer los rebotes de la casilla. */
  rebotesRevisados?: boolean;
  avisoRebotes?: string;
}

/** Días hacia atrás en que se buscan rebotes: después ya no llegan. */
const DIAS_DE_REBOTES = 15;

/**
 * Lee los rebotes de la casilla y los marca en el registro.
 * Devuelve un aviso si no pudo leerlos.
 */
async function marcarRebotes(filas: FilaEnvio[]): Promise<{ revisados: boolean; aviso?: string }> {
  const limite = Date.now() - DIAS_DE_REBOTES * 86_400_000;
  const abiertas = filas.filter((f) => f.estado === "enviado" && new Date(f.enviado_at).getTime() > limite);
  if (abiertas.length === 0) return { revisados: true };

  const { buscarRebotes, motivoDeRebote } = await import("./rebotes-correo");
  const desde = new Date(Math.min(...abiertas.map((f) => new Date(f.enviado_at).getTime())) - 60_000);
  let rebotes;
  try {
    rebotes = await buscarRebotes(desde);
  } catch (e) {
    return {
      revisados: false,
      aviso: `No se pudo revisar la casilla que envía para ver los rebotes: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  if (rebotes === null) {
    return { revisados: false, aviso: "El correo sale por Resend: los rebotes no se pueden leer desde acá." };
  }

  const sb = getSupabaseAdmin();
  for (const rb of rebotes) {
    // Por Message-ID, que es exacto. Si el envío no lo guardó, por dirección y
    // hora: la fila más nueva a esa dirección enviada antes del rebote.
    const fila =
      (rb.messageIdOriginal && abiertas.find((f) => f.message_id === rb.messageIdOriginal)) ||
      abiertas.find(
        (f) =>
          !f.message_id &&
          mismoCorreo(f.email, rb.destinatario) &&
          new Date(f.enviado_at).getTime() <= rb.fecha.getTime()
      );
    if (!fila || !mismoCorreo(fila.email, rb.destinatario) || fila.estado !== "enviado") continue;

    const cambios = {
      estado: "rebotado" as const,
      motivo: motivoDeRebote(rb.codigo, rb.diagnostico),
      rebote_codigo: rb.codigo,
      rebote_at: rb.fecha.toISOString(),
    };
    const { error } = await sb.from("informe_envio_destinatario").update(cambios).eq("id", fila.id);
    if (!error) Object.assign(fila, cambios);
  }
  return { revisados: true };
}

export async function estadoEnvioInforme(corteId: string): Promise<EstadoEnvioInforme> {
  const perfil = await getPerfilActual();
  if (!perfil) return { success: false, enviado: false, error: "No autenticado" };
  if (perfil.rol !== "admin_funcional") {
    return { success: false, enviado: false, error: "Solo Planificación Estratégica." };
  }

  const r = await filasDelCorte(corteId);
  if (r.error) {
    return {
      success: false,
      enviado: false,
      error: `No se puede leer el registro de envíos (${r.error}). ¿Falta aplicar la migración 069?`,
    };
  }
  const filas = r.filas;
  if (filas.length === 0) return { success: true, enviado: false };

  const rebotes = await marcarRebotes(filas);

  const d = await destinatariosDelCorte(corteId);
  if (!d.ok) return { success: false, enviado: true, error: d.error };

  const pendientes: PendienteDeEntrega[] = [];
  let entregados = 0;
  for (const p of d.lista) {
    const s = situacion(p, filas);
    if (s.entregado) {
      entregados++;
      continue;
    }
    const u = s.ultima;
    const correoCorregido = !!u && !mismoCorreo(u.email, p.email);
    pendientes.push({
      nombre: p.nombre,
      rol: p.rol,
      email: p.email,
      area: p.unidad.nombre_largo,
      estado: u?.estado ?? "nunca",
      motivo: u?.motivo ?? "No estaba cargado como responsable cuando se mandó.",
      cuando: u?.rebote_at ?? u?.enviado_at ?? null,
      correoCorregido,
      saltearia: s.repetiriaRebote,
    });
  }

  const tiempos = filas.map((f) => f.enviado_at).sort();
  return {
    success: true,
    enviado: true,
    primerEnvio: tiempos[0],
    ultimoEnvio: tiempos[tiempos.length - 1],
    envios: new Set(filas.map((f) => f.tanda)).size,
    total: d.lista.length,
    entregados,
    pendientes,
    reenviables: pendientes.filter((p) => !p.saltearia).length,
    areasSinResponsable: d.areasSinResponsable,
    rebotesRevisados: rebotes.revisados,
    avisoRebotes: rebotes.aviso,
  };
}
