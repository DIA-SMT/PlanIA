/**
 * Proyectos prioritarios del POA 2027: tipos y helpers PUROS, compartidos por
 * cliente y servidor (misma regla que plan-rector-comun: nada de base acá).
 *
 * Corrección del 28.10, migración 059.
 */

/*
 * Las áreas que tienen el botón de Proyectos prioritarios ya no están acá: desde
 * el 13.11 (migración 064) son la tabla area_prioritaria, que Planificación
 * cambia desde PlanIA. Ver getAreasConPrioritarios.
 */

/**
 * El Portal de Datos de la Municipalidad — 02.12. Adonde lleva "para ver el
 * historial de tu línea de base ejecutada" cuando la meta no tiene un enlace
 * propio al indicador.
 */
export const PORTAL_DE_DATOS = "https://smtendatos.gob.ar/";

/** 02.12: GeoGestión, en el Portal de Datos: el detalle territorial de la ficha. */
export const GEOGESTION = "https://smtendatos.gob.ar/apps/GeoGestion/";

/** El horizonte del Plan Rector: automático en la ficha. */
export const HORIZONTE_PLAN_RECTOR = 2030;

/** Los años del historial de ejecución: la gestión, hasta el año anterior al POA. */
export const ANIOS_HISTORIAL = [2024, 2025, 2026];

/**
 * 04.11: "¿podrán agregar 2023? Tenemos algunos datos 2023. Que no condicione
 * si no pongo nada." Es anterior a la gestión: se carga como antecedente y no
 * suma al acumulado ni a la proyección del Plan Rector, que cuentan desde 2024.
 * Vacío no cambia nada.
 */
export const ANIOS_ANTECEDENTE = [2023];

/** Todos los años que se pueden cargar en el historial, en orden. */
export const ANIOS_CARGABLES = [...ANIOS_ANTECEDENTE, ...ANIOS_HISTORIAL];

export const PERIODICIDADES = ["Mensual", "Bimestral", "Trimestral", "Semestral", "Anual"];

/** valor null es "sin datos disponibles", que no es cero. */
export interface FilaHistorial {
  anio: number;
  valor: number | null;
}

/**
 * Una meta de la ficha — 04.11: "se debe poder cargar más de un indicador x
 * meta y más de una meta x proyecto". Los id sirven para editar o borrar sin
 * depender de la posición en la lista.
 */
export interface MetaPrioritario {
  id: string;
  valor: number | null;
  /**
   * 26.11: "que la unidad de medida de la línea de base no condicione el
   * nombre de la meta 2027, porque un mismo proyecto puede tener metas que no
   * tienen línea de base". Vacía, la meta usa la de la ficha (unidadDeMeta).
   */
  unidad: string | null;
  descripcion: string | null;
  /**
   * 05.11: "nos tiene que dejar dividir la meta en totales x indicador. Ahora
   * solo deja poner el nombre del indicador". total es lo planificado para el
   * año en ese indicador, en la unidad de medida de la ficha.
   */
  indicadores: IndicadorPrioritario[];
  /**
   * 12.11 (064): "necesitamos que cada meta pueda vincularse con un
   * histórico". Lo ejecutado cada año en esta meta; el de la primera es el
   * que proyecta el Plan Rector.
   */
  historial: FilaHistorial[];
  /** 02.12: ver IndicadorPrioritario.estatico. */
  estatico: boolean;
  /**
   * 02.12 (reunión con la gerencia): "debajo de 200 pacientes iría la línea de
   * base (es el acumulado que tiene la gerencia sobre ese mismo indicador. Si no
   * puede ser automático, lo podemos cargar nosotros)". Se carga a mano; vacía,
   * vale la que salía del historial (lineaBaseDeMeta).
   */
  lineaBase: number | null;
  /**
   * 02.12: "Para ver el historial de tu línea de base ejecutada, hacé click
   * aquí para ir al Portal de datos". El enlace al indicador en el Portal.
   */
  enlacePortal: string | null;
}

