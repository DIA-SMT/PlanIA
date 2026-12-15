import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * El circuito del POA 2027 — 25.09.
 *
 * "Las POA se arman por secretarías: cada secretaría toma los proyectos suyos y
 * de cada dirección que depende de ella". Y el camino es escalonado: "las
 * direcciones que dependan de una subsecretaría mandan sus POAs a las
 * subsecretarías; después las subsecretarías mandan su POA a la secretaría. Si
 * no existe ese peldaño medio, las direcciones mandan directo a la secretaría."
 *
 * A quién se le manda no está guardado en ningún lado: es el padre en el
 * organigrama. Por eso todo acá se resuelve caminando el árbol.
 */

export const ANIO_POA = 2027;

/**
 * Los párrafos de cada proyecto, con los nombres del POA real.
 *
 * 28.09: "fijate que el formato en el que aparecen los proyectos no son fichas,
 * están como redactados". Medido sobre los 366 proyectos de los ocho libros de
 * 2026, cada uno se lee así: título, descripción y objetivo, período de trabajo,
 * línea de base y meta. Las letras de PRISMA quedaron atrás — son la misma
 * información con otro nombre.
 *
 * Lo usan la pantalla y el Word (08.10): los dos tienen que decir lo mismo.
 */
export const PARRAFOS_POA = [
  { rotulo: "Descripción y objetivo", campo: "relevancia" as const },
  { rotulo: "Período de trabajo", campo: "periodo" as const },
  { rotulo: "Hito", campo: "hito" as const },
  { rotulo: "Línea de base", campo: "ancla" as const },
  { rotulo: "Meta", campo: "meta_anual" as const },
  { rotulo: "Indicador", campo: "indicador" as const },
];

/**
 * Lo que el POA de un área lleva además de los proyectos — 08.10, migración 057.
 *
 * "Algunas POAs tienen introducciones porque son necesarias antes de los
 * proyectos [...] Lo mismo pregunto sobre los bancos de ideas que van al final
 * de cada dirección." Una introducción va antes de los proyectos del área y una
 * idea va después, en el banco de ideas. Las dos son un título y un texto.
 */
export type TipoTextoPoa = "introduccion" | "idea";

export interface TextoPoa {
  id: string;
  unidad_id: string;
  tipo: TipoTextoPoa;
  titulo: string | null;
  texto: string | null;
  orden: number;
  updated_at: string;
}

export interface FichaConArea {
  id: string;
  codigo: string | null;
  programa: string;
  relevancia: string | null;
  indicador: string | null;
  meta_anual: string | null;
  ancla: string | null;
  /** Periodo de trabajo y hito: el POA real los usa y PRISMA no los tenia (28.09). */
  periodo: string | null;
  hito: string | null;
  /** propuesta = la trajo el sistema del 2026 y espera que el area la acepte. */
  estado: string;
  proyecto_origen_id: string | null;
  unidad_id: string;
  unidad_nombre: string;
  updated_at: string;
  observaciones: number;
}

export interface AreaDelPoa {
  id: string;
  nombre: string;
  nivel: number;
  parent_id: string | null;
  /** Si ya mandó su POA hacia arriba. */
  enviado: boolean;
  enviado_at: string | null;
  fichas: FichaConArea[];
  /** Lo que va antes de los proyectos y lo que va en el banco de ideas (08.10). */
  introducciones: TextoPoa[];
  ideas: TextoPoa[];
  /** true si tocó alguna ficha —o un texto— después de haber enviado. */
  tocadoDespues: boolean;
}

/**
 * Los textos de unas áreas, ordenados.
 *
 * Si la tabla todavía no existe —el código se despliega solo y la migración
 * 057 se aplica a mano— devuelve vacío en vez de romper el POA entero: sin
 * textos el documento sigue siendo el de antes.
 */
