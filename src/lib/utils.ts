import type { EstadoSemaforo } from "@/types/database";

// -------------------------------------------------------
// Helpers de presentacion
// -------------------------------------------------------

// El estado "rojo" (No iniciado) usa el token `info`, que desde el 30.07 vuelve
// a valer rojo (ver globals.css). El 28.07 se había probado en celeste.
export function semaforoColor(estado: EstadoSemaforo): string {
  const map: Record<EstadoSemaforo, string> = {
    verde: "bg-success",
    amarillo: "bg-warning",
    rojo: "bg-info",
    gris: "bg-muted/40",
    sin_datos: "bg-primary/20",
  };
  return map[estado] ?? "bg-muted/20";
}

// Etiqueta semantica correcta:
// "sin_datos" NO es "Atrasado". Es "Pendiente" — aun no se cargo seguimiento.
export function semaforoLabel(estado: EstadoSemaforo): string {
  const map: Record<EstadoSemaforo, string> = {
    verde: "Finalizado",
    amarillo: "En ejecución",
    rojo: "No iniciado",
    gris: "Inactivo",
    sin_datos: "Sin datos",
  };
  return map[estado] ?? "Pendiente";
}

export function semaforoTextColor(estado: EstadoSemaforo): string {
  const map: Record<EstadoSemaforo, string> = {
    verde: "text-success",
    amarillo: "text-warning",
    rojo: "text-info",
    gris: "text-muted",
    sin_datos: "text-primary/70",
  };
  return map[estado] ?? "text-muted";
}