export interface IndicadorPrioritario {
  id: string;
  texto: string;
  total: number | null;
  /**
   * 26.11: "varios indicadores, ¿cómo se carga el histórico?". Lo ejecutado
   * cada año en este indicador. El de la meta sigue aparte: es el que usa el
   * Plan Rector.
   */
  historial: FilaHistorial[];
  /**
   * 02.12: "tenemos algunos indicadores que son estáticos y no deberían
   * sumarse en el acumulado". Lo que se carga cada año es cuánto hay (puntos
   * fijos, luminarias instaladas), no cuánto se hizo ese año: el acumulado es
   * el último valor cargado (acumuladoHistorial).
   */
  estatico: boolean;
}

export interface ProyectoPrioritario {
  id: string;
  unidad_id: string;
  anio: number;
  proyecto_id: string | null;
  nombre: string;
  diagnostico: string | null;
  unidad_medida: string | null;
  linea_base_total: number | null;
  linea_base_pendiente: number | null;
  /**
   * 05.11 (063): "en ambas líneas de base se debe poder escribir". Lo escrito,
   * cuando no es un número solo; el número de arriba es la cantidad con la
   * que empieza (leerLineaBase).
   */
  linea_base_total_texto: string | null;
  linea_base_pendiente_texto: string | null;
  linea_base_anio: number | null;
  linea_base_fuente: string | null;
  /** 05.11 (063): "Agregar Observaciones debajo de la línea de base". */
  linea_base_observaciones: string | null;
  /**
   * 05.11 (063): el eje del Plan Rector elegido en la ficha, para cuando no
   * sale del proyecto del POA 2026. Si ese proyecto está imputado, manda él.
   */
  plan_rector_eje_id: string | null;
  historial: FilaHistorial[];
  /** 04.11 (062): las metas del año, cada una con sus indicadores. */
  metas: MetaPrioritario[];
  /**
   * La primera meta: es la que usa el Plan Rector para proyectar. Sale de
   * `metas` al leer la ficha; la columna se mantiene igual al guardar.
   */
  meta_anual: number | null;
  enlace_territorial: string | null;
  presupuesto_area: number | null;
  presupuesto_proyecto: number | null;
  periodicidad: string | null;
  /** 30.10 (060): va en Seguimiento y evolución. */
  justificacion_tecnica: string | null;
  updated_at: string;
}

/**
 * Los campos que se editan uno por uno desde la ficha, y de qué tipo son.
 *
 * 30.10: "eliminar medio de verificación". Sale de la ficha y de esta lista;
 * la columna queda en la base con lo que se haya cargado.
 *
 * 04.11: la meta y el indicador salen de acá; se editan como lista de metas
 * (editarMetaPrioritario y compañía).
 */
export const CAMPOS_PRIORITARIO = {
  nombre: "texto",
  proyecto_id: "proyecto",
  diagnostico: "texto",
  unidad_medida: "texto",
  // 05.11: las líneas de base aceptan texto (leerLineaBase).
  linea_base_total: "linea_base",
  linea_base_pendiente: "linea_base",
  linea_base_anio: "anio",
  linea_base_fuente: "texto",
  linea_base_observaciones: "texto",
  plan_rector_eje_id: "eje",
  enlace_territorial: "enlace",
  presupuesto_area: "numero",
  presupuesto_proyecto: "numero",
  periodicidad: "periodicidad",
  justificacion_tecnica: "texto",
} as const;

export type CampoPrioritario = keyof typeof CAMPOS_PRIORITARIO;

/**
 * Los años del historial con su acumulado. El acumulado se corta en el primer
 * año sin datos: sumar de ahí en adelante sería contar ese año como cero.
 */
export function historialConAcumulado(
  historial: FilaHistorial[]
): { anio: number; valor: number | null; acumulado: number | null }[] {
  let acumulado: number | null = 0;
  return ANIOS_HISTORIAL.map((anio) => {
    const valor = historial.find((h) => h.anio === anio)?.valor ?? null;
    acumulado = acumulado === null || valor === null ? null : acumulado + valor;
    return { anio, valor, acumulado };
  });
}

