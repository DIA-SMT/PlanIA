import { PARRAFOS_POA as PARRAFOS, type AreaDelPoa, type Observacion } from "@/lib/poa-2027";
import { CampoEditable } from "./campo-editable";
import { TextosDelArea } from "./textos-del-area";
import { ObservarFicha, ResolverObservacion } from "./circuito-acciones";

/**
 * La POA 2027 como se va a ver el documento — 28.09.
 *
 * "Sería piola que se vea el pdf que se va a mandar y poder editar ahí en el
 * previsualizador."
 *
 * Es el documento, no un formulario: se lee de corrido, con la tabla PRISMA de
 * cada ficha agrupada por área. Los campos de las fichas PROPIAS se editan
 * haciendo clic encima; las de otras áreas se muestran y no se tocan, porque
 * "la secretaría no puede corregir, pero puede hacer observaciones" (25.09).
 *
 * Las filas son las seis letras de PRISMA. La S de "Secretaría" no se edita
 * acá: sale del organigrama, que es de donde tiene que salir.
 *
 * 08.10: cada área abre con sus introducciones y cierra con su banco de ideas,
 * como en el libro de la POA.
 */

export function DocumentoPoa({
  propia,
  recibidas,
  anio,
  observaciones = [],
  puedeObservar = false,
  prioritarias,
  conPrioritarios,
  soloLectura = false,
}: {
  propia: AreaDelPoa;
  recibidas: AreaDelPoa[];
  anio: number;
  observaciones?: Observacion[];
  /** Deja observar las fichas de las areas de abajo. No las propias. */
  puedeObservar?: boolean;
  /** 30.11: las fichas que son proyectos prioritarios, para marcarlas. */
  prioritarias?: Set<string>;
  /** 17.12: las áreas con proyectos prioritarios, para su leyenda. */
  conPrioritarios?: Set<string>;
  /** 16.12: para imprimir; tampoco se editan las propias. */
  soloLectura?: boolean;
}) {
  // El área propia primero y después las de abajo, que es el orden del
  // documento: la secretaría abre con lo suyo.
  const conAlgo = (a: AreaDelPoa) =>
    a.fichas.length > 0 || a.introducciones.length > 0 || a.ideas.length > 0;
  const todos = [
    { area: propia, editable: !soloLectura },
    ...recibidas.map((a) => ({ area: a, editable: false })),
  ];
  const hayAlgo = todos.some((b) => conAlgo(b.area));
  // La propia va siempre que el documento tenga algo: aunque no tenga fichas,
  // ahí están los botones para agregar su introducción y su banco de ideas.
  const bloques = todos.filter((b) => conAlgo(b.area) || (b.editable && hayAlgo));

  const total = bloques.reduce((a, b) => a + b.area.fichas.length, 0);

  if (!hayAlgo) {
    return (
      <div className="hoja rounded-xl border border-border bg-surface p-8 text-center">
        <p className="text-sm text-muted">
          Todavía no hay ninguna ficha cargada, ni tuya ni de las áreas que dependen de{" "}
          {propia.nombre}.
        </p>
      </div>
    );
  }

  return (
    <article className="hoja space-y-8">
      <header className="space-y-1 border-b border-border pb-4">
        <h1 className="text-xl font-bold text-foreground uppercase">
          Plan Operativo Anual {anio}
        </h1>
        <p className="text-sm font-semibold text-primary">{propia.nombre}</p>
        <p className="text-[11px] text-muted">
          Municipalidad de San Miguel de Tucumán · {total}{" "}
          {total === 1 ? "ficha" : "fichas"} en {bloques.length}{" "}
          {bloques.length === 1 ? "área" : "áreas"}
        </p>
      </header>

      {bloques.map(({ area, editable }) => (
        <section key={area.id} className="space-y-4">
          <div className="flex items-baseline justify-between gap-3 flex-wrap border-b border-border pb-1">
            <h2 className="text-base font-bold text-foreground">{area.nombre}</h2>
            {!editable && (
              <span className="text-[10px] text-muted uppercase tracking-wider no-imprimir">
                {area.enviado ? "enviado" : "sin enviar"} · solo lectura
              </span>
            )}
          </div>

          {conPrioritarios?.has(area.id) && <LeyendaPrioritarios />}

          <TextosDelArea
            unidadId={area.id}
            tipo="introduccion"
            textos={area.introducciones}
            editable={editable}
          />

          {/* Solo el nombre, sin "Proyecto N:" (15.12, Planificación). */}
          {area.fichas.map((f) => (
            <div key={f.id} className="space-y-2">
              <h3 className="text-sm font-bold text-foreground">
                <CampoEditable
                  id={f.id}
                  campo="programa"
                  valor={f.programa}
                  editable={editable}
                  placeholder="Nombre del proyecto"
                  className="font-bold"
                />
                {prioritarias?.has(f.id) && (
                  <span
                  className="ml-2 inline-flex items-center gap-1 align-middle text-[10px] font-semibold uppercase tracking-wider text-primary bg-primary/10 border border-primary/30 rounded px-1.5 py-0.5"
                  title="Proyecto prioritario: tiene su ficha de formulación y seguimiento"
                >
                  ★ Prioritario
                </span>
                )}
              </h3>

              {PARRAFOS.map((parrafo) => {
                const valor = f[parrafo.campo] ?? null;
                // Un párrafo vacío no se dibuja, salvo que se pueda completar:
                // en la POA de 2026 solo 1 de cada 6 proyectos tiene hito, y
                // poner "Hito: —" en los otros cinco ensucia el documento.
                if (!valor?.trim() && !editable) return null;
                return (
                  <p key={parrafo.campo} className="text-sm text-foreground/90 leading-relaxed">
                    <span className="font-semibold">{parrafo.rotulo}:</span>{" "}
                    <CampoEditable
                      id={f.id}
                      campo={parrafo.campo}
                      valor={valor}
                      editable={editable}
                      placeholder="Hacé clic para completar"
                      className="whitespace-pre-wrap"
                    />
                  </p>
                );
              })}
              {/* Las observaciones cuelgan de la ficha, en el documento mismo:
                  quien revisa no tiene que irse a otra pantalla para decir que
                  algo hay que mirarlo. No se imprimen: son de trabajo interno,
                  el documento que se manda no las lleva. */}
              <Observaciones
                fichaId={f.id}
                observaciones={observaciones.filter((o) => o.ficha_id === f.id && !o.resuelta_at)}
                puedeObservar={puedeObservar && !editable}
              />
            </div>
          ))}

          <TextosDelArea unidadId={area.id} tipo="idea" textos={area.ideas} editable={editable} />
        </section>
      ))}
    </article>
  );
}

