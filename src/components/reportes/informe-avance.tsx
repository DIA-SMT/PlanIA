import type {
  ConteoEstados,
  FilaProyecto,
  FilaReporte,
  ReporteUnidad,
} from "@/lib/reporte-trimestral";
import type { aportesPorAmbito } from "@/lib/plan-rector-comun";

/** El Plan Rector de los proyectos del área: el último bloque del informe (13.10). */
export type PlanRectorDelInforme = ReturnType<typeof aportesPorAmbito> & {
  /** Proyectos del área imputados al Plan Rector. */
  imputados: number;
};

/**
 * INFORME DE AVANCE — formato del 04.12.
 *
 * "Necesitamos cambiar el formato de lectura y descarga de los reportes que se
 * emiten desde PlanIA". Mandaron de modelo un PDF de la Subsecretaría de
 * Gestión Estratégica y Documentación (datos de ejemplo) y se copia su forma:
 *
 *   - Una PORTADA por área: velocímetro con el avance promedio, la barra de
 *     estados, la "Lectura de gestión" y las "Prioridades para el próximo
 *     seguimiento".
 *   - Después, TARJETAS de a diez por hoja: primero "Proyectos pendientes"
 *     (sin iniciar, en ejecución de menor a mayor avance, sin datos) y después
 *     "Proyectos finalizados".
 *   - Cada hoja con el encabezado de la ciudad, la secretaría y el año del POA,
 *     y el pie "San Miguel de Tucumán / Seguimiento de gestión  N / M".
 *
 * Lo que el modelo no tenía y se pidió en el mismo mensaje: "que el documento
 * emitido por el sistema muestre a todas las subsecretarías y direcciones que
 * contenga una secretaría, siempre de forma jerárquica". Por eso:
 *
 *   - El informe de SECRETARÍA abre con la portada de toda la secretaría y el
 *     "Avance por área" (subsecretarías, sus direcciones y departamentos, las
 *     direcciones directas y los proyectos propios). Después repite el bloque
 *     del modelo —portada, pendientes, finalizados— para cada subsecretaría y
 *     cada dirección directa, en el orden de la estructura.
 *   - El de SUBSECRETARÍA es el modelo tal cual, más el avance de cada una de
 *     sus direcciones.
 *   - El de DIRECCIÓN es el modelo tal cual.
 *
 * Las hojas se arman acá, con alto fijo de A4, y no las corta el navegador al
 * imprimir: es la única forma de repetir el encabezado y numerar "N / M".
 *
 * Los colores son los del modelo y no los del semáforo de la pantalla: sin
 * iniciar va en amarillo, en ejecución en celeste y finalizado en azul.
 */