/**
 * El acumulado de la gestión de una fila del historial — 02.12. Si suma, el de
 * historialConAcumulado (se corta en el primer año sin datos). Si es estático,
 * el último año cargado.
 */
export function acumuladoHistorial(
  historial: FilaHistorial[],
  estatico: boolean
): { valor: number | null; anio: number | null } {
  if (estatico) {
    const ultimo = [...ANIOS_HISTORIAL]
      .reverse()
      .map((anio) => ({ anio, valor: historial.find((h) => h.anio === anio)?.valor ?? null }))
      .find((h) => h.valor !== null);
    return ultimo ? { valor: ultimo.valor, anio: ultimo.anio } : { valor: null, anio: null };
  }
  const conAcumulado = historialConAcumulado(historial);
  return { valor: conAcumulado[conAcumulado.length - 1]?.acumulado ?? null, anio: null };
}

/** La unidad de una meta: la suya o, si no tiene, la de la línea de base de la ficha. */
export function unidadDeMeta(ficha: { unidad_medida: string | null }, meta: { unidad: string | null } | undefined): string {
  return meta?.unidad?.trim() || ficha.unidad_medida?.trim() || "";
}

/**
 * Línea de base - ejecutado — 26.11: "debería ser ejecutada y no relevada,
 * porque se calcula automático con el portal y el portal tiene ejecuciones, no
 * relevamientos. Sería la sumatoria del histórico".
 *
 * La suma de lo cargado en el historial de la primera meta, que es la que va
 * con la línea de base, 2023 incluido. Los años sin datos no se cuentan, y se
 * dice cuáles se sumaron. Sin ningún año cargado, null: vale lo escrito a mano.
 */
export function lineaBaseEjecutada(
  historial: FilaHistorial[],
  estatico = false
): { total: number; anios: number[]; ultimo: boolean } | null {
  const cargados = ANIOS_CARGABLES.map((anio) => ({ anio, valor: historial.find((h) => h.anio === anio)?.valor ?? null })).filter(
    (h): h is { anio: number; valor: number } => h.valor !== null
  );
  if (cargados.length === 0) return null;
  // 02.12: si la meta es estática, la línea de base es lo que hay al último año cargado.
  if (estatico) {
    const ultimo = cargados[cargados.length - 1];
    return { total: ultimo.valor, anios: [ultimo.anio], ultimo: true };
  }
  return { total: cargados.reduce((s, h) => s + h.valor, 0), anios: cargados.map((h) => h.anio), ultimo: false };
}

/**
 * La línea de base de una meta — 02.12. La cargada a mano; si no hay, la que
 * daba el historial (que ya no se carga en la ficha, pero lo cargado se
 * conserva); y para la primera meta, la línea de base ejecutada de la ficha.
 */
export function lineaBaseDeMeta(
  meta: MetaPrioritario,
  ficha?: { linea_base_total: number | null }
): number | null {
  if (meta.lineaBase !== null) return meta.lineaBase;
  const ejecutada = lineaBaseEjecutada(meta.historial, meta.estatico);
  if (ejecutada) return ejecutada.total;
  return ficha?.linea_base_total ?? null;
}

/** "2023, 2024 y 2026". */
export function listaAnios(anios: number[]): string {
  return anios.length <= 1 ? anios.join("") : `${anios.slice(0, -1).join(", ")} y ${anios[anios.length - 1]}`;
}

/** 04.11: los años de antecedente (2023), con su valor y sin acumulado. */
export function historialAntecedente(historial: FilaHistorial[]): { anio: number; valor: number | null }[] {
  return ANIOS_ANTECEDENTE.map((anio) => ({
    anio,
    valor: historial.find((h) => h.anio === anio)?.valor ?? null,
  }));
}

/** El año en que arranca la gestión: el historial y la meta acumulada se cuentan desde acá. */
export const INICIO_GESTION = 2024;

