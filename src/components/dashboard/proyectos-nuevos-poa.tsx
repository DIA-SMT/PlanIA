import Link from "next/link";
import type { AreaVistaPrevia, ProyectoNuevoVistaPrevia } from "@/lib/poa-2027";
import { numeroArg } from "@/lib/proyectos-prioritarios-comun";
import { formatFecha } from "@/lib/utils";
import type { GrupoVistaPrevia } from "./vista-previa-poa";

/**
 * Los proyectos nuevos y los prioritarios de la POA en formulación, en el
 * Panel — 15.12, Planificación: "necesito ver en el panel 2027 los proyectos
 * nuevos y prioritarios ya elaborados por secretarías; hay varias que ya
 * enviaron".
 *
 *   - Nuevos: las fichas creadas para el 2027, que no vienen de un proyecto del
 *     2026 (proyecto_origen_id vacío). Lo traído del 2026 ya se ve en Proyectos.
 *   - Prioritarios: las fichas de formulación y seguimiento, con su meta.
 *
 * Mismos grupos que las barras de arriba (por secretaría, o por área con un
 * ámbito elegido). Al 15.12 son unos 160 nuevos y 35 prioritarios, con
 * Gobierno y Secretaría General por encima de 40 cada una: por eso cada grupo
 * se abre a pedido, y cada proyecto también, para leerlo entero ahí mismo sin
 * depender de permisos de edición.
 */
export function ProyectosNuevosPoa({ anio, grupos }: { anio: number; grupos: GrupoVistaPrevia[] }) {
  const conAlgo = grupos.filter((g) => g.areas.some(tieneAlgo));
  const sinNada = grupos.filter((g) => !g.areas.some(tieneAlgo));
  const totalNuevos = conAlgo.reduce((s, g) => s + g.areas.reduce((t, a) => t + a.nuevos.length, 0), 0);
  const totalPrioritarios = conAlgo.reduce((s, g) => s + g.areas.reduce((t, a) => t + a.listaPrioritarios.length, 0), 0);

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-6 space-y-4">
      <div>
        <p className="text-sm font-semibold text-foreground uppercase tracking-wider">
          Proyectos nuevos y prioritarios
        </p>
        <p className="text-xs text-muted mt-1">
          {totalNuevos} {totalNuevos === 1 ? "proyecto nuevo" : "proyectos nuevos"} (creados para el {anio}, no
          vienen del 2026) y {totalPrioritarios} {totalPrioritarios === 1 ? "prioritario" : "prioritarios"}. Abrí
          cada grupo para ver qué cargó cada área y si ya envió su POA.
        </p>
      </div>

      {conAlgo.length === 0 ? (
        <p className="text-sm text-muted">Todavía ninguna área cargó proyectos nuevos ni prioritarios.</p>
      ) : (
        <div className="space-y-2">
          {conAlgo.map((g) => (
            <Grupo key={g.id} grupo={g} anio={anio} />
          ))}
        </div>
      )}

      {sinNada.length > 0 && conAlgo.length > 0 && (
        <p className="text-[11px] text-muted/80">
          Sin proyectos nuevos ni prioritarios: {sinNada.map((g) => g.nombre).join(", ")}.
        </p>
      )}
    </div>
  );
}

function tieneAlgo(a: AreaVistaPrevia) {
  return a.nuevos.length > 0 || a.listaPrioritarios.length > 0;
}

function Grupo({ grupo, anio }: { grupo: GrupoVistaPrevia; anio: number }) {
  // La secretaría primero, después las de abajo por nivel y nombre.
  const areas = grupo.areas
    .filter(tieneAlgo)
    .sort((a, b) => a.nivel - b.nivel || a.nombre.localeCompare(b.nombre, "es"));
  const nuevos = areas.reduce((s, a) => s + a.nuevos.length, 0);
  const prioritarios = areas.reduce((s, a) => s + a.listaPrioritarios.length, 0);
  const envian = grupo.areas.filter((a) => a.parent_id);
  const enviadas = envian.filter((a) => a.enviado).length;

  return (
    <details className="group rounded-xl border border-border bg-background/40">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden p-3 sm:p-4 flex flex-wrap items-center gap-x-3 gap-y-1 hover:bg-surface-hover/50 rounded-xl">
        <span className="text-muted text-xs transition-transform group-open:rotate-90">▸</span>
        <span className="text-sm font-semibold text-foreground flex-1 min-w-0">{grupo.nombre}</span>
        <span className="basis-full pl-5 sm:basis-auto sm:pl-0 text-xs text-muted tabular-nums">
          {nuevos} {nuevos === 1 ? "nuevo" : "nuevos"} · {prioritarios} ★
          {envian.length > 0 && (
            <span className={enviadas > 0 ? "text-success" : ""}>
              {" "}
              · {enviadas}/{envian.length} enviadas
            </span>
          )}
        </span>
      </summary>
      <div className="px-3 sm:px-4 pb-4 space-y-4 border-t border-border/50 pt-3">
        {areas.map((a) => (
          <Area key={a.id} area={a} anio={anio} />
        ))}
      </div>
    </details>
  );
}