// ---------------------------------------------------------------------------
// Fechas y textos
// ---------------------------------------------------------------------------

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function partesFecha(f: string) {
  const [y, m, d] = f.slice(0, 10).split("-").map(Number);
  return { y, m, d };
}
/** "3 de diciembre de 2026" */
function fechaLarga(f: string) {
  const { y, m, d } = partesFecha(f);
  return `${d} de ${MESES[m - 1]} de ${y}`;
}
/** "3/12/2026" */
function fechaCorta(f: string) {
  const { y, m, d } = partesFecha(f);
  return `${d}/${m}/${y}`;
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/**
 * "A; B" con los dos primeros nombres, para las prioridades. Sin repetir: hay
 * proyectos con el mismo nombre en dos direcciones.
 */
const primeros = (ps: FilaProyecto[], n = 2) =>
  [...new Set(ps.map((p) => p.nombre))].slice(0, n).join("; ");

// ---------------------------------------------------------------------------
// Secciones y hojas
// ---------------------------------------------------------------------------

/** Un renglón del "Avance por área": una unidad del árbol, con su sangría. */
interface FilaArea {
  clave: string;
  nombre: string;
  nivel: number;
  conteo: ConteoEstados;
}

/** Un área del informe: lo que lleva una portada y sus tarjetas. */
interface Seccion {
  clave: string;
  nombre: string;
  /** La línea debajo del título: de quién depende el área. */
  contexto: string | null;
  conteo: ConteoEstados;
  proyectos: FilaProyecto[];
  /** El árbol de lo que cuelga del área. Vacío = no hay nada que desglosar. */
  areas: FilaArea[];
  /** false = la portada sola, las tarjetas van en las secciones de abajo. */
  conTarjetas: boolean;
}

type Hoja =
  | { tipo: "portada"; seccion: Seccion; areasEnPortada: boolean }
  | { tipo: "areas"; seccion: Seccion; filas: FilaArea[]; desde: number; total: number }
  | {
      tipo: "tarjetas";
      seccion: Seccion;
      grupo: "pendientes" | "finalizados";
      items: FilaProyecto[];
      desde: number;
      total: number;
    }
  | { tipo: "plan-rector" };

const POR_HOJA = 10;
const AREAS_POR_HOJA = 22;

function aplanar(filas: FilaReporte[], nivel = 0): FilaArea[] {
  return filas.flatMap((f) => [
    { clave: `${nivel}-${f.unidad_id ?? f.nombre}`, nombre: f.nombre, nivel, conteo: f },
    ...aplanar(f.hijos, nivel + 1),
  ]);
}

function trozos<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Orden del modelo: sin iniciar por nombre, en ejecución de menor a mayor, sin datos al final. */
const RANGO: Record<FilaProyecto["estado"], number> = { rojo: 0, amarillo: 1, sin_datos: 2, verde: 3 };
function ordenPendientes(a: FilaProyecto, b: FilaProyecto) {
  return (
    RANGO[a.estado] - RANGO[b.estado] ||
    (a.estado === "amarillo" ? (a.pct ?? 0) - (b.pct ?? 0) : 0) ||
    a.nombre.localeCompare(b.nombre, "es")
  );
}
const porNombre = (a: FilaProyecto, b: FilaProyecto) => a.nombre.localeCompare(b.nombre, "es");

interface Prioridad {
  titulo: string;
  texto: string;
}

/** Las "Prioridades para el próximo seguimiento", armadas con los datos del área. */
function prioridades(proyectos: FilaProyecto[]): Prioridad[] {
  const out: Prioridad[] = [];
  const sinIniciar = proyectos.filter((p) => p.estado === "rojo").sort(porNombre);
  const enEjecucion = proyectos
    .filter((p) => p.estado === "amarillo")
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0) || porNombre(a, b));
  const sinDatos = proyectos.filter((p) => p.estado === "sin_datos").sort(porNombre);

  if (sinIniciar.length > 0) {
    const n = sinIniciar.length;
    out.push({
      titulo: "Definir inicio o reprogramación",
      texto:
        n === 1
          ? `1 proyecto figura al 0%: ${sinIniciar[0].nombre}. Confirmar vigencia y definir el primer hito o registrar la reprogramación.`
          : `${n} proyectos figuran al 0%. Entre ellos: ${primeros(sinIniciar)}. Confirmar vigencia y definir el primer hito o registrar la reprogramación.`,
    });
  }

  if (enEjecucion.length > 0) {
    const menor = enEjecucion[0];
    const mayor = enEjecucion[enEjecucion.length - 1];
    out.push({
      titulo: "Precisar los hitos de los proyectos en ejecución",
      texto:
        enEjecucion.length === 1
          ? `${menor.nombre} registra ${menor.pct ?? 0}% de avance. Confirmar el próximo hito y la fecha prevista de cierre.`
          : `${menor.nombre} registra ${menor.pct ?? 0}% de avance. El más cercano al cierre es ${mayor.nombre} (${mayor.pct ?? 0}%). Confirmar el próximo hito y la fecha prevista de cierre.`,
    });
  }

  if (sinDatos.length > 0) {
    const n = sinDatos.length;
    out.push({
      titulo: "Registrar el avance",
      texto:
        n === 1
          ? `1 proyecto no tiene avance registrado: ${sinDatos[0].nombre}. Cargar el avance en PlanIA para que entre en el promedio.`
          : `${n} proyectos no tienen avance registrado. Entre ellos: ${primeros(sinDatos)}. Cargar el avance en PlanIA para que entren en el promedio.`,
    });
  }

  if (out.length === 0 && proyectos.length > 0) {
    out.push({
      titulo: "Sostener los resultados",
      texto: "Todos los proyectos del área figuran finalizados. No quedan pendientes para el próximo seguimiento.",
    });
  }
  return out;
}