export async function getTextosPoa(unidadIds: string[]): Promise<TextoPoa[]> {
  if (unidadIds.length === 0) return [];
  const sb = await getSupabaseServer();
  const { data, error } = await sb
    .from("poa_texto")
    .select("id, unidad_id, tipo, titulo, texto, orden, updated_at")
    .in("unidad_id", unidadIds)
    .eq("anio", ANIO_POA)
    .is("deleted_at", null)
    .order("orden")
    .order("created_at");
  if (error) return [];
  return (data ?? []) as TextoPoa[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * El orden de las fichas en el documento, que es el que da el "Proyecto N".
 *
 * 15.12: "cuando los directores pasan la POA al 2027 se pasa con el número de
 * proyecto 2026; si anularon alguno, la numeración quedará discontinuada". El
 * número no viene del 2026: es la posición en el documento, así que siempre es
 * 1, 2, 3... sin saltos. Lo que sí estaba mal es el orden: "Traer del 2026"
 * crea todas las fichas en el mismo instante (52 grupos empatados al 15.12, 17
 * en Ambiente) y entre ellas Postgres devolvía cualquier orden, que además podía
 * cambiar de una vez a otra. Ahora, a igual momento de creación, va el número
 * del código del 2026 (PRY349 antes que PRY351), que es el orden del libro. Lo
 * que se crea después queda al final, en el orden en que se creó.
 */
function ordenDelDocumento(
  a: { created_at?: string; codigo?: string | null; programa?: string },
  b: { created_at?: string; codigo?: string | null; programa?: string }
): number {
  const fecha = (a.created_at ?? "").localeCompare(b.created_at ?? "");
  if (fecha !== 0) return fecha;
  // Sin código (un proyecto nuevo) va después de los que tienen.
  const num = (c?: string | null) => {
    const m = c?.match(/\d+/);
    return m ? Number(m[0]) : null;
  };
  const na = num(a.codigo);
  const nb = num(b.codigo);
  if (na !== nb) {
    if (na === null) return 1;
    if (nb === null) return -1;
    return na - nb;
  }
  return (a.programa ?? "").localeCompare(b.programa ?? "", "es");
}

/** Todas las unidades de las que cuelga —directa o indirectamente— la de arriba. */
function descendientes(unidades: any[], raizId: string): any[] {
  const salida: any[] = [];
  const bajar = (id: string) => {
    for (const u of unidades.filter((x) => x.parent_id === id)) {
      salida.push(u);
      bajar(u.id);
    }
  };
  bajar(raizId);
  return salida;
}

/**
 * El POA de un área: lo suyo y lo que le mandaron desde abajo.
 *
 * Trae TODO el subárbol y no solo los hijos directos. Una secretaría con
 * subsecretarías ve las direcciones también: el escalón es para el circuito de
 * envío, no para esconder el contenido — al final el documento de la secretaría
 * los lleva a todos adentro.
 */
export async function getPoaDelArea(unidadId: string): Promise<{
  propia: AreaDelPoa | null;
  recibidas: AreaDelPoa[];
  /** A quién le manda esta área su POA. null si es una secretaría. */
  destino: { id: string; nombre: string } | null;
  /** 03.11: todas las áreas que cuelgan de esta, para entrar a cargar su POA. */
  areasDeAbajo: { id: string; nombre: string }[];
}> {
  const sb = await getSupabaseServer();

  const { data: unidadesData } = await sb
    .from("unidad_organizacional")
    .select("id, nombre, nombre_corto, nivel, parent_id")
    .eq("activa", true);
  const unidades = (unidadesData ?? []) as any[];
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const propia = porId.get(unidadId);
  if (!propia) return { propia: null, recibidas: [], destino: null, areasDeAbajo: [] };

  const abajo = descendientes(unidades, unidadId);
  const ids = [unidadId, ...abajo.map((u) => u.id)];

  const [fichasRes, estadosRes, obsRes, textos] = await Promise.all([
    sb
      .from("ficha_prisma")
      .select(
        "id, codigo, programa, relevancia, indicador, meta_anual, ancla, periodo, hito, " +
          "estado, proyecto_origen_id, unidad_id, updated_at, created_at"
      )
      .in("unidad_id", ids)
      .eq("anio", ANIO_POA)
      .is("deleted_at", null)
      .order("created_at"),
    sb.from("poa_area").select("unidad_id, estado, enviado_at").eq("anio", ANIO_POA).in("unidad_id", ids),
    sb.from("ficha_observacion").select("ficha_id").is("resuelta_at", null),
    getTextosPoa(ids),
  ]);

  const fichas = (fichasRes.data ?? []) as any[];
  const estados = new Map(
    ((estadosRes.data ?? []) as any[]).map((e) => [e.unidad_id, e])
  );
  const obsPorFicha = new Map<string, number>();
  for (const o of (obsRes.data ?? []) as any[]) {
    obsPorFicha.set(o.ficha_id, (obsPorFicha.get(o.ficha_id) ?? 0) + 1);
  }

  const nombreDe = (u: any) => u.nombre_corto ?? u.nombre;

  const armar = (u: any): AreaDelPoa => {
    const estado = estados.get(u.id);
    const suyas = fichas
      // El documento lleva solo lo ACEPTADO: una propuesta que el area todavia
      // no miro no es parte de su POA (28.09).
      .filter((f) => f.unidad_id === u.id && f.estado === "aceptada")
      .sort(ordenDelDocumento)
      .map((f) => ({
        ...f,
        unidad_nombre: nombreDe(u),
        observaciones: obsPorFicha.get(f.id) ?? 0,
      })) as FichaConArea[];
    const enviadoAt = estado?.enviado_at ?? null;
    const susTextos = textos.filter((t) => t.unidad_id === u.id);
    return {
      id: u.id,
      nombre: nombreDe(u),
      nivel: u.nivel,
      parent_id: u.parent_id,
      enviado: estado?.estado === "enviado",
      enviado_at: enviadoAt,
      fichas: suyas,
      introducciones: susTextos.filter((t) => t.tipo === "introduccion"),
      ideas: susTextos.filter((t) => t.tipo === "idea"),
      // La ficha sigue editable después de enviada, así que esto es lo único
      // que le avisa a quien recibe que algo cambió abajo de sus pies.
      tocadoDespues:
        !!enviadoAt &&
        [...suyas, ...susTextos].some((f) => f.updated_at > enviadoAt),
    };
  };

  const padre = propia.parent_id ? porId.get(propia.parent_id) : null;

  return {
    propia: armar(propia),
    // Solo las que tienen algo que mostrar: un área sin fichas ni envío no le
    // dice nada a nadie y llenaría la pantalla de filas vacías.
    recibidas: abajo
      .map(armar)
      .filter((a) => a.fichas.length > 0 || a.introducciones.length > 0 || a.ideas.length > 0 || a.enviado)
      .sort((a, b) => a.nivel - b.nivel || a.nombre.localeCompare(b.nombre, "es")),
    destino: padre ? { id: padre.id, nombre: nombreDe(padre) } : null,
    areasDeAbajo: [...abajo]
      .sort((a, b) => a.nivel - b.nivel || nombreDe(a).localeCompare(nombreDe(b), "es"))
      .map((u) => ({ id: u.id, nombre: nombreDe(u) })),
  };
}

export interface Observacion {
  id: string;
  ficha_id: string;
  texto: string;
  autor_email: string | null;
  created_at: string;
  resuelta_at: string | null;
}

export async function getObservaciones(fichaIds: string[]): Promise<Observacion[]> {
  if (fichaIds.length === 0) return [];
  const sb = await getSupabaseServer();
  const { data } = await sb
    .from("ficha_observacion")
    .select("id, ficha_id, texto, autor_email, created_at, resuelta_at")
    .in("ficha_id", fichaIds)
    .order("created_at", { ascending: false });
  return (data ?? []) as Observacion[];
}

/**
 * Las fichas del area propia, aceptadas y propuestas — 28.09.
 *
 * Es lo que necesita la pantalla de "Editar mi POA": el documento muestra solo
 * lo aceptado, pero para editar hace falta ver tambien lo que el sistema trajo
 * del 2026 y todavia nadie miro.
 */
export async function getMisFichas(unidadId: string): Promise<FichaConArea[]> {
  const sb = await getSupabaseServer();
  const [fichasRes, obsRes, unidadRes] = await Promise.all([
    sb
      .from("ficha_prisma")
      .select(
        "id, codigo, programa, relevancia, indicador, meta_anual, ancla, periodo, hito, " +
          "estado, proyecto_origen_id, unidad_id, updated_at"
      )
      .eq("unidad_id", unidadId)
      .eq("anio", ANIO_POA)
      .is("deleted_at", null)
      .order("estado")
      .order("programa"),
    sb.from("ficha_observacion").select("ficha_id").is("resuelta_at", null),
    sb.from("unidad_organizacional").select("nombre, nombre_corto").eq("id", unidadId).single(),
  ]);

  const obs = new Map<string, number>();
  for (const o of (obsRes.data ?? []) as any[]) obs.set(o.ficha_id, (obs.get(o.ficha_id) ?? 0) + 1);
  const u = unidadRes.data as any;
  const nombre = u?.nombre_corto ?? u?.nombre ?? "";

  return ((fichasRes.data ?? []) as any[]).map((f) => ({
    ...f,
    unidad_nombre: nombre,
    observaciones: obs.get(f.id) ?? 0,
  }));
}

export interface ResumenAreaPoa {
  unidad_id: string;
  nombre: string;
  /** La secretaría de la que cuelga, para agruparlas como en Proyectos (06.10). */
  secretaria: string | null;
  /** Proyectos activos del 2026 que tiene el área. */
  proyectos2026: number;
  aceptadas: number;
  propuestas: number;
  /** Proyectos del 2026 que todavía no se trajeron como propuesta. */
  sinTraer: number;
}

/**
 * Cómo está el POA 2027 de cada área, para Planificación Estratégica — 05.10.
 *
 * "Desde allí deberíamos poder ver todas las áreas." Es lo que ve Planificación
 * al entrar al POA 2027, que hasta hoy le mostraba "tu perfil no tiene un área
 * asignada" y le pedía que le escribiera a Planificación Estratégica.
 *
 * Solo cuenta; no trae el texto de las fichas. Desde el 03.11 aparecen también
 * las áreas sin proyectos del 2026 ni fichas (ver abajo).
 */
export async function getResumenPoaParaPlanificacion(): Promise<{
  areas: ResumenAreaPoa[];
  sinTraer: number;
  areasSinTraer: number;
}> {
  const sb = await getSupabaseServer();

  const proyectos = await proyectosActivos(sb);

  const [{ data: fichas, error: eF }, { data: unidades, error: eU }] = await Promise.all([
    sb
      .from("ficha_prisma")
      .select("unidad_id, estado, proyecto_origen_id")
      .eq("anio", ANIO_POA)
      .is("deleted_at", null),
    sb.from("unidad_organizacional").select("id, nombre, nombre_corto, nivel, parent_id, activa"),
  ]);
  if (eF) throw eF;
  if (eU) throw eU;

  type U = { id: string; nombre: string; nombre_corto: string | null; nivel: number; parent_id: string | null; activa: boolean };
  const lasUnidades = (unidades ?? []) as U[];
  const nombre = new Map(lasUnidades.map((u) => [u.id, u.nombre_corto ?? u.nombre]));
  const porId = new Map(lasUnidades.map((u) => [u.id, u]));
  // Se sube por el organigrama hasta el nivel 0. Una secretaría es su propia
  // secretaría.
  const secretariaDe = (id: string): string | null => {
    let u = porId.get(id);
    for (let i = 0; u && u.nivel > 0 && i < 10; i++) u = u.parent_id ? porId.get(u.parent_id) : undefined;
    return u && u.nivel === 0 ? u.nombre_corto ?? u.nombre : null;
  };
  const traidos = new Set(
    ((fichas ?? []) as { proyecto_origen_id: string | null }[])
      .map((f) => f.proyecto_origen_id)
      .filter(Boolean)
  );

  const porArea = new Map<string, ResumenAreaPoa>();
  const de = (id: string) => {
    let a = porArea.get(id);
    if (!a) {
      a = { unidad_id: id, nombre: nombre.get(id) ?? "(área desconocida)", secretaria: secretariaDe(id), proyectos2026: 0, aceptadas: 0, propuestas: 0, sinTraer: 0 };
      porArea.set(id, a);
    }
    return a;
  };
  for (const p of proyectos) {
    if (!p.unidad_id) continue;
    const a = de(p.unidad_id);
    a.proyectos2026++;
    if (!traidos.has(p.id)) a.sinTraer++;
  }
  for (const f of (fichas ?? []) as { unidad_id: string; estado: string }[]) {
    const a = de(f.unidad_id);
    if (f.estado === "aceptada") a.aceptadas++;
    else a.propuestas++;
  }
  // 03.11: "esta secretaría no aparece ni en las herramientas de POA 2027,
  // debe incorporarse". Obras Públicas no tiene proyectos del 2026 ni fichas,
  // así que no salía. Ahora entran todas las secretarías, subsecretarías y
  // direcciones activas, aunque estén vacías: un área nueva arma su POA 2027
  // cargando proyectos de cero.
  for (const u of lasUnidades) if (u.activa && u.nivel <= 2) de(u.id);

  // Primero las que tienen algo pendiente, de más a menos; después el resto.
  const areas = [...porArea.values()].sort(
    (a, b) => b.sinTraer - a.sinTraer || a.nombre.localeCompare(b.nombre, "es")
  );
  return {
    areas,
    sinTraer: areas.reduce((s, a) => s + a.sinTraer, 0),
    areasSinTraer: areas.filter((a) => a.sinTraer > 0).length,
  };
}

/** Los proyectos activos —los del 2026—, paginados: PostgREST corta en 1000 filas. */
async function proyectosActivos(
  sb: Awaited<ReturnType<typeof getSupabaseServer>>
): Promise<{ id: string; unidad_id: string | null }[]> {
  const proyectos: { id: string; unidad_id: string | null }[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await sb
      .from("proyecto")
      .select("id, unidad_id")
      .eq("estado", "activo")
      .is("deleted_at", null)
      .range(desde, desde + 999);
    if (error) throw error;
    proyectos.push(...((data ?? []) as typeof proyectos));
    if (!data || data.length < 1000) break;
  }
  return proyectos;
}

/** Un proyecto creado para el 2027, que no viene del 2026 (15.12). */
export interface ProyectoNuevoVistaPrevia {
  id: string;
  programa: string;
  estado: string;
  relevancia: string | null;
  meta_anual: string | null;
  indicador: string | null;
  periodo: string | null;
  hito: string | null;
}

/** Una ficha de proyecto prioritario, lo justo para listarla (15.12). */
export interface PrioritarioVistaPrevia {
  id: string;
  nombre: string;
  meta_anual: number | null;
  unidad_medida: string | null;
}

export interface AreaVistaPrevia {
  id: string;
  nombre: string;
  nivel: number;
  parent_id: string | null;
  /** Fichas aceptadas: lo que ya está en el documento de su POA. */
  aceptadas: number;
  /** Fichas traídas del 2026 que el área todavía no aceptó. */
  propuestas: number;
  /** Proyectos del 2026 que todavía no se trajeron. */
  sinTraer: number;
  /** Proyectos prioritarios 2027 cargados (migración 059). */
  prioritarios: number;
  /** Si ya mandó su POA al área de arriba. */
  enviado: boolean;
  enviado_at: string | null;
  /** Los proyectos nuevos del 2027 y los prioritarios, para listarlos (15.12). */
  nuevos: ProyectoNuevoVistaPrevia[];
  listaPrioritarios: PrioritarioVistaPrevia[];
}

/** Todas las filas de una consulta, de a 1000: PostgREST corta ahí sin avisar. */
async function todasLasFilas<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await pagina(desde, desde + 999);
    if (error) throw error;
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return filas;
}

/**
 * Cómo viene la POA 2027 de cada área, para la vista previa del Panel — 09.12:
 * "pongamos la previsualización de la POA 2027, por más que recién la estén
 * armando, cuando selecciones POA 2027 te muestre cómo va, con los gráficos".
 *
 * 15.12: "necesito ver en el panel 2027 los proyectos nuevos y prioritarios ya
 * elaborados por secretarías, hay varias que ya enviaron". Además de contar,
 * trae la lista de cada área: los proyectos creados para el 2027 (sin proyecto
 * del 2026 de origen) con su texto, y las fichas de proyectos prioritarios.
 *
 * Una fila por área activa hasta el nivel de dirección, más las de abajo que
 * tengan algo cargado. El Panel arma los gráficos y recorta por ámbito. Lee con
 * los permisos de quien mira, como el resto del Panel.
 */
export async function getVistaPreviaPoa(): Promise<AreaVistaPrevia[]> {
  const sb = await getSupabaseServer();
  const [proyectos, fichas, nuevosRes, enviosRes, prioritariosRes, unidadesRes] = await Promise.all([
    proyectosActivos(sb),
    // Son 668 al 15.12: sin paginar, pasadas las 1000 se contarían de menos.
    todasLasFilas<{ unidad_id: string; estado: string; proyecto_origen_id: string | null }>((desde, hasta) =>
      sb
        .from("ficha_prisma")
        .select("unidad_id, estado, proyecto_origen_id")
        .eq("anio", ANIO_POA)
        .is("deleted_at", null)
        .order("id")
        .range(desde, hasta)
    ),
    sb
      .from("ficha_prisma")
      .select("id, unidad_id, programa, estado, relevancia, meta_anual, indicador, periodo, hito, created_at")
      .eq("anio", ANIO_POA)
      .is("deleted_at", null)
      .is("proyecto_origen_id", null)
      .order("created_at"),
    sb.from("poa_area").select("unidad_id, estado, enviado_at").eq("anio", ANIO_POA),
    sb
      .from("proyecto_prioritario")
      .select("id, unidad_id, nombre, meta_anual, unidad_medida")
      .eq("anio", ANIO_POA)
      .is("deleted_at", null)
      .order("created_at"),
    sb.from("unidad_organizacional").select("id, nombre, nombre_corto, nivel, parent_id").eq("activa", true),
  ]);
  if (unidadesRes.error) throw unidadesRes.error;

  const areas = new Map<string, AreaVistaPrevia>();
  for (const u of (unidadesRes.data ?? []) as any[]) {
    areas.set(u.id, {
      id: u.id,
      nombre: u.nombre_corto ?? u.nombre,
      nivel: u.nivel,
      parent_id: u.parent_id,
      aceptadas: 0,
      propuestas: 0,
      sinTraer: 0,
      prioritarios: 0,
      enviado: false,
      enviado_at: null,
      nuevos: [],
      listaPrioritarios: [],
    });
  }

  const traidos = new Set(fichas.map((f) => f.proyecto_origen_id).filter(Boolean));
  for (const f of fichas) {
    const a = areas.get(f.unidad_id);
    if (!a) continue;
    if (f.estado === "aceptada") a.aceptadas++;
    else a.propuestas++;
  }
  for (const p of proyectos) {
    const a = p.unidad_id ? areas.get(p.unidad_id) : undefined;
    if (a && !traidos.has(p.id)) a.sinTraer++;
  }
  // Sin la migración 053 o la 059 estas tablas no existen: quedan en cero, sin
  // romper el Panel.
  for (const f of (nuevosRes.data ?? []) as any[]) {
    const a = areas.get(f.unidad_id);
    if (!a) continue;
    a.nuevos.push({
      id: f.id,
      programa: f.programa,
      estado: f.estado,
      relevancia: f.relevancia,
      meta_anual: f.meta_anual,
      indicador: f.indicador,
      periodo: f.periodo,
      hito: f.hito,
    });
  }
  for (const e of (enviosRes.data ?? []) as { unidad_id: string; estado: string; enviado_at: string | null }[]) {
    const a = areas.get(e.unidad_id);
    if (!a) continue;
    a.enviado = e.estado === "enviado";
    a.enviado_at = a.enviado ? e.enviado_at : null;
  }
  for (const p of (prioritariosRes.data ?? []) as any[]) {
    const a = areas.get(p.unidad_id);
    if (!a) continue;
    a.prioritarios++;
    a.listaPrioritarios.push({
      id: p.id,
      nombre: p.nombre,
      meta_anual: p.meta_anual === null || p.meta_anual === undefined ? null : Number(p.meta_anual),
      unidad_medida: p.unidad_medida ?? null,
    });
  }

  // Los departamentos entran solo si tienen algo: si no, sumarían "sin empezar"
  // áreas que no arman POA propia.
  return [...areas.values()].filter(
    (a) => a.nivel <= 2 || a.aceptadas + a.propuestas + a.sinTraer + a.prioritarios > 0 || a.enviado
  );
}
