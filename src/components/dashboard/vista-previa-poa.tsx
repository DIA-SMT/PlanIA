import Link from "next/link";
import { GaugeCumplimiento } from "@/components/ui/gauge-cumplimiento";
import { KpiCard } from "@/components/ui/kpi-card";
import type { AreaVistaPrevia } from "@/lib/poa-2027";
import { ProyectosNuevosPoa } from "./proyectos-nuevos-poa";

/**
 * La POA que se está formulando, en el Panel Ejecutivo — 09.12: "pongamos la
 * previsualización de la POA 2027, por más que recién la estén armando, cuando
 * selecciones POA 2027 te muestre cómo va, con los gráficos".
 *
 * Mientras el período 2027 no existe no hay avance que medir: lo que hay es el
 * armado. Así que el Panel muestra lo mismo que de costumbre —medidor, cuatro
 * números, tarjetas de estado y el detalle por secretaría— pero del armado:
 *   - el medidor, qué parte de las áreas ya envió su POA a la de arriba;
 *   - las tarjetas, en qué está cada área: enviada, en armado o sin empezar;
 *   - las barras, en qué están los proyectos: aceptados en la POA 2027,
 *     traídos del 2026 sin aceptar, o del 2026 sin traer.
 * Las secretarías no envían (su POA es la final), así que no cuentan en el
 * medidor ni en las tarjetas; sus fichas sí cuentan en los números.
 */

export interface GrupoVistaPrevia {
  id: string;
  nombre: string;
  /** Las áreas que suma la fila: la del grupo y, si corresponde, las de abajo. */
  areas: AreaVistaPrevia[];
  /** A dónde lleva la fila: fija el ámbito del Panel en ese grupo. */
  href: string | null;
}

const ESTADOS_AREA = [
  {
    key: "enviada",
    icono: "✓",
    label: "Enviadas",
    detalle: "Ya mandaron su POA al área de la que dependen",
    texto: "text-success",
    borde: "border-success/30",
    fondo: "bg-success/10",
    barra: "bg-success",
  },
  {
    key: "en_armado",
    icono: "◐",
    label: "En armado",
    detalle: "Tienen fichas cargadas, todavía sin enviar",
    texto: "text-warning",
    borde: "border-warning/30",
    fondo: "bg-warning/10",
    barra: "bg-warning",
  },
  {
    key: "sin_empezar",
    icono: "◇",
    label: "Sin empezar",
    detalle: "Ninguna ficha cargada todavía",
    texto: "text-muted",
    borde: "border-border",
    fondo: "bg-muted/10",
    barra: "bg-muted/50",
  },
] as const;

type EstadoArea = (typeof ESTADOS_AREA)[number]["key"];

const estadoDeArea = (a: AreaVistaPrevia): EstadoArea =>
  a.enviado ? "enviada" : a.aceptadas + a.propuestas > 0 ? "en_armado" : "sin_empezar";

// Los tres tramos de la barra de proyectos, del más avanzado al menos.
const TRAMOS = [
  { key: "aceptadas", label: "En la POA", barra: "bg-success" },
  { key: "propuestas", label: "Por revisar", barra: "bg-warning" },
  { key: "sinTraer", label: "Sin traer del 2026", barra: "bg-muted/50" },
] as const;

const sumar = (areas: AreaVistaPrevia[], campo: "aceptadas" | "propuestas" | "sinTraer" | "prioritarios") =>
  areas.reduce((s, a) => s + a[campo], 0);