/**
 * Cuántos renglones del "Avance por área" entran en la portada, debajo de las
 * prioridades. Es una cuenta de alto en px de la hoja (A4 = 1123 px), medida
 * sobre el informe impreso y con margen: las prioridades ocupan hasta 84 px
 * cada una, un renglón de área 36, y un título de dos líneas suma 38. Lo que no
 * entra va a hojas propias.
 */
function areasQueEntranEnPortada(nPrioridades: number, tituloLargo: boolean) {
  const ocupado = 600 + (tituloLargo ? 38 : 0) + 84 * nPrioridades;
  const libre = 1040 - ocupado - 40 /* título "Avance por área" */ - 40; /* fuente */
  return Math.max(0, Math.floor(libre / 36));
}

function hojasDeSeccion(s: Seccion): Hoja[] {
  const hojas: Hoja[] = [];
  const nPri = Math.max(1, prioridades(s.proyectos).length);
  const tituloLargo = s.nombre.length > 40;
  const areasEnPortada =
    s.areas.length > 0 && s.areas.length <= areasQueEntranEnPortada(nPri, tituloLargo);
  hojas.push({ tipo: "portada", seccion: s, areasEnPortada });

  if (s.areas.length > 0 && !areasEnPortada) {
    trozos(s.areas, AREAS_POR_HOJA).forEach((filas, i) =>
      hojas.push({ tipo: "areas", seccion: s, filas, desde: i * AREAS_POR_HOJA, total: s.areas.length })
    );
  }

  if (!s.conTarjetas) return hojas;

  const pendientes = s.proyectos.filter((p) => p.estado !== "verde").sort(ordenPendientes);
  const finalizados = s.proyectos.filter((p) => p.estado === "verde").sort(porNombre);
  for (const [grupo, lista] of [
    ["pendientes", pendientes],
    ["finalizados", finalizados],
  ] as const) {
    trozos(lista, POR_HOJA).forEach((items, i) =>
      hojas.push({ tipo: "tarjetas", seccion: s, grupo, items, desde: i * POR_HOJA, total: lista.length })
    );
  }
  return hojas;
}

/** Las secciones del informe, en el orden de la estructura. */
function secciones(reporte: ReporteUnidad): Seccion[] {
  const u = reporte.unidad!;
  const contextoPrincipal =
    u.nivel === 0
      ? "Municipalidad de San Miguel de Tucumán"
      : u.nivel === 1
        ? reporte.ruta.secretaria
        : [reporte.ruta.subsecretaria, reporte.ruta.secretaria].filter(Boolean).join(" · ") || null;

  // Una secretaría con más de un área se abre en una sección por área. Con una
  // sola, la sección del área repetiría la portada entera: las tarjetas van en
  // la principal.
  const abrePorArea = u.nivel === 0 && reporte.filas.length > 1;

  const principal: Seccion = {
    clave: u.id,
    nombre: u.nombre,
    contexto: contextoPrincipal,
    conteo: reporte.totalUnidad,
    proyectos: reporte.proyectos,
    areas: aplanar(reporte.filas),
    conTarjetas: !abrePorArea,
  };
  // Un desglose de un renglón solo repite el total.
  if (principal.areas.length === 1) principal.areas = [];

  if (!abrePorArea) return [principal];

  return [
    principal,
    ...reporte.filas.map((f) => {
      const areas = aplanar(f.hijos);
      return {
        clave: f.unidad_id ?? f.nombre,
        nombre: f.nombre,
        contexto: u.nombre,
        conteo: f,
        proyectos: reporte.proyectos.filter((p) => p.seccion === f.unidad_id),
        areas: areas.length === 1 ? [] : areas,
        conTarjetas: true,
      };
    }),
  ];
}

// ---------------------------------------------------------------------------
// El informe
// ---------------------------------------------------------------------------