function Area({ area, anio }: { area: AreaVistaPrevia; anio: number }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="text-sm font-semibold text-foreground">{area.nombre}</p>
        <EstadoEnvio area={area} />
      </div>

      {area.listaPrioritarios.length > 0 && (
        <ul className="space-y-1.5">
          {area.listaPrioritarios.map((p) => (
            <li key={p.id}>
              <Link
                href={`/poa-2027/prioritarios/${p.id}`}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 hover:bg-primary/10 transition-colors"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-primary shrink-0">
                  ★ Prioritario
                </span>
                <span className="basis-full sm:basis-0 sm:flex-1 min-w-0 text-xs font-semibold text-foreground break-words">{p.nombre}</span>
                <span className="basis-full sm:basis-auto text-[11px] text-muted sm:shrink-0">
                  {p.meta_anual !== null
                    ? `Meta ${anio}: ${numeroArg(p.meta_anual)}${p.unidad_medida ? ` ${p.unidad_medida}` : ""}`
                    : `Sin meta ${anio} todavía`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {area.nuevos.length > 0 && (
        <ul className="space-y-1.5">
          {area.nuevos.map((n) => (
            <li key={n.id}>
              <ProyectoNuevo proyecto={n} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EstadoEnvio({ area }: { area: AreaVistaPrevia }) {
  if (!area.parent_id) {
    return <span className="text-[10px] uppercase tracking-wider text-muted">POA final</span>;
  }
  if (area.enviado) {
    return (
      <span className="text-[10px] font-semibold uppercase tracking-wider text-success">
        ✓ Enviada{area.enviado_at ? ` el ${formatFecha(area.enviado_at)}` : ""}
      </span>
    );
  }
  return <span className="text-[10px] font-semibold uppercase tracking-wider text-warning">En armado</span>;
}

const CAMPOS: { campo: keyof ProyectoNuevoVistaPrevia; rotulo: string }[] = [
  { campo: "relevancia", rotulo: "Descripción y objetivo" },
  { campo: "meta_anual", rotulo: "Meta" },
  { campo: "indicador", rotulo: "Indicador" },
  { campo: "periodo", rotulo: "Período de trabajo" },
  { campo: "hito", rotulo: "Hito" },
];

function ProyectoNuevo({ proyecto }: { proyecto: ProyectoNuevoVistaPrevia }) {
  const conTexto = CAMPOS.filter((c) => String(proyecto[c.campo] ?? "").trim());
  return (
    <details className="group/p rounded-lg border border-border/70 bg-surface">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden px-3 py-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-muted text-[10px] transition-transform group-open/p:rotate-90">▸</span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-accent shrink-0">Nuevo</span>
        <span className="order-last basis-full pl-4 sm:order-none sm:basis-0 sm:flex-1 sm:pl-0 min-w-0 text-xs font-semibold text-foreground break-words">{proyecto.programa}</span>
        {proyecto.estado !== "aceptada" && (
          <span className="text-[10px] text-warning shrink-0">sin aceptar</span>
        )}
      </summary>
      <div className="px-3 pb-3 pt-1 space-y-1.5 border-t border-border/40">
        {conTexto.length === 0 ? (
          <p className="text-xs text-muted italic">Todavía no tiene la ficha completa.</p>
        ) : (
          conTexto.map((c) => (
            <p key={c.campo} className="text-xs text-foreground/90 leading-relaxed whitespace-pre-line break-words">
              <span className="font-semibold">{c.rotulo}:</span> {String(proyecto[c.campo])}
            </p>
          ))
        )}
      </div>
    </details>
  );
}