/**
 * Las observaciones de una ficha, dentro del documento.
 *
 * Solo se puede observar una ficha AJENA: sobre la propia no tiene sentido
 * —se corrige y listo— y ademas el area duena es la que las tiene que leer.
 */
export function Observaciones({
  fichaId,
  observaciones,
  puedeObservar,
}: {
  fichaId: string;
  observaciones: Observacion[];
  puedeObservar: boolean;
}) {
  if (observaciones.length === 0 && !puedeObservar) return null;
  return (
    <div className="no-imprimir space-y-1 pl-3 border-l-2 border-warning/30">
      {observaciones.map((o) => (
        <div key={o.id} className="flex items-start gap-2">
          <p className="text-[11px] text-foreground/80 flex-1">
            {o.texto}
            <span className="text-muted/70">
              {" "}
              — {o.autor_email ?? "alguien"}, {new Date(o.created_at).toLocaleDateString("es-AR")}
            </span>
          </p>
          <ResolverObservacion id={o.id} />
        </div>
      ))}
      {puedeObservar && <ObservarFicha fichaId={fichaId} cuantas={observaciones.length} />}
    </div>
  );
}

/**
 * 17.12, Planificación: "a los que tengan prioritarios, debajo del nombre de la
 * dirección, esta leyenda. La estrellita es la que vos usás."
 */
function LeyendaPrioritarios() {
  return (
    <div className="space-y-1 break-inside-avoid">
      <p className="flex items-center gap-2 text-sm font-bold text-foreground">
        <span aria-hidden="true" className="text-base leading-none text-warning">
          ★
        </span>
        Cuenta con proyectos prioritarios.
      </p>
      <p className="text-sm text-muted">Consultar sus fichas en la sección inicial del documento.</p>
    </div>
  );
}