export function InformeAvance({
  reporte,
  anio,
  emitidoEl,
  planRector = null,
}: {
  reporte: ReporteUnidad;
  anio: number;
  emitidoEl: string;
  /** null = no se pudo leer el Plan Rector: esa hoja no sale. */
  planRector?: PlanRectorDelInforme | null;
}) {
  if (!reporte.unidad) return null;
  const u = reporte.unidad;

  const fecha = reporte.corte ? reporte.corte.fecha_corte : emitidoEl;
  const esCorte = reporte.corte != null;
  const ctx: Contexto = {
    secretaria: (u.nivel === 0 ? u.nombre : reporte.ruta.secretaria) ?? u.nombre,
    anio,
    fecha,
    esCorte,
  };

  const hojas: Hoja[] = secciones(reporte).flatMap(hojasDeSeccion);
  if (planRector && reporte.proyectos.length > 0) hojas.push({ tipo: "plan-rector" });
  const total = hojas.length;

  return (
    <div className="informe">
      {hojas.map((h, i) => (
        <HojaA4 key={i} ctx={ctx} numero={i + 1} total={total}>
          {h.tipo === "portada" && (
            <Portada ctx={ctx} seccion={h.seccion} areasEnPortada={h.areasEnPortada} />
          )}
          {h.tipo === "areas" && <HojaAreas ctx={ctx} {...h} />}
          {h.tipo === "tarjetas" && <HojaTarjetas ctx={ctx} {...h} />}
          {h.tipo === "plan-rector" && planRector && (
            <HojaPlanRector
              pr={planRector}
              area={u.nombre}
              anio={anio}
              totalProyectos={reporte.totalUnidad.proyectos}
            />
          )}
        </HojaA4>
      ))}
    </div>
  );
}

interface Contexto {
  secretaria: string;
  anio: number;
  fecha: string;
  esCorte: boolean;
}