/**
 * "Ver avance del proyecto" en el Plan Rector — corrección del 28.10, punto 3.
 *
 * "El plan rector dice que debemos reparar calles. Tenemos 500 cuadras para
 * reparar, hasta 2030 se deberían reparar x cantidad y a nosotros nos
 * corresponde reparar hasta 2027 (ahí termina el mandato) x cantidad. A su vez,
 * nuestra capacidad operativa es X, por lo tanto nuestra META PLAN RECTOR para
 * 2027 es x."
 *
 * Todo sale de la ficha del proyecto prioritario, con las cuentas del modelo
 * (800 pendientes, 240 ejecutadas, meta 60):
 *   objetivo al 2030      = la línea de base pendiente                     800
 *   objetivo al 2027      = la parte proporcional: 4 de los 6 años
 *                           del plan (2024 a 2030)                         533 (66,7 %)
 *   capacidad operativa   = lo ejecutado hasta 2026 + la meta 2027         300 (37,5 %)
 *   brecha                = objetivo al 2027 − capacidad                   233 (29,2 puntos)
 *   brecha pendiente      = objetivo al 2030 − capacidad                   500
 *
 * Lo que no se puede calcular queda en null y la pantalla dice qué falta: un
 * año sin datos no se cuenta como cero.
 */
export interface ProyeccionPrioritario {
  id: string;
  /** El año del POA: la meta es de este año y lo ejecutado llega hasta el anterior. */
  anio: number;
  nombre: string;
  unidad: string;
  objetivo: number | null;
  ejecutado: number | null;
  pendientes: number | null;
  /** La parte del objetivo que corresponde a la gestión, de 0 a 1. */
  fraccion: number;
  objetivo2027: number | null;
  saldo2030: number | null;
  meta: number | null;
  capacidad: number | null;
  brecha: number | null;
  brechaPendiente: number | null;
}

export function proyeccionPrioritario(f: ProyectoPrioritario, anio: number): ProyeccionPrioritario {
  const fraccion = (anio - INICIO_GESTION + 1) / (HORIZONTE_PLAN_RECTOR - INICIO_GESTION);
  const objetivo = f.linea_base_pendiente;
  // 02.12: lo ejecutado es la línea de base de la primera meta.
  const ejecutado = f.metas[0] ? lineaBaseDeMeta(f.metas[0], f) : acumuladoHistorial(f.historial, false).valor;
  const objetivo2027 = objetivo === null ? null : Math.round(objetivo * fraccion);
  const capacidad = ejecutado === null || f.meta_anual === null ? null : ejecutado + f.meta_anual;
  return {
    id: f.id,
    anio,
    nombre: f.nombre,
    unidad: unidadDeMeta(f, f.metas[0]),
    objetivo,
    ejecutado,
    pendientes: objetivo === null || ejecutado === null ? null : Math.max(objetivo - ejecutado, 0),
    fraccion,
    objetivo2027,
    saldo2030: objetivo === null || objetivo2027 === null ? null : objetivo - objetivo2027,
    meta: f.meta_anual,
    capacidad,
    brecha: objetivo2027 === null || capacidad === null ? null : objetivo2027 - capacidad,
    brechaPendiente: objetivo === null || capacidad === null ? null : Math.max(objetivo - capacidad, 0),
  };
}