// ---------------------------------------------------------------------------
// Normalización para los motores de búsqueda (correcciones 28.07): la búsqueda
// no debe distinguir mayúsculas/minúsculas, ni tildes, ni el punto final y las
// comas. Se aplica tanto al término buscado como al texto donde se busca.
// ---------------------------------------------------------------------------
export function normalizarBusqueda(t: string | null | undefined): string {
  return (t ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "") // saca tildes y diéresis
    .toLowerCase()
    .replace(/[.,;:!?'"()[\]\-¡¿“”]/g, " ") // puntuación → espacio
    .replace(/\s+/g, " ")
    .trim();
}

// true si `texto` contiene el término buscado, ignorando caso, tildes y puntuación.
export function coincideBusqueda(
  texto: string | null | undefined,
  termino: string
): boolean {
  if (!termino) return true;
  return normalizarBusqueda(texto).includes(termino);
}

// Texto que en realidad representa "sin valor" (placeholders de importación:
// "-", "—", "N/A", "s/d", ".", vacío).
export function textoEsVacio(t: string | null | undefined): boolean {
  const s = (t ?? "").trim();
  return s === "" || /^(-+|—+|–+|n\/?a|s\/?d|\.)$/i.test(s);
}

// Texto que representa un cero ("0", "0%", "0,0").
export function textoEsCero(t: string): boolean {
  return /^0+([.,]0+)?$/.test(t.replace(/[%\s]/g, ""));
}

// Estado del semáforo para mostrar en la UI. La fuente de verdad es
// estado_semaforo (recalculado al cargar), pero acá se blindan las reglas del
// 16.07 por si quedara algún dato viejo desalineado:
//   * valor numérico → lo que tenga guardado (0 ya se guarda como rojo)
//   * texto "No" o "0" → No iniciado (rojo)
//   * sin valor cargado / placeholder → Sin datos (aunque tenga objetivo)
//   * resto → lo que tenga guardado
export function estadoVisualIndicador(ind: {
  estado_semaforo: EstadoSemaforo;
  valor_actual: number | null;
  valor_actual_texto: string | null;
}): EstadoSemaforo {
  if (ind.valor_actual != null) return ind.estado_semaforo;
  const s = (ind.valor_actual_texto ?? "").trim();
  if (textoEsVacio(s)) return "sin_datos";
  if (/^no$/i.test(s) || textoEsCero(s)) return "rojo";
  return ind.estado_semaforo;
}

/**
 * Una fecha, leída para mostrarla acá.
 *
 * `new Date("2026-09-30")` —una fecha sola, sin hora— la interpreta JavaScript
 * como medianoche UTC, que en Argentina cae a las 21:00 del DÍA ANTERIOR. Todo
 * lo que sale de una columna `date` se mostraba corrido un día: el inicio y el
 * fin de cada proyecto, el vencimiento de cada hito, la fecha del corte
 * trimestral, la fecha de cada actividad de la agenda. Se veía claro en
 * `/territorio/actividades`, que rotulaba "29 de sept" con el cartel "hoy" al
 * lado un 30 de septiembre.
 *
 * Con la hora explícita se lee como medianoche local y la fecha es la que dice.
 * Un timestamp completo ya trae su hora y su zona, así que no entra por acá y
 * se sigue leyendo como antes.
 */
function aFechaLocal(fecha: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? new Date(fecha + "T00:00:00") : new Date(fecha);
}

export function formatFechaRelativa(fecha: string | null): string {
  if (!fecha) return "Sin fecha";
  const ahora = new Date();
  const target = aFechaLocal(fecha);
  const diffMs = ahora.getTime() - target.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDias < 0) {
    const diasFaltan = Math.abs(diffDias);
    if (diasFaltan === 0) return "Hoy";
    if (diasFaltan === 1) return "Mañana";
    if (diasFaltan < 7) return `En ${diasFaltan} días`;
    if (diasFaltan < 30) return `En ${Math.floor(diasFaltan / 7)} sem.`;
    return `En ${Math.floor(diasFaltan / 30)} mes(es)`;
  }
  if (diffDias === 0) return "Hoy";
  if (diffDias === 1) return "Ayer";
  if (diffDias < 7) return `Hace ${diffDias} días`;
  if (diffDias < 30) return `Hace ${Math.floor(diffDias / 7)} sem.`;
  return `Hace ${Math.floor(diffDias / 30)} mes(es)`;
}

export function formatFecha(fecha: string | null): string {
  if (!fecha) return "—";
  return aFechaLocal(fecha).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Fecha y hora exactas, para "última carga".
 *
 * 09.09, párrafo 740: la tarjeta de la meta decía "Última actualización: Hace 1
 * mes(es)" y pidieron la fecha exacta. Va con la hora porque una carga pasa en
 * un momento puntual y dos cargas del mismo día se distinguen.
 */
export function formatFechaHora(fecha: string | null): string {
  if (!fecha) return "—";
  return aFechaLocal(fecha).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function calcularPorcentajeMeta(meta: {
  tipo_medicion: string;
  valor_actual: number | null;
  valor_meta: number | null;
  valor_linea_base: number | null;
  nivel_actual: string | null;
  escala_cualitativa: { niveles: { clave: string; valor_numerico: number }[] } | null;
  metadata: Record<string, unknown>;
}): number | null {
  // Si no hay valor actual reportado, no hay porcentaje calculable
  if (meta.valor_actual == null && meta.nivel_actual == null) return null;

  if (meta.tipo_medicion === "cuantitativo") {
    if (meta.valor_meta == null || meta.valor_actual == null) return null;
    const base = meta.valor_linea_base ?? 0;
    const rango = meta.valor_meta - base;
    if (rango === 0) return meta.valor_actual >= meta.valor_meta ? 100 : 0;
    const invertida = meta.metadata?.invertida === true;
    if (invertida) {
      return Math.max(0, Math.min(100, Math.round(((base - meta.valor_actual) / (base - meta.valor_meta)) * 100)));
    }
    return Math.max(0, Math.min(100, Math.round(((meta.valor_actual - base) / rango) * 100)));
  }

  if (meta.tipo_medicion === "cualitativo" && meta.escala_cualitativa && meta.nivel_actual) {
    const nivel = meta.escala_cualitativa.niveles.find(
      (n) => n.clave === meta.nivel_actual
    );
    return nivel?.valor_numerico ?? null;
  }

  if (meta.tipo_medicion === "hito_unico") {
    return meta.valor_actual === 1 ? 100 : 0;
  }

  return null;
}

// Determina si un proyecto tiene algun avance cargado
export function proyectoTieneSeguimiento(metas: { ultima_actualizacion: string | null }[]): boolean {
  return metas.some((m) => m.ultima_actualizacion != null);
}

// Las dos funciones que vivian aca —calcularEstadoProyecto y
// calcularAvancePorIndicadores— se borraron el 09.09 (parrafo 721). Eran la
// tercera y la cuarta regla de semaforo del sistema, con umbrales propios
// (verde desde el 70 %) y criterios distintos de los de abajo. La de
// indicadores la usaba la pantalla /proyectos, que por eso marcaba 132
// proyectos "Finalizados" contra los 73 del Panel Ejecutivo, 60 de ellos por
// debajo del 100 %. La de metas era el fallback de ProyectoCard y no se
// disparaba nunca. Ahora todo el sistema mide con la cascada de abajo.

// ---------------------------------------------------------------------------
// Cascada de avance: indicador → meta → proyecto → dirección (correcciones
// 16.07). El avance se propaga hacia arriba y se pondera contando TODOS los
// hijos (los que no tienen dato cuentan como 0 %), para que un solo hijo al
// 100 % no dispare el total al 100 %.
// ---------------------------------------------------------------------------

export type AvanceNivel = {
  pct: number | null; // 0-100, o null si ningún hijo tiene dato
  estado: EstadoSemaforo;
  conDatos: number; // hijos con dato cargado
  total: number; // total de hijos
};

// Estado (semáforo) derivado de un porcentaje de avance:
//   sin dato → "sin_datos"; 0 → No iniciado (rojo); 100 → Finalizado (verde);
//   intermedio → En ejecución (amarillo).
export function estadoDeAvance(pct: number | null): EstadoSemaforo {
  if (pct == null) return "sin_datos";
  if (pct >= 100) return "verde";
  if (pct <= 0) return "rojo";
  return "amarillo";
}

const porEstadoPct = (e: EstadoSemaforo): number =>
  e === "verde" ? 100 : e === "amarillo" ? 50 : 0;

// % de avance de UN indicador (0-100), o null si no tiene dato cargado.
export function avanceIndicador(ind: {
  valor_actual: number | null;
  valor_objetivo: number | null;
  valor_actual_texto?: string | null;
  estado_semaforo: EstadoSemaforo;
  metadata?: Record<string, unknown> | null;
}): number | null {
  const invertida = (ind.metadata as Record<string, unknown> | undefined)?.invertida === true;
  if (ind.valor_actual != null) {
    if (ind.valor_objetivo != null) {
      const base = 0;
      if (ind.valor_objetivo === base) return ind.valor_actual >= ind.valor_objetivo ? 100 : 0;
      const raw = invertida
        ? ((base - ind.valor_actual) / (base - ind.valor_objetivo)) * 100
        : (ind.valor_actual / ind.valor_objetivo) * 100;
      return Math.max(0, Math.min(100, Math.round(raw)));
    }
    // Numérico sin objetivo: 0 = No iniciado; resto según su estado.
    return ind.valor_actual === 0 && !invertida ? 0 : porEstadoPct(ind.estado_semaforo);
  }
  const texto = (ind.valor_actual_texto ?? "").trim();
  if (!textoEsVacio(texto)) {
    if (/^no$/i.test(texto) || textoEsCero(texto)) return 0;
    // Correcciones 05.11: "lo puse como en ejecución SIN ASIGNARLE UN VALOR
    // NUMÉRICO, se cambió [el avance de la meta] de 63 % a 83 %. No debería
    // ser así porque no estoy agregando un dato cuantitativo". Con objetivo
    // numérico el avance sale de la cantidad: cambiar solo el estado a "En
    // ejecución" no suma. Finalizado sí vale 100: dice que se cumplió. Los
    // indicadores sin objetivo numérico (Sí/No, Realizado) siguen con el 50 %.
    if (ind.valor_objetivo != null && ind.estado_semaforo === "amarillo") return 0;
    return porEstadoPct(ind.estado_semaforo);
  }
  return null; // sin dato
}

/**
 * Promedio de un CONJUNTO DE PROYECTOS: un área, una dirección, un ámbito del
 * Plan Rector.
 *
 * Promedia solo los proyectos que tienen dato. Un proyecto sin ningún indicador
 * cargado no entra: no se sabe si avanzó, y meterlo como cero confunde "sin
 * datos" con "sin avance". Es la fórmula que el propio Anexo del cliente define
 * y la que usan el Plan Rector y los dos informes trimestrales.
 *
 * Los NO INICIADOS sí entran, y entran como 0: tienen carga y su avance dio
 * cero, que es un dato y no una ausencia.
 *
 * No confundir con `avanceAgregado`, que es para lo de ADENTRO de un proyecto
 * —indicadores dentro de una meta, metas dentro de un proyecto— donde una meta
 * sin dato sí pesa como cero. Son dos reglas distintas a propósito: el Anexo
 * habla de proyectos.
 *
 * Existe para que la regla esté escrita UNA vez. El 16.09 estaba copiada en el
 * Plan Rector y en el reporte, y "Avance por Dirección" se había quedado con la
 * vieja: 15 de las 49 direcciones mostraban un número distinto según qué
 * pantalla se abriera.
 */
export function promedioDeProyectos(pcts: (number | null)[]): AvanceNivel {
  const total = pcts.length;
  const conDato = pcts.filter((p): p is number => p != null);
  if (conDato.length === 0) return { pct: null, estado: "sin_datos", conDatos: 0, total };
  const pct = Math.round(conDato.reduce((a, p) => a + p, 0) / conDato.length);
  return { pct, estado: estadoDeAvance(pct), conDatos: conDato.length, total };
}

// Agrega los % de los hijos (contando todos; los null = 0 %). Si ninguno tiene
// dato → pct null (sin datos).
export function avanceAgregado(pcts: (number | null)[]): AvanceNivel {
  const total = pcts.length;
  const conDatos = pcts.filter((p) => p != null).length;
  if (total === 0 || conDatos === 0) {
    return { pct: null, estado: "sin_datos", conDatos, total };
  }
  const suma = pcts.reduce((a: number, p) => a + (p ?? 0), 0);
  const pct = Math.round(suma / total);
  return { pct, estado: estadoDeAvance(pct), conDatos, total };
}

// % de una meta: se deriva de sus indicadores. Si la meta no tiene indicadores,
// se usa su propio avance (metaPropioPct, calculado con calcularPorcentajeMeta).
export function avanceMeta(
  indicadores: Parameters<typeof avanceIndicador>[0][],
  metaPropioPct: number | null
): AvanceNivel {
  if (indicadores.length > 0) {
    return avanceAgregado(indicadores.map(avanceIndicador));
  }
  return {
    pct: metaPropioPct,
    estado: estadoDeAvance(metaPropioPct),
    conDatos: metaPropioPct != null ? 1 : 0,
    total: 0,
  };
}

// Avance global a partir de la CANTIDAD de proyectos por estado (no del avance
// individual de cada uno): finalizado = 100 %, en ejecución = 50 %, sobre el
// total de proyectos (los "sin datos" cuentan como 0 %). Devuelve null si el
// conjunto está vacío.
export function avanceGlobalPorEstado(dist: {
  verde: number;
  amarillo: number;
  rojo: number;
  sin_datos: number;
}): number | null {
  const total = dist.verde + dist.amarillo + dist.rojo + dist.sin_datos;
  if (total === 0) return null;
  return Math.round((dist.verde * 100 + dist.amarillo * 50) / total);
}

// ---------------------------------------------------------------------------
// Avance global (correcciones 28.07): se mide porcentualmente sumando los
// proyectos FINALIZADOS + los EN EJECUCIÓN sobre el total de proyectos del
// ámbito. No pondera por avance individual ni por peso de metas: es conteo.
// Los "no iniciados" y los "sin datos" quedan fuera del numerador: el 30.07 el
// anillo pasa a pintar solo la porción ejecutada y el resto queda en gris.
// ---------------------------------------------------------------------------

export type DistribucionEstados = {
  verde: number;
  amarillo: number;
  rojo: number;
  sin_datos: number;
};

export function totalDistribucion(d: DistribucionEstados): number {
  return d.verde + d.amarillo + d.rojo + d.sin_datos;
}

export function avanceGlobalPorConteo(d: DistribucionEstados): number | null {
  const total = totalDistribucion(d);
  if (total === 0) return null;
  return Math.round(((d.verde + d.amarillo) / total) * 100);
}

/**
 * Qué puede medir el velocímetro del Panel.
 *
 * 01.10: se agregó el selector. 05.10: la medida por defecto pasa a ser el
 * GRADO DE AVANCE, y es la misma que usa el informe trimestral.
 *
 * Por qué cambió la de por defecto. El informe de Ambiente decía 98 % y la
 * respuesta fue "es imposible que vayan un 98 % porque estamos en septiembre".
 * Tenían razón: con la cuenta por conteo, sus 40 proyectos en ejecución —que
 * van por la mitad, 51 % en promedio— contaban como si estuvieran terminados.
 * Con el grado de avance, cada proyecto aporta lo que de verdad avanzó y
 * Ambiente da 60 %.
 *
 * Los proyectos sin datos quedan AFUERA de la cuenta, ni arriba ni abajo:
 * "no deben sumar nada, es como si no existieran" (05.10). Es la regla del
 * Anexo metodológico del propio cliente, que `promedioDeProyectos` ya aplica
 * desde el 16.09. Dijeron "por ahora": si pasan a contar como cero, el cambio
 * es usar `avanceAgregado` en vez de `promedioDeProyectos`, en un solo lugar.
 *
 * Panel e informe tienen que ser LA MISMA cuenta, no dos que coinciden: "deben
 * ser iguales" (05.10), que es lo mismo que se pidió el 21.09. Por eso la medida
 * `avance` y el informe llaman a la misma función con los mismos datos. Las
 * demás medidas son solo de pantalla: el informe no las mira, porque un
 * documento que se emite y se firma no puede depender de un desplegable.
 */
export const MEDIDAS_PANEL = [
  {
    clave: "avance",
    rotulo: "Grado de avance",
    subtitulo: "Promedio del avance de cada proyecto del ámbito.",
    estados: [] as (keyof DistribucionEstados)[],
    explica:
      "el promedio del avance de cada proyecto: uno terminado aporta 100 %, uno que va por la mitad aporta 50 %, uno que no arrancó aporta 0 %. Los que no tienen ningún dato cargado no entran en la cuenta. Es la misma medida que usa el informe trimestral.",
  },
  {
    clave: "ejecucion",
    rotulo: "En ejecución",
    subtitulo: "Proyectos en ejecución sobre el total del ámbito.",
    estados: ["amarillo"] as (keyof DistribucionEstados)[],
    explica: "la proporción de proyectos que están en marcha sobre el total del ámbito.",
  },
  {
    clave: "cumplimiento",
    rotulo: "Finalizados + en ejecución",
    subtitulo: "Proyectos finalizados o en ejecución sobre el total del ámbito.",
    estados: ["verde", "amarillo"] as (keyof DistribucionEstados)[],
    explica:
      "la proporción de proyectos finalizados o en marcha sobre el total del ámbito. Un proyecto en ejecución cuenta entero, vaya por donde vaya: por eso da más alto que el grado de avance.",
  },
  {
    clave: "finalizados",
    rotulo: "Finalizados",
    subtitulo: "Proyectos finalizados sobre el total del ámbito.",
    estados: ["verde"] as (keyof DistribucionEstados)[],
    explica: "la proporción de proyectos ya terminados sobre el total del ámbito.",
  },
  {
    clave: "no_iniciados",
    rotulo: "No iniciados",
    subtitulo: "Proyectos no iniciados sobre el total del ámbito.",
    estados: ["rojo"] as (keyof DistribucionEstados)[],
    explica: "la proporción de proyectos que todavía no arrancaron sobre el total del ámbito.",
  },
  {
    clave: "sin_datos",
    rotulo: "Sin datos",
    subtitulo: "Proyectos sin ningún dato cargado sobre el total del ámbito.",
    estados: ["sin_datos"] as (keyof DistribucionEstados)[],
    explica:
      "la proporción de proyectos sin ningún avance cargado sobre el total del ámbito. No dice que estén parados: dice que no se sabe.",
  },
] as const;

export type MedidaPanel = (typeof MEDIDAS_PANEL)[number]["clave"];

/** La medida elegida, o la de por defecto si llega cualquier otra cosa. */
export function medidaDe(clave: string | null | undefined) {
  return MEDIDAS_PANEL.find((m) => m.clave === clave) ?? MEDIDAS_PANEL[0];
}

/**
 * El número del velocímetro para una medida.
 *
 * `pcts` es el avance de cada proyecto del ámbito (null = sin datos). Lo usa
 * solo el grado de avance; las otras medidas cuentan proyectos por estado.
 *
 * No existe una medida "todos": sería el total sobre el total, 100 % siempre,
 * que no dice nada.
 */
export function porcentajeDeMedida(
  d: DistribucionEstados,
  clave: string | null | undefined,
  pcts: (number | null)[] = []
): number | null {
  const medida = medidaDe(clave);
  if (medida.clave === "avance") return promedioDeProyectos(pcts).pct;
  if (medida.clave === "cumplimiento") return avanceGlobalPorConteo(d);
  const total = totalDistribucion(d);
  if (total === 0) return null;
  const parte = medida.estados.reduce((acc, e) => acc + d[e], 0);
  return Math.round((parte / total) * 100);
}

// ---------------------------------------------------------------------------
// Variable tiempo (correcciones 23.07): el avance considera el PLAZO.
// Regla "cumplió dentro del plazo":
//   * antes de fecha_inicio  → Programado (no cuenta aún)
//   * dentro del plazo       → avance normal según progreso
//   * venció y llegó al 100% → verde (cumplió)
//   * venció sin llegar      → rojo, aunque tenga avance parcial
// El "hoy" (YYYY-MM-DD) se calcula en el servidor y se pasa como argumento;
// no se materializa en BD porque el estado por plazo cambia día a día.
// ---------------------------------------------------------------------------

export type EstadoPlazo = "sin_plazo" | "programado" | "vigente" | "vencido";

// Comparación lexicográfica de fechas ISO "YYYY-MM-DD" (válida para ese formato).
/** Zona del municipio. Vercel corre en UTC y Tucumán es UTC-3. */
export const ZONA_MUNICIPIO = "America/Argentina/Tucuman";

/**
 * La fecha de HOY en Tucumán, en ISO (YYYY-MM-DD).
 *
 * Usar esto y no `new Date().toISOString().slice(0,10)`, que devuelve la fecha
 * UTC: entre las 21:00 y la medianoche de Tucumán el servidor ya está en el día
 * siguiente. Para el corte trimestral eso significaba que apretar "tomar la
 * foto" el 30 de septiembre a las 21:30 guardaba el cierre del tercer trimestre
 * fechado el 1 de octubre, o sea como cuarto trimestre.
 *
 * `en-CA` porque su formato corto ya es YYYY-MM-DD.
 */
export function hoyLocal(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_MUNICIPIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function estadoPlazo(
  inicio: string | null | undefined,
  fin: string | null | undefined,
  hoy: string
): EstadoPlazo {
  if (!inicio && !fin) return "sin_plazo";
  if (inicio && hoy < inicio) return "programado";
  if (fin && hoy > fin) return "vencido";
  return "vigente";
}

type IndicadorConPlazo = Parameters<typeof avanceIndicador>[0] & {
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
};

// % del indicador para promediar considerando el plazo: null si aún no arrancó
// (Programado); si no, el avance real (que ya vale 100 cuando alcanzó objetivo).
export function avanceIndicadorEnPlazo(ind: IndicadorConPlazo, hoy: string): number | null {
  if (estadoPlazo(ind.fecha_inicio, ind.fecha_fin, hoy) === "programado") return null;
  return avanceIndicador(ind);
}

// Semáforo del indicador (badge) considerando el plazo.
// Correcciones 28.07: si el indicador ya está reportado como FINALIZADO, el
// vencimiento del plazo no lo degrada. Estamos en instancia de corrección y
// muchos finalizados se cargan tarde; no deben salir vencidos/no iniciados.
export function estadoIndicadorEnPlazo(
  ind: IndicadorConPlazo & { valor_actual_texto: string | null },
  hoy: string
): EstadoSemaforo {
  const plazo = estadoPlazo(ind.fecha_inicio, ind.fecha_fin, hoy);
  if (plazo === "programado") return "sin_datos"; // se muestra como "Programado"
  if (plazo === "vencido") {
    if (indicadorCumplido(ind)) return "verde";
    return "rojo"; // venció sin cumplir → rojo (regla 23.07)
  }
  return estadoVisualIndicador(ind); // vigente / sin_plazo → regla actual
}

// true si el indicador ya llegó a su objetivo (o fue marcado como finalizado).
// Se usa para no mostrar "Vencido" sobre algo que ya está cumplido.
export function indicadorCumplido(
  ind: IndicadorConPlazo & { valor_actual_texto?: string | null }
): boolean {
  if (ind.estado_semaforo === "verde") return true;
  const pct = avanceIndicador(ind);
  return pct != null && pct >= 100;
}

// Variante de avanceMeta que considera el plazo. Si la meta tiene indicadores,
// promedia sus avances plazo-aware. Si no, aplica la regla de plazo sobre el
// periodo de la propia meta ([fecha_inicio, fecha_limite]).
export function avanceMetaEnPlazo(
  indicadores: IndicadorConPlazo[],
  metaPropioPct: number | null,
  metaPlazo: { fecha_inicio: string | null; fecha_limite: string | null },
  hoy: string
): AvanceNivel {
  if (indicadores.length > 0) {
    return avanceAgregado(indicadores.map((i) => avanceIndicadorEnPlazo(i, hoy)));
  }
  const plazo = estadoPlazo(metaPlazo.fecha_inicio, metaPlazo.fecha_limite, hoy);
  if (plazo === "programado") {
    return { pct: null, estado: "sin_datos", conDatos: 0, total: 0 };
  }
  const conDatos = metaPropioPct != null ? 1 : 0;
  if (plazo === "vencido") {
    const cumplio = metaPropioPct != null && metaPropioPct >= 100;
    return { pct: metaPropioPct, estado: cumplio ? "verde" : "rojo", conDatos, total: 0 };
  }
  return { pct: metaPropioPct, estado: estadoDeAvance(metaPropioPct), conDatos, total: 0 };
}

// Avance global = promedio del grado de avance de las metas ponderado por su
// "valor particular" (meta.peso). Las metas sin peso pesan 1; las metas sin dato
// (pct null) no cuentan. Devuelve null si ninguna meta tiene dato. (Correcciones
// 23.07 pág. 18: el avance global se mide por las metas, no por cantidad de
// proyectos por estado.)
export function avanceGlobalPonderado(
  metas: { pct: number | null; peso: number | null }[]
): number | null {
  let sumaPond = 0;
  let sumaPesos = 0;
  for (const m of metas) {
    if (m.pct == null) continue;
    const peso = m.peso != null && m.peso > 0 ? m.peso : 1;
    sumaPond += m.pct * peso;
    sumaPesos += peso;
  }
  if (sumaPesos === 0) return null;
  return Math.round(sumaPond / sumaPesos);
}

// Devuelve el subárbol de unidades (raíz + descendientes) a partir de un id.
// Si rootId es null, devuelve todas. Útil para acotar filtros al área del usuario.
export function subtreeUnidades<T extends { id: string; parent_id: string | null }>(
  unidades: T[],
  rootId: string | null
): T[] {
  if (!rootId) return unidades;
  const hijos = (id: string): string[] => {
    const directos = unidades.filter((u) => u.parent_id === id).map((u) => u.id);
    return [id, ...directos.flatMap((d) => hijos(d))];
  };
  const ids = new Set(hijos(rootId));
  return unidades.filter((u) => ids.has(u.id));
}

/**
 * Cadena de unidades por ENCIMA de una: padre, abuelo, etc. No incluye la
 * propia. Espejo de `unidades_ancestras` (SQL).
 */
export function ancestrosUnidades<T extends { id: string; parent_id: string | null }>(
  unidades: T[],
  unidadId: string | null
): T[] {
  if (!unidadId) return [];
  const byId = new Map(unidades.map((u) => [u.id, u]));
  const out: T[] = [];
  const vistos = new Set<string>([unidadId]);
  let actual = byId.get(unidadId);
  // El `vistos` corta la vuelta si algún parent_id quedara ciclado.
  while (actual?.parent_id && !vistos.has(actual.parent_id)) {
    vistos.add(actual.parent_id);
    const padre = byId.get(actual.parent_id);
    if (!padre) break;
    out.push(padre);
    actual = padre;
  }
  return out;
}

/**
 * Unidades sobre las que el perfil puede cargar POA (proyectos, metas,
 * indicadores, avances). Espejo en TypeScript de `usuario_puede_cargar_unidad`
 * (SQL) — la RLS sigue siendo la que manda; esto es solo para no ofrecer en la
 * UI opciones que la base va a rechazar.
 *
 * Todos cargan sobre su unidad y las que cuelgan de ella. El director, desde el
 * 17.09, ya no alcanza a las de arriba: "los directores solo pueden trabajar y
 * cargar los datos de su dirección" (migración 051, que revierte la 042).
 *
 * Ojo: `intendenta` y `admin_tecnico` ven todo pero no cargan nada, igual que
 * en la función SQL. Para la agenda semanal la regla es otra: ver
 * `unidadesQueGestionaAgenda`.
 */
export function unidadesQuePuedeCargar<T extends { id: string; parent_id: string | null }>(
  perfil: PerfilConUnidades | null | undefined,
  unidades: T[]
): T[] {
  if (!perfil) return [];
  // Copia, no el array de entrada: quien la reciba puede ordenarla in-place.
  if (perfil.rol === "admin_funcional") return [...unidades];
  if (["director", "secretario", "subsecretario", "coordinador"].includes(perfil.rol ?? "")) {
    return subtreeDeVarias(unidades, unidadesDelPerfil(perfil));
  }
  return [];
}

type PerfilConUnidades = { rol?: string | null; unidad_id?: string | null; unidades_extra?: string[] | null };

/**
 * Las áreas a cargo del perfil: la principal y las adicionales — 27.11: "el
 * director del COMM tiene dos direcciones a cargo [...] no estoy pudiendo
 * asignarle dos direcciones". Espejo de la migración 066.
 */
export function unidadesDelPerfil(perfil: PerfilConUnidades | null | undefined): string[] {
  if (!perfil) return [];
  return [...new Set([perfil.unidad_id, ...(perfil.unidades_extra ?? [])].filter((id): id is string => !!id))];
}

/** `subtreeUnidades` de varias raíces, sin repetir. */
export function subtreeDeVarias<T extends { id: string; parent_id: string | null }>(unidades: T[], raices: string[]): T[] {
  const vistos = new Set<string>();
  return raices.flatMap((r) => subtreeUnidades(unidades, r)).filter((u) => !vistos.has(u.id) && !!vistos.add(u.id));
}

/**
 * Unidades cuya AGENDA SEMANAL puede editar el perfil. Espejo de
 * `usuario_puede_gestionar_agenda_unidad` (SQL).
 *
 * Es la regla que valía para todo hasta el 26.08. Cuando se amplió el permiso
 * de carga del POA a los ancestros del director, la agenda quedó afuera a
 * propósito: un director no edita la agenda de su secretario.
 */
export function unidadesQueGestionaAgenda<T extends { id: string; parent_id: string | null }>(
  perfil: PerfilConUnidades | null | undefined,
  unidades: T[]
): T[] {
  if (!perfil) return [];
  if (perfil.rol === "admin_funcional") return [...unidades];
  const mias = unidadesDelPerfil(perfil);
  if (perfil.rol === "director") return unidades.filter((u) => mias.includes(u.id));
  if (perfil.rol === "secretario" || perfil.rol === "subsecretario" || perfil.rol === "coordinador") {
    return subtreeDeVarias(unidades, mias);
  }
  return [];
}

export function esRolGlobal(rol: string | null | undefined): boolean {
  return rol === "intendenta" || rol === "admin_funcional" || rol === "admin_tecnico" || rol == null;
}

/**
 * true si el perfil VE todas las unidades: por su rol, o porque tiene la marca
 * `acceso_global` (03.08 — el Secretario General ve todas las POAs sin dejar de
 * ser secretario de su área).
 *
 * Ojo: esto es solo VISIBILIDAD. Los permisos de carga siguen saliendo del rol
 * + su unidad (`getScopeUnidades` / `usuario_puede_cargar_unidad`), que a
 * propósito no miran esta marca.
 */
export function perfilVeTodo(
  perfil: { rol?: string | null; acceso_global?: boolean | null } | null | undefined
): boolean {
  if (!perfil) return esRolGlobal(null);
  return esRolGlobal(perfil.rol) || perfil.acceso_global === true;
}

// -------------------------------------------------------
// Teléfono de contacto (24.08)
// -------------------------------------------------------

/** Formato canónico E.164: '+' y entre 8 y 15 dígitos, el primero 1-9. */
const RE_E164 = /^\+[1-9]\d{7,14}$/;

export type TelefonoNormalizado =
  | { ok: true; valor: string | null }
  | { ok: false; error: string };

/**
 * Lleva un teléfono escrito a mano a E.164, el único formato que se guarda
 * (ver migración 041). Vacío => null, que es cómo se borra un teléfono.
 *
 * Se aceptan estas formas de entrada:
 *   +5493814123456   ya canónico
 *   005493814123456  prefijo internacional con 00
 *   5493814123456    con código de país pero sin '+'
 *   3814123456       local: área + abonado, sin 0 y sin 15
 *   03814123456      con el 0 de larga distancia
 *   0381154123456    con el 0 y el 15 de celular
 *
 * A propósito NO adivina más que eso. Un número mal normalizado manda una
 * alerta a la persona equivocada, así que ante la duda rebota y pide el
 * formato internacional en vez de arriesgar.
 *
 * El 9 de los celulares argentinos: en E.164 va +54 9 <área> <abonado>. Cuando
 * la entrada es local se asume celular (es el caso de uso: mandar mensajes), y
 * el 15 —que es la forma local de marcar un celular— se descarta porque en el
 * formato internacional lo reemplaza ese 9.
 */
export function normalizarTelefono(entrada: string | null | undefined): TelefonoNormalizado {
  const crudo = (entrada ?? "").trim();
  if (crudo === "") return { ok: true, valor: null };

  const ERROR =
    "Teléfono inválido. Escribilo como +5493814123456 o como 3814123456 (área + número).";

  // Se descarta todo lo que sea separador: espacios, guiones, puntos, paréntesis.
  const limpio = crudo.replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(limpio)) return { ok: false, error: ERROR };

  // Ya viene con código de país explícito.
  if (limpio.startsWith("+")) {
    return RE_E164.test(limpio) ? { ok: true, valor: limpio } : { ok: false, error: ERROR };
  }
  if (limpio.startsWith("00")) {
    const e164 = "+" + limpio.slice(2);
    return RE_E164.test(e164) ? { ok: true, valor: e164 } : { ok: false, error: ERROR };
  }

  let d = limpio;

  // 0 de larga distancia: en E.164 no va.
  if (d.startsWith("0")) d = d.slice(1);

  // 15 de celular: sobra en E.164, donde el celular lo marca el 9. El área
  // argentina tiene 2, 3 o 4 dígitos, así que el 15 puede caer en esas
  // posiciones; después de sacarlo tienen que quedar los 10 de área + abonado.
  if (d.length === 12) {
    const posiciones = [2, 3, 4].filter((i) => d.slice(i, i + 2) === "15");
    // Con más de un candidato no hay forma de saber cuál es el 15 real.
    if (posiciones.length === 1) {
      const i = posiciones[0];
      d = d.slice(0, i) + d.slice(i + 2);
    } else if (posiciones.length > 1) {
      return {
        ok: false,
        error: "No se puede interpretar ese número. Escribilo como +5493814123456.",
      };
    }
  }

  // Código de país ya presente, sin '+'.
  if (d.startsWith("54")) {
    const e164 = "+" + d;
    return RE_E164.test(e164) ? { ok: true, valor: e164 } : { ok: false, error: ERROR };
  }

  // Número local de 10 dígitos (área + abonado): se asume celular argentino.
  if (d.length === 10) {
    const e164 = "+549" + d;
    return RE_E164.test(e164) ? { ok: true, valor: e164 } : { ok: false, error: ERROR };
  }

  return { ok: false, error: ERROR };
}

/**
 * Para mostrar. Se muestra el E.164 tal cual: el largo del código de área
 * argentino (2, 3 o 4 dígitos) no se puede deducir del número, así que
 * cualquier agrupado que lo separe sería una invención y un número mal
 * espaciado se lee como un número equivocado.
 */
export function formatTelefono(telefono: string | null | undefined): string {
  return telefono?.trim() || "—";
}

// -------------------------------------------------------
// CUIL (30.11)
// -------------------------------------------------------

export type CuilNormalizado =
  | { ok: true; valor: string | null }
  | { ok: false; error: string };

/** Pesos del dígito verificador, sobre los 10 primeros dígitos. */
const PESOS_CUIL = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/**
 * Lleva un CUIL escrito a mano a 11 dígitos sin separadores, que es como se
 * guarda (migración 067). Vacío => null, que es cómo se borra.
 *
 * Acepta guiones, puntos y espacios (20-12345678-9, 20.12345678.9). Rebota si
 * no son 11 dígitos, si el prefijo no es de persona (20, 23, 24, 25, 26, 27:
 * los 30/33/34 son de empresas) o si el dígito verificador no da. Esto último
 * frena casi todos los errores de tipeo, que es lo que importa: un CUIL mal
 * cargado hace que CiDi no encuentre la cuenta.
 *
 * La misma regla vive en SQL (`cuil_valido`, 067) como red de seguridad.
 */
export function normalizarCuil(entrada: string | null | undefined): CuilNormalizado {
  const crudo = (entrada ?? "").trim();
  if (crudo === "") return { ok: true, valor: null };

  const limpio = crudo.replace(/[\s.\-/]/g, "");
  if (!/^\d+$/.test(limpio)) {
    return { ok: false, error: "El CUIL lleva solo números (podés escribirlo con o sin guiones)." };
  }
  if (limpio.length !== 11) {
    return {
      ok: false,
      error: `El CUIL tiene 11 números y escribiste ${limpio.length}. Ojo: no es el DNI solo.`,
    };
  }
  if (!["20", "23", "24", "25", "26", "27"].includes(limpio.slice(0, 2))) {
    return { ok: false, error: "Un CUIL de persona empieza con 20, 23, 24, 27 (o 25, 26)." };
  }
  const suma = PESOS_CUIL.reduce((s, p, i) => s + p * Number(limpio[i]), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto;
  if (resto === 10 || verificador !== Number(limpio[10])) {
    return { ok: false, error: "Ese CUIL no es válido: revisá que no falte o sobre un número." };
  }
  return { ok: true, valor: limpio };
}

/** 20123456789 → 20-12345678-9. Sin CUIL, guion largo. */
export function formatCuil(cuil: string | null | undefined): string {
  if (!cuil) return "—";
  return /^\d{11}$/.test(cuil) ? `${cuil.slice(0, 2)}-${cuil.slice(2, 10)}-${cuil.slice(10)}` : cuil;
}

/** 18.12: ver getPeriodoActivo en queries.ts. */
/**
 * El período en curso a la fecha: el que contiene el día (en Tucumán). Si
 * ninguno lo contiene, el marcado como activo, y si no, el último.
 */
export function periodoVigente<T extends { fecha_inicio: string; fecha_fin: string; activo: boolean }>(
  periodos: T[],
  fecha: string = hoyLocal()
): T | undefined {
  return (
    periodos.find((p) => p.fecha_inicio <= fecha && fecha <= p.fecha_fin) ??
    periodos.find((p) => p.activo) ??
    periodos[periodos.length - 1]
  );
}