function HojaA4({
  ctx,
  numero,
  total,
  children,
}: {
  ctx: Contexto;
  numero: number;
  total: number;
  children: React.ReactNode;
}) {
  return (
    <section className="inf-hoja">
      <div className="inf-franja" aria-hidden />
      <header className="inf-cabecera">
        <div className="inf-marca">
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image carga diferido y al imprimir puede salir sin logo */}
          <img src="/logos/logoMuni-sm.png" alt="" className="inf-marca-icono" />
          <div>
            <p className="inf-marca-ciudad">CIUDAD</p>
            <p className="inf-marca-nombre">San Miguel de Tucumán</p>
          </div>
        </div>
        <div className="inf-cabecera-der">
          <p className="inf-cabecera-sec">{ctx.secretaria.toUpperCase()}</p>
          <p>PLAN OPERATIVO ANUAL {ctx.anio}</p>
        </div>
      </header>
      <div className="inf-cuerpo">{children}</div>
      <footer className="inf-pie">
        <span>San Miguel de Tucumán&nbsp;&nbsp;/&nbsp;&nbsp;Seguimiento de gestión</span>
        <strong>
          {numero} / {total}
        </strong>
      </footer>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Portada
// ---------------------------------------------------------------------------

function Portada({
  ctx,
  seccion: s,
  areasEnPortada,
}: {
  ctx: Contexto;
  seccion: Seccion;
  areasEnPortada: boolean;
}) {
  const t = s.conteo;
  const conDatos = t.proyectos - t.sin_datos;
  const pctFin = t.proyectos === 0 ? 0 : Math.round((t.finalizados / t.proyectos) * 100);
  const pri = prioridades(s.proyectos);

  return (
    <>
      <p className="inf-volanta">
        INFORME DE AVANCE&nbsp;&nbsp;/&nbsp;&nbsp;
        {ctx.esCorte ? "CORTE" : "DATOS AL"} {fechaLarga(ctx.fecha).toUpperCase()}
      </p>
      <h1 className="inf-titulo-portada">{s.nombre}</h1>
      {s.contexto && <p className="inf-contexto">{s.contexto}</p>}

      <div className="inf-caja-avance">
        <Velocimetro pct={t.pct} />
        <div className="inf-caja-texto">
          <p className="inf-caja-rotulo">AVANCE PROMEDIO DE LA CARTERA</p>
          <p className="inf-caja-detalle">
            {t.proyectos === 0
              ? "El área no tiene proyectos cargados en PlanIA."
              : `${conDatos} de ${t.proyectos} ${plural(t.proyectos, "proyecto", "proyectos")} con datos. El promedio excluye los proyectos que no tienen avance registrado.`}
          </p>
          <BarraEstados conteo={t} alto={13} />
          <p className="inf-caja-leyenda">
            {t.finalizados} {plural(t.finalizados, "finalizado", "finalizados")} / {t.en_ejecucion} en
            ejecución / {t.no_iniciados} sin iniciar / {t.sin_datos} sin datos
          </p>
        </div>
      </div>

      <h2 className="inf-h2">Lectura de gestión</h2>
      <p className="inf-parrafo">
        {t.proyectos === 0 ? (
          "No hay proyectos para leer en este corte."
        ) : (
          <>
            {t.finalizados} de {t.proyectos} {plural(t.proyectos, "proyecto", "proyectos")}{" "}
            {plural(t.finalizados, "está finalizado", "están finalizados")} ({pctFin}%).{" "}
            {t.en_ejecucion} en ejecución.{" "}
            {t.no_iniciados} {plural(t.no_iniciados, "figura", "figuran")} sin iniciar.
            {t.sin_datos > 0 && (
              <>
                {" "}
                {t.sin_datos} sin avance registrado.
              </>
            )}
          </>
        )}
      </p>

      {pri.length > 0 && (
        <>
          <h2 className="inf-h2 inf-h2-junto">Prioridades para el próximo seguimiento</h2>
          <ol className="inf-prioridades">
            {pri.map((p, i) => (
              <li key={p.titulo}>
                <span className="inf-prioridad-num">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="inf-prioridad-titulo">{p.titulo}</p>
                  <p className="inf-prioridad-texto">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {areasEnPortada && (
        <>
          <h2 className="inf-h2 inf-h2-junto">Avance por área</h2>
          <ListaAreas filas={s.areas} />
        </>
      )}

      <p className="inf-fuente">
        Fuente: PlanIA, POA {ctx.anio}. {ctx.esCorte ? "Corte del" : "Datos al"} {fechaLarga(ctx.fecha)}.
        El porcentaje refleja avance registrado.
      </p>
    </>
  );
}

/** El velocímetro del modelo: arco amarillo, celeste y azul, con la aguja en el avance. */
function Velocimetro({ pct }: { pct: number | null }) {
  const cx = 100;
  const cy = 100;
  const r = 78;
  const punto = (t: number, radio = r) => {
    const a = Math.PI * (1 - t);
    return [cx + radio * Math.cos(a), cy - radio * Math.sin(a)] as const;
  };
  const arco = (desde: number, hasta: number) => {
    const [x1, y1] = punto(desde);
    const [x2, y2] = punto(hasta);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  const t = Math.max(0, Math.min(100, pct ?? 0)) / 100;
  const [ax, ay] = punto(t, r - 24);

  return (
    <div className="inf-velocimetro">
      <svg viewBox="0 0 200 112" width="200" height="112" aria-hidden>
        <path d={arco(0, 0.33)} stroke="var(--inf-amarillo)" strokeWidth="13" fill="none" />
        <path d={arco(0.335, 0.665)} stroke="var(--inf-celeste)" strokeWidth="13" fill="none" />
        <path d={arco(0.67, 1)} stroke="var(--inf-azul)" strokeWidth="13" fill="none" />
        {pct != null && (
          <line
            x1={cx}
            y1={cy}
            x2={ax}
            y2={ay}
            stroke="var(--inf-tinta)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        )}
        <circle cx={cx} cy={cy} r="6.5" fill="var(--inf-tinta)" />
      </svg>
      <div className="inf-velocimetro-escala">
        <span>0%</span>
        <span>100%</span>
      </div>
      <p className="inf-velocimetro-valor">{pct != null ? `${pct}%` : "s/d"}</p>
    </div>
  );
}

/** La barra apilada de estados: finalizados, en ejecución, sin iniciar, sin datos. */
function BarraEstados({ conteo: t, alto }: { conteo: ConteoEstados; alto: number }) {
  const tramos = [
    { n: t.finalizados, color: "var(--inf-azul)" },
    { n: t.en_ejecucion, color: "var(--inf-celeste)" },
    { n: t.no_iniciados, color: "var(--inf-amarillo)" },
    { n: t.sin_datos, color: "var(--inf-gris)" },
  ];
  return (
    <div className="inf-barra-estados" style={{ height: alto }}>
      {t.proyectos === 0 ? (
        <span style={{ flex: 1, background: "var(--inf-pista)" }} />
      ) : (
        tramos
          .filter((x) => x.n > 0)
          .map((x) => <span key={x.color} style={{ flex: x.n, background: x.color }} />)
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Avance por área
// ---------------------------------------------------------------------------

function ListaAreas({ filas }: { filas: FilaArea[] }) {
  return (
    <div className="inf-areas">
      {filas.map((f) => (
        <div key={f.clave} className={`inf-area inf-area-n${Math.min(f.nivel, 2)}`}>
          <div className="inf-area-nombre">
            <span>{f.nombre}</span>
            <span className="inf-area-cuenta">
              {f.conteo.proyectos} {plural(f.conteo.proyectos, "proyecto", "proyectos")}
            </span>
          </div>
          <BarraEstados conteo={f.conteo} alto={7} />
          <span className="inf-area-pct">{f.conteo.pct != null ? `${f.conteo.pct}%` : "s/d"}</span>
        </div>
      ))}
    </div>
  );
}

function HojaAreas({
  seccion,
  filas,
  desde,
  total,
}: {
  ctx: Contexto;
  seccion: Seccion;
  filas: FilaArea[];
  desde: number;
  total: number;
}) {
  return (
    <>
      <p className="inf-volanta inf-volanta-oscura">{seccion.nombre.toUpperCase()}</p>
      <h1 className="inf-titulo">Avance por área</h1>
      <p className="inf-contexto">
        {total > AREAS_POR_HOJA
          ? `Áreas ${desde + 1} a ${desde + filas.length} de ${total}, en el orden de la estructura.`
          : "Avance promedio y estado de los proyectos de cada área, en el orden de la estructura."}
      </p>
      <div className="inf-separador" />
      <ListaAreas filas={filas} />
      <p className="inf-fuente">
        La barra muestra los proyectos de cada área: finalizados (azul), en ejecución (celeste), sin
        iniciar (amarillo) y sin datos (gris). El porcentaje es el avance promedio de los proyectos con
        datos.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Tarjetas
// ---------------------------------------------------------------------------

const ROTULO: Record<FilaProyecto["estado"], string> = {
  rojo: "Sin iniciar",
  amarillo: "En ejecución",
  verde: "Finalizado",
  sin_datos: "Sin datos",
};
const COLOR: Record<FilaProyecto["estado"], string> = {
  rojo: "var(--inf-amarillo)",
  amarillo: "var(--inf-celeste)",
  verde: "var(--inf-azul)",
  sin_datos: "var(--inf-gris)",
};

function accion(p: FilaProyecto) {
  if (p.estado === "verde") return "Sin pendiente";
  if (p.estado === "rojo") return "Definir inicio";
  if (p.estado === "sin_datos") return "Cargar avance";
  return `Faltan ${100 - (p.pct ?? 0)} puntos`;
}

function HojaTarjetas({
  ctx,
  seccion,
  grupo,
  items,
  desde,
  total,
}: {
  ctx: Contexto;
  seccion: Seccion;
  grupo: "pendientes" | "finalizados";
  items: FilaProyecto[];
  desde: number;
  total: number;
}) {
  return (
    <>
      <p className="inf-volanta inf-volanta-oscura">{seccion.nombre.toUpperCase()}</p>
      <h1 className="inf-titulo">
        {grupo === "pendientes" ? "Proyectos pendientes" : "Proyectos finalizados"}
      </h1>
      <p className="inf-contexto">
        Proyectos {desde + 1} a {desde + items.length} de {total} en esta sección.
      </p>
      <div className="inf-tarjetas">
        {items.map((p, i) => (
          <article key={`${p.proyecto_id ?? p.nombre}-${i}`} className="inf-tarjeta">
            <p className="inf-tarjeta-estado">
              <span className="inf-punto" style={{ background: COLOR[p.estado] }} />
              {ROTULO[p.estado]}
            </p>
            <p className="inf-tarjeta-nombre">{p.nombre}</p>
            {p.unidad_nombre && <p className="inf-tarjeta-unidad">{p.unidad_nombre}</p>}
            <div className="inf-tarjeta-avance">
              <div className="inf-pista">
                <span
                  style={{
                    width: `${Math.max(0, Math.min(100, p.pct ?? 0))}%`,
                    background: COLOR[p.estado],
                  }}
                />
              </div>
              <strong>{p.pct != null ? `${p.pct}%` : "—"}</strong>
            </div>
            <div className="inf-tarjeta-pie">
              <span>
                {p.metas === 0
                  ? "Sin metas registradas"
                  : `${p.metas} ${plural(p.metas, "meta registrada", "metas registradas")}`}
              </span>
              <strong>{accion(p)}</strong>
            </div>
          </article>
        ))}
      </div>
      <p className="inf-fuente">
        Fuente: PlanIA, {ctx.esCorte ? "corte" : "datos al"} {fechaCorta(ctx.fecha)}. La brecha es la
        diferencia hasta 100% de avance registrado.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Plan Rector
// ---------------------------------------------------------------------------

/**
 * 13.10: "en los reportes también debería salir el grado de cumplimiento del
 * Plan Rector porque se lo está midiendo". El modelo del 04.12 no lo trae; se
 * conserva como última hoja, con el mismo estilo, para no perder un pedido que
 * sigue vigente. Mide solo los proyectos imputados y no cuenta los no
 * iniciados, así que puede no coincidir con el avance de la portada.
 */
function HojaPlanRector({
  pr,
  area,
  anio,
  totalProyectos,
}: {
  pr: PlanRectorDelInforme;
  area: string;
  anio: number;
  totalProyectos: number;
}) {
  return (
    <>
      <p className="inf-volanta inf-volanta-oscura">{area.toUpperCase()}</p>
      <h1 className="inf-titulo">Plan Rector</h1>
      {pr.imputados === 0 ? (
        <p className="inf-parrafo">
          Ninguno de los proyectos del área está vinculado a un ámbito del Plan Rector.
        </p>
      ) : (
        <>
          <p className="inf-parrafo">
            De los {totalProyectos} proyectos del área, {pr.imputados}{" "}
            {plural(pr.imputados, "está vinculado", "están vinculados")} a ámbitos del Plan Rector.{" "}
            {pr.total.pct == null
              ? "Ninguno tiene avance registrado todavía."
              : `Su grado de avance es del ${pr.total.pct}%: el promedio de los que tienen avance registrado (${pr.total.evaluables} de ${pr.imputados}). Los proyectos sin datos cargados y los no iniciados no se contabilizan.`}
          </p>
          <table className="inf-tabla">
            <thead>
              <tr>
                <th className="izq">Ámbito</th>
                <th>Proyectos</th>
                <th>Con avance</th>
                <th>Avance</th>
                <th>Aporte</th>
              </tr>
            </thead>
            <tbody>
              {pr.ambitos.map((a) => (
                <tr key={a.codigo ?? a.nombre}>
                  <td className="izq">
                    {a.codigo && <strong>{a.codigo}</strong>} {a.nombre}
                  </td>
                  <td>{a.proyectos}</td>
                  <td>{a.evaluables}</td>
                  <td>{a.pct != null ? `${a.pct}%` : "—"}</td>
                  <td>{a.aporte != null && pr.total.pct != null ? `${a.aporte} pts` : "—"}</td>
                </tr>
              ))}
              <tr className="total">
                <td className="izq">TOTAL</td>
                <td>{pr.imputados}</td>
                <td>{pr.total.evaluables}</td>
                <td>{pr.total.pct != null ? `${pr.total.pct}%` : "—"}</td>
                <td>{pr.total.pct != null ? `${pr.total.pct} pts` : "—"}</td>
              </tr>
            </tbody>
          </table>
          <p className="inf-fuente">
            El aporte de cada ámbito es la parte del grado de avance que ponen sus proyectos: los aportes
            suman el total. El Plan Rector tiene horizonte al 2030; este porcentaje refleja el avance
            registrado durante {anio} por los proyectos de la POA vinculados a cada ámbito. Puede no
            coincidir con el avance de la portada: acá entran solo los proyectos vinculados al Plan
            Rector, y los no iniciados no se contabilizan.
          </p>
        </>
      )}
    </>
  );
}