/** Un porcentaje con un decimal, como en el modelo: "66,7 %". */
export function porcentajeArg(parte: number, total: number): string {
  if (!total) return "—";
  return `${((parte / total) * 100).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

/** Un número como lo escribe alguien en Argentina: "3.000", "1.250,5". */
export function numeroArg(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

/**
 * Lee un número escrito a mano. Acepta "3.000", "3000", "1.250,5" y "$ 12.000".
 *
 * 30.10: "debería poder no completarse las líneas de base porque no en todos
 * los casos tenemos esa info". Vacío ya se podía; lo que trababa era escribir
 * "-" para decir que no hay dato, que daba error. Un guion, "s/d" o "sin
 * datos" cuentan como vacío.
 */
const SIN_DATO = /^(-+|—|–|s\/d|sd|sin\s*datos?|n\/a|no)$/i;

export function leerNumero(texto: string): number | null | "invalido" {
  if (SIN_DATO.test(texto.trim())) return null;
  const limpio = texto.replace(/[$\s]/g, "");
  if (!limpio) return null;
  // Con coma: la coma es el decimal y los puntos, miles. Sin coma, los puntos
  // seguidos de tres cifras son miles ("3.000"); si no, es un decimal ("2.5").
  const normal = limpio.includes(",")
    ? limpio.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(limpio)
      ? limpio.replace(/\./g, "")
      : limpio;
  const n = Number(normal);
  return Number.isFinite(n) && n >= 0 ? n : "invalido";
}

/**
 * Una línea de base escrita a mano — 05.11: "se debe poder escribir. Solo
 * recibe números".
 *
 * Un número solo ("3.000") se guarda como número, como antes. Otro texto se
 * guarda como texto, y el número es la cantidad con la que empieza ("930
 * basurales relevados" → 930), para que el Plan Rector pueda seguir
 * proyectando. Si no empieza con una cantidad, no hay número: no se adivina.
 */
export function leerLineaBase(escrito: string): { numero: number | null; texto: string | null } {
  const t = escrito.trim();
  const n = leerNumero(t);
  if (n !== "invalido") return { numero: n, texto: null };
  const inicio = t.match(/^\$?\s*(\d[\d.,]*)/)?.[1].replace(/[.,]+$/, "");
  const inicial = inicio ? leerNumero(inicio) : null;
  return { numero: typeof inicial === "number" ? inicial : null, texto: t };
}

/** Solo enlaces web: es lo que se convierte en QR y se abre desde la ficha. */
export function esEnlaceWeb(texto: string | null | undefined): boolean {
  if (!texto) return false;
  try {
    const u = new URL(texto);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Lee un historial tal como viene de la base. valor null es "sin datos
 * disponibles", que no es cero.
 */
export function leerHistorial(raw: unknown): FilaHistorial[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h): h is Record<string, unknown> => !!h && typeof h === "object")
    .map((h) => {
      const valor = h.valor === null || h.valor === undefined || h.valor === "" ? null : Number(h.valor);
      return { anio: Number(h.anio), valor: valor !== null && Number.isFinite(valor) ? valor : null };
    })
    .filter((h) => Number.isInteger(h.anio));
}

/**
 * Lee la lista de metas tal como viene de la base, sin confiar en su forma.
 *
 * 12.11: cada meta trae su historial. Una primera meta que todavía no lo tiene
 * (ficha de antes de la migración 064) se queda con el de la ficha, que era
 * el único.
 */
export function leerMetas(raw: unknown, historialFicha: FilaHistorial[] = []): MetaPrioritario[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
    .map((m, i) => {
      const valor = m.valor === null || m.valor === undefined || m.valor === "" ? null : Number(m.valor);
      return {
        id: String(m.id ?? ""),
        valor: valor !== null && Number.isFinite(valor) ? valor : null,
        unidad: typeof m.unidad === "string" && m.unidad.trim() ? m.unidad.trim() : null,
        estatico: m.estatico === true,
        lineaBase: (() => {
          const n = m.lineaBase === null || m.lineaBase === undefined || m.lineaBase === "" ? null : Number(m.lineaBase);
          return n !== null && Number.isFinite(n) ? n : null;
        })(),
        enlacePortal: typeof m.enlacePortal === "string" && m.enlacePortal.trim() ? m.enlacePortal.trim() : null,
        descripcion: typeof m.descripcion === "string" && m.descripcion.trim() ? m.descripcion : null,
        indicadores: Array.isArray(m.indicadores)
          ? (m.indicadores as Record<string, unknown>[])
              .filter((i) => !!i && typeof i === "object")
              .map((i) => {
                const total = i.total === null || i.total === undefined || i.total === "" ? null : Number(i.total);
                return {
                  id: String(i.id ?? ""),
                  texto: String(i.texto ?? ""),
                  total: total !== null && Number.isFinite(total) ? total : null,
                  historial: leerHistorial(i.historial),
                  estatico: i.estatico === true,
                };
              })
          : [],
        historial: "historial" in m ? leerHistorial(m.historial) : i === 0 ? historialFicha : [],
      };
    })
    .filter((m) => m.id);
}