export function VistaPreviaPoa({
  anio,
  areas,
  grupos,
  tituloGrupos,
  selectorAnio,
}: {
  anio: number;
  /** Las áreas del ámbito que se mira. */
  areas: AreaVistaPrevia[];
  grupos: GrupoVistaPrevia[];
  tituloGrupos: string;
  selectorAnio: React.ReactNode;
}) {
  const aceptadas = sumar(areas, "aceptadas");
  const propuestas = sumar(areas, "propuestas");
  const sinTraer = sumar(areas, "sinTraer");
  const prioritarios = sumar(areas, "prioritarios");

  // Las que mandan su POA a alguien: todas menos las secretarías y las sueltas.
  const queEnvian = areas.filter((a) => a.parent_id);
  const porEstado: Record<EstadoArea, number> = { enviada: 0, en_armado: 0, sin_empezar: 0 };
  for (const a of queEnvian) porEstado[estadoDeArea(a)]++;
  const pctEnviadas =
    queEnvian.length > 0 ? Math.round((porEstado.enviada / queEnvian.length) * 100) : null;
  const pctDe = (n: number) => (queEnvian.length > 0 ? Math.round((n / queEnvian.length) * 100) : 0);

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
            <span className="text-primary text-lg">◎</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              Vista previa · POA {anio} en formulación
            </p>
            <p className="text-xs text-muted mt-0.5">
              Muestra cómo viene el armado de la POA {anio} en cada área. Cuando se cargue el
              período {anio}, el Panel pasa a medir el avance de los proyectos como en el año en
              curso.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-foreground uppercase tracking-wider">
                Armado de la POA {anio}
              </p>
              <p className="text-xs text-muted mt-1">Áreas que ya enviaron su POA</p>
            </div>
            {selectorAnio}
          </div>
          <div className="mt-4">
            <GaugeCumplimiento value={pctEnviadas} label="Áreas con POA enviada" />
          </div>
          <p className="text-xs text-muted text-center mt-2">
            {queEnvian.length > 0
              ? `${porEstado.enviada} de ${queEnvian.length} ${queEnvian.length === 1 ? "área envió" : "áreas enviaron"} su POA ${anio}.`
              : "En este ámbito no hay áreas que envíen su POA: es la POA final."}
          </p>
        </div>

        <div className="rounded-2xl border border-success/25 bg-surface p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-success">
            ¿Cómo se calcula?
          </p>
          <p className="text-xs text-muted leading-relaxed mt-2">
            El medidor es la parte de las áreas que ya mandaron su POA a la de arriba: las
            direcciones a su subsecretaría o secretaría, las subsecretarías a su secretaría.
          </p>
          <p className="text-xs text-muted leading-relaxed mt-2">
            Las secretarías no envían, porque su POA es la final: no cuentan en el medidor, pero sus
            proyectos sí cuentan en los números de abajo.
          </p>
          <p className="text-xs text-muted/70 leading-relaxed mt-2">
            Una propuesta es un proyecto del 2026 que se trajo y el área todavía no aceptó: no entra
            en el documento hasta que la acepta.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link href="/poa-2027" className="block hover:scale-[1.02] transition-transform">
          <KpiCard label={`Proyectos ${anio}`} value={aceptadas} sublabel="Aceptados en la POA" icon="▦" accent="success" />
        </Link>
        <KpiCard label="Por revisar" value={propuestas} sublabel="Traídos del 2026, sin aceptar" icon="◐" accent="warning" />
        <KpiCard label="Sin traer" value={sinTraer} sublabel="Proyectos del 2026 pendientes" icon="◇" accent="muted" />
        <Link href="/poa-2027/prioritarios" className="block hover:scale-[1.02] transition-transform">
          <KpiCard label="Prioritarios" value={prioritarios} sublabel={`Proyectos prioritarios ${anio}`} icon="★" accent="primary" />
        </Link>
      </div>

      {queEnvian.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
            Estado de las áreas
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {ESTADOS_AREA.map((c) => {
              const cantidad = porEstado[c.key];
              const porcentaje = pctDe(cantidad);
              return (
                <div key={c.key} className={`rounded-2xl border bg-surface p-5 flex flex-col gap-3 ${c.borde}`}>
                  <div className="flex items-center gap-2.5">
                    <span className={`h-8 w-8 rounded-lg flex items-center justify-center text-sm shrink-0 ${c.fondo} ${c.texto}`}>
                      {c.icono}
                    </span>
                    <span className={`text-xs font-semibold uppercase tracking-wider ${c.texto}`}>{c.label}</span>
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-foreground tabular-nums leading-none">{cantidad}</p>
                    <p className={`text-sm font-semibold mt-1 ${c.texto}`}>{porcentaje}%</p>
                  </div>
                  <div className="h-1.5 rounded-full bg-border/50 overflow-hidden">
                    <div className={`h-full rounded-full ${c.barra}`} style={{ width: `${porcentaje}%` }} />
                  </div>
                  <p className="text-[11px] text-muted leading-snug">{c.detalle}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {grupos.length > 0 && (
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
            <p className="text-sm font-semibold text-foreground uppercase tracking-wider">{tituloGrupos}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {TRAMOS.map((t) => (
                <span key={t.key} className="inline-flex items-center gap-2 text-xs text-muted">
                  <span className={`h-2.5 w-2.5 rounded-sm shrink-0 ${t.barra}`} />
                  {t.label}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {grupos.map((g) => {
              const valores = {
                aceptadas: sumar(g.areas, "aceptadas"),
                propuestas: sumar(g.areas, "propuestas"),
                sinTraer: sumar(g.areas, "sinTraer"),
              };
              const total = valores.aceptadas + valores.propuestas + valores.sinTraer;
              const envian = g.areas.filter((a) => a.parent_id);
              const enviadas = envian.filter((a) => a.enviado).length;
              const nombre = g.href ? (
                <Link href={g.href} className="hover:text-primary transition-colors">
                  {g.nombre}
                </Link>
              ) : (
                g.nombre
              );
              return (
                <div key={g.id}>
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{nombre}</p>
                    <p className="text-xs text-muted tabular-nums">
                      {valores.aceptadas} en la POA · {valores.propuestas} por revisar · {valores.sinTraer} sin traer
                      {envian.length > 0 && (
                        <span className="text-foreground/80"> · {enviadas}/{envian.length} enviadas</span>
                      )}
                    </p>
                  </div>
                  {total > 0 ? (
                    <div className="mt-2 flex h-3 gap-0.5 rounded-full overflow-hidden bg-border/40">
                      {TRAMOS.map((t) =>
                        valores[t.key] > 0 ? (
                          <div
                            key={t.key}
                            className={`h-full ${t.barra}`}
                            style={{ width: `${(valores[t.key] / total) * 100}%` }}
                            title={`${t.label}: ${valores[t.key]} de ${total} (${Math.round((valores[t.key] / total) * 100)}%)`}
                          />
                        ) : null
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-muted/70">Todavía no tiene proyectos en la POA {anio}.</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {grupos.length > 0 && <ProyectosNuevosPoa anio={anio} grupos={grupos} />}
    </div>
  );
}
