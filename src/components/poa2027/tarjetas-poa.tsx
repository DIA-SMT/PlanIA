import { PARRAFOS_POA as PARRAFOS, type AreaDelPoa, type Observacion } from "@/lib/poa-2027";
import { CampoEditable } from "./campo-editable";
import { TextosDelArea } from "./textos-del-area";
import { Observaciones } from "./documento-poa";
import { EstrellaPrioritario } from "./estrella-prioritario";

/**
 * La POA 2027 en cards, como Proyectos del 2026 — 16.12: "el tema de cómo se
 * ven los proyectos de la POA 2027, que sea igual a la de 2026, con cards y esa
 * onda", y la estrellita en la esquina de los prioritarios.
 *
 * Reemplaza en la pantalla al documento de corrido (DocumentoPoa), que queda
 * para Imprimir y para el Word. Cada área es una card que se despliega, con sus
 * proyectos adentro como cards que se abren para leerlos enteros. Se edita
 * igual que en el documento: lo propio haciendo clic sobre el texto, y lo de
 * las áreas de abajo se lee y se observa ("la secretaría no puede corregir,
 * pero puede hacer observaciones", 25.09).
 */
export function TarjetasPoa({
  propia,
  recibidas,
  anio,
  observaciones = [],
  puedeObservar = false,
  prioritarias,
}: {
  propia: AreaDelPoa;
  recibidas: AreaDelPoa[];
  anio: number;
  observaciones?: Observacion[];
  /** Deja observar las fichas de las áreas de abajo. No las propias. */
  puedeObservar?: boolean;
  prioritarias?: Set<string>;
}) {
  // El mismo criterio que el documento: lo propio primero y siempre que haya
  // algo (ahí están los botones para agregar introducción e ideas), después lo
  // de las áreas de abajo que tienen algo.
  const conAlgo = (a: AreaDelPoa) =>
    a.fichas.length > 0 || a.introducciones.length > 0 || a.ideas.length > 0;
  const todos = [
    { area: propia, editable: true },
    ...recibidas.map((a) => ({ area: a, editable: false })),
  ];
  const hayAlgo = todos.some((b) => conAlgo(b.area));
  const bloques = todos.filter((b) => conAlgo(b.area) || (b.editable && hayAlgo));
  const total = bloques.reduce((s, b) => s + b.area.fichas.length, 0);

  if (!hayAlgo) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center">
        <p className="text-sm text-muted">
          Todavía no hay ningún proyecto cargado, ni tuyo ni de las áreas que dependen de {propia.nombre}.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
        <h2 className="text-sm font-bold text-foreground">Proyectos de la POA {anio}</h2>
        <p className="text-xs text-muted">
          {total} {total === 1 ? "proyecto" : "proyectos"} en {bloques.length}{" "}
          {bloques.length === 1 ? "área" : "áreas"}
        </p>
      </div>

      {bloques.map(({ area, editable }) => (
        <Area
          key={area.id}
          area={area}
          editable={editable}
          // Lo propio abierto; lo de abajo se abre a pedido, que en una
          // secretaría grande son decenas de áreas.
          abierta={editable || bloques.length === 1}
          observaciones={observaciones}
          puedeObservar={puedeObservar && !editable}
          prioritarias={prioritarias}
        />
      ))}
    </section>
  );
}

function Area({
  area,
  editable,
  abierta,
  observaciones,
  puedeObservar,
  prioritarias,
}: {
  area: AreaDelPoa;
  editable: boolean;
  abierta: boolean;
  observaciones: Observacion[];
  puedeObservar: boolean;
  prioritarias?: Set<string>;
}) {
  const n = area.fichas.length;
  const nPrioritarios = area.fichas.filter((f) => prioritarias?.has(f.id)).length;
  const observadas = observaciones.filter(
    (o) => !o.resuelta_at && area.fichas.some((f) => f.id === o.ficha_id)
  ).length;

  return (
    <details open={abierta} className="group/area rounded-xl border border-border bg-surface overflow-hidden">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden p-3 sm:p-4 hover:bg-surface-hover transition-colors flex items-center gap-3">
        <span className="text-muted text-xs w-3 shrink-0 transition-transform group-open/area:rotate-90">▸</span>
        <div className="h-8 w-8 rounded-lg bg-primary/20 flex items-center justify-center text-xs font-bold text-primary shrink-0">
          {area.nombre.replace(/^(secretar[ií]a|subsecretar[ií]a|direcci[oó]n|departamento)\s+(de\s+)?/i, "").charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-foreground line-clamp-2 sm:line-clamp-1">{area.nombre}</p>
          <p className="text-[10px] text-muted">
            {n} {n === 1 ? "proyecto" : "proyectos"}
            {nPrioritarios > 0 && ` · ${nPrioritarios} ★`}
            {editable ? " · tu área" : area.enviado ? " · enviada" : " · sin enviar"}
            {observadas > 0 && (
              <span className="text-warning">
                {" "}
                · {observadas} {observadas === 1 ? "observación" : "observaciones"}
              </span>
            )}
          </p>
        </div>
      </summary>

      <div className="px-2 sm:px-4 pb-4 pt-3 space-y-3 border-t border-border/50">
        <TextosDelArea unidadId={area.id} tipo="introduccion" textos={area.introducciones} editable={editable} />

        {n === 0 ? (
          <p className="text-xs text-muted px-1">
            {editable
              ? "Todavía no aceptaste ningún proyecto. Traelos del 2026 o cargá uno nuevo desde Editar mi POA."
              : "Sin proyectos aceptados."}
          </p>
        ) : (
          <div className="space-y-2">
            {area.fichas.map((f) => (
              <Tarjeta
                key={f.id}
                ficha={f}
                editable={editable}
                prioritaria={!!prioritarias?.has(f.id)}
                observaciones={observaciones.filter((o) => o.ficha_id === f.id && !o.resuelta_at)}
                puedeObservar={puedeObservar}
              />
            ))}
          </div>
        )}

        <TextosDelArea unidadId={area.id} tipo="idea" textos={area.ideas} editable={editable} />
      </div>
    </details>
  );
}

function Tarjeta({
  ficha,
  editable,
  prioritaria,
  observaciones,
  puedeObservar,
}: {
  ficha: AreaDelPoa["fichas"][number];
  editable: boolean;
  prioritaria: boolean;
  observaciones: Observacion[];
  puedeObservar: boolean;
}) {
  const meta = ficha.meta_anual?.trim();
  const faltan = PARRAFOS.filter((p) => p.campo !== "hito" && !ficha[p.campo]?.trim()).length;

  return (
    <details className="group/card relative rounded-lg border border-border bg-background/40">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden p-3 pr-10 flex items-start gap-2 hover:bg-surface-hover/50 rounded-lg">
        {prioritaria && <EstrellaPrioritario />}
        <span className="text-muted text-xs w-3 shrink-0 mt-0.5 transition-transform group-open/card:rotate-90">▸</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground break-words">
            {ficha.programa?.trim() || <span className="text-muted italic">Sin nombre</span>}
          </p>
          {meta ? (
            <p className="text-[11px] text-muted mt-0.5 line-clamp-1">
              <span className="font-semibold">Meta:</span> {meta}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            {ficha.periodo?.trim() && (
              <span className="text-[10px] text-muted line-clamp-1">{ficha.periodo.trim()}</span>
            )}
            {editable && faltan > 0 && (
              <span className="text-[10px] text-warning">
                le {faltan === 1 ? "falta 1 dato" : `faltan ${faltan} datos`}
              </span>
            )}
            {observaciones.length > 0 && (
              <span className="text-[10px] text-warning">
                {observaciones.length} {observaciones.length === 1 ? "observación" : "observaciones"}
              </span>
            )}
          </div>
        </div>
      </summary>

      <div className="px-3 pb-3 pt-2 space-y-2 border-t border-border/40">
        <dl className="space-y-2">
          {editable && (
            <div>
              <dt className="text-[11px] text-muted uppercase tracking-wider">Nombre</dt>
              <dd className="text-sm text-foreground/90 font-semibold">
                <CampoEditable
                  id={ficha.id}
                  campo="programa"
                  valor={ficha.programa}
                  editable
                  placeholder="Nombre del proyecto"
                  className="font-semibold"
                />
              </dd>
            </div>
          )}
          {PARRAFOS.map((p) => {
            const valor = ficha[p.campo] ?? null;
            // Como en el documento: lo vacío no se muestra si no se puede completar.
            if (!valor?.trim() && !editable) return null;
            return (
              <div key={p.campo}>
                <dt className="text-[11px] text-muted uppercase tracking-wider">{p.rotulo}</dt>
                <dd className="text-sm text-foreground/90 leading-relaxed break-words">
                  <CampoEditable
                    id={ficha.id}
                    campo={p.campo}
                    valor={valor}
                    editable={editable}
                    placeholder="Hacé clic para completar"
                    className="whitespace-pre-wrap"
                  />
                </dd>
              </div>
            );
          })}
        </dl>
        <Observaciones fichaId={ficha.id} observaciones={observaciones} puedeObservar={puedeObservar} />
      </div>
    </details>
  );
}
