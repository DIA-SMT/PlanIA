import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { getPerfilActual } from "@/lib/auth";
import { ANIO_POA } from "@/lib/poa-2027";
import {
  getAreaPrioritarios,
  getEjeDeFicha,
  getEjesPlanRector,
  getPrioritario,
  getProyectosDelArea,
  puedeEditarPrioritarios,
} from "@/lib/proyectos-prioritarios";
import {
  HORIZONTE_PLAN_RECTOR,
  PERIODICIDADES,
  esEnlaceWeb,
  ANIOS_ANTECEDENTE,
  ANIOS_HISTORIAL,
  acumuladoHistorial,
  lineaBaseEjecutada,
  listaAnios,
  numeroArg,
  unidadDeMeta,
  type FilaHistorial,
} from "@/lib/proyectos-prioritarios-comun";
import {
  BorrarPrioritario,
  BotonAccion,
  BotonImprimir,
  CampoPrioritario,
  CeldaHistorial,
  SIN_DATOS,
  SelectorPrioritario,
} from "@/components/poa2027/prioritarios-acciones";
import { BackButton } from "@/components/layout/back-button";
import {
  agregarIndicadorPrioritario,
  agregarMetaPrioritario,
  borrarIndicadorPrioritario,
  borrarMetaPrioritario,
  cambiarEstaticoPrioritario,
  editarIndicadorPrioritario,
  editarMetaPrioritario,
  editarTotalIndicadorPrioritario,
} from "@/lib/actions-proyectos-prioritarios";

export const revalidate = 0;

/**
 * Ficha de proyecto prioritario — corrección del 28.10.
 *
 * Sigue el modelo "PLAN OPERATIVO ANUAL 2027 · Ficha de proyecto · Formulación
 * y seguimiento". El modelo pasaba del punto 5 al 9 ("revisar que los puntos
 * estén bien enumerados"): Seguimiento y evolución queda como 6.
 *
 * 30.10: sin medio de verificación, líneas de base opcionales y con su
 * explicación, y justificación técnica en Seguimiento y evolución.
 *
 * Lo que el modelo marca como automático (área, prioridad, horizonte) no se
 * edita. El ámbito y el eje salen del proyecto de la POA 2026 que se elige en la
 * ficha; 05.11: si no hay o no está imputado, se eligen acá.
 *
 * El historial de ejecución, que el modelo pide "enlazar con el portal de
 * datos si existen esos datos", lo carga por ahora el director: PlanIA no está
 * conectado al portal.
 *
 * 05.11: "si lo abro, se ve de nuevo el editable. [...] PlanIA debería emitir
 * una vista final solamente con lo que se cargó, y lo que no se cargó poner no
 * se registran datos. [...] Agregar un botón de edición que lleve a la
 * plantilla original en cualquier momento, antes y después de cargarlo, y un
 * botón para imprimir." La ficha abre en la vista final; la plantilla es
 * ?editar=1, y una ficha nueva abre ahí.
 */
export default async function FichaPrioritariaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ editar?: string }>;
}) {
  const perfil = await getPerfilActual();
  if (!perfil) redirect("/login");
  const { id } = await params;
  const { editar } = await searchParams;

  const ficha = await getPrioritario(id);
  if (!ficha) notFound();
  const area = await getAreaPrioritarios(ficha.unidad_id);
  if (!area) notFound();

  const puedeEditar = area.habilitada && (await puedeEditarPrioritarios(perfil, area.id));
  const editable = puedeEditar && editar === "1";

  const [eje, proyectos, ejes] = await Promise.all([
    getEjeDeFicha(ficha),
    getProyectosDelArea(area.id),
    editable ? getEjesPlanRector() : Promise.resolve([]),
  ]);
  const proyecto = proyectos.find((p) => p.id === ficha.proyecto_id) ?? null;

  const qr = esEnlaceWeb(ficha.enlace_territorial)
    ? await QRCode.toString(ficha.enlace_territorial!, { type: "svg", margin: 1, width: 112 })
    : null;

  const unidad = ficha.unidad_medida?.trim() ?? "";
  const conUnidad = (n: number | null, u: string = unidad) => (n === null ? "" : `${numeroArg(n)}${u ? ` ${u}` : ""}`);
  // 26.11: la línea de base va con la primera meta, la que proyecta el Plan Rector.
  const ejecutada = lineaBaseEjecutada(ficha.metas[0]?.historial ?? [], ficha.metas[0]?.estatico ?? false);
  const pesos = (n: number | null) => (n === null ? "" : `$${numeroArg(n)}`);
  const volver = `/poa-2027/prioritarios?unidad=${area.id}`;
  const aqui = `/poa-2027/prioritarios/${ficha.id}`;

  // Quién completa cada punto y las notas de ayuda son para cargar: la vista final no las lleva.
  const quien = (texto: string) => (editable ? texto : undefined);
  const nota = (children: React.ReactNode) => (editable ? <Nota>{children}</Nota> : null);

  const campo = (
    nombre: string,
    valor: string | number | null,
    opciones: { mostrar?: React.ReactNode; largo?: boolean; placeholder?: string; className?: string } = {}
  ) => (
    <CampoPrioritario
      id={ficha.id}
      campo={nombre}
      valor={valor === null ? "" : String(valor)}
      editable={editable}
      {...opciones}
    />
  );

  /** 05.11: la línea de base se ve como se escribió; si fue un número solo, con su unidad. */
  const lineaBase = (nombre: "linea_base_total" | "linea_base_pendiente") => {
    const texto = ficha[`${nombre}_texto`];
    const numero = ficha[nombre];
    return campo(nombre, texto ?? numero, { mostrar: texto ?? conUnidad(numero), placeholder: "Opcional" });
  };

  return (
    <div className="hoja space-y-6 max-w-4xl">
      <div className="no-imprimir flex items-center justify-between gap-3">
        <BackButton fallback={volver} />
        <div className="flex items-center gap-2">
          {editable ? (
            <>
              <Link
                href={aqui}
                replace
                className="text-xs bg-primary text-white rounded-lg px-3 py-1.5 hover:opacity-90"
              >
                Ver ficha
              </Link>
              <BorrarPrioritario id={ficha.id} volverA={volver} />
            </>
          ) : (
            <>
              {puedeEditar && (
                <Link
                  href={`${aqui}?editar=1`}
                  replace
                  className="text-xs bg-primary/10 text-primary border border-primary/30 rounded-lg px-3 py-1.5 hover:bg-primary/20"
                >
                  Editar
                </Link>
              )}
              <BotonImprimir />
            </>
          )}
        </div>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-foreground">Plan Operativo Anual {ANIO_POA}</h1>
        <p className="text-sm text-muted mt-1">Ficha de proyecto prioritario · Formulación y seguimiento</p>
        {editable && (
          <p className="text-[11px] text-muted mt-2">
            Hacé clic sobre cualquier dato para completarlo. Se guarda al salir del campo. Cuando
            termines, &ldquo;Finalizar carga&rdquo; (al pie) o &ldquo;Ver ficha&rdquo; muestran cómo queda para imprimir.
          </p>
        )}
      </div>

      <Seccion numero={1} titulo="Identificación" quien={quien("Director: solo el nombre · lo demás automático")}>
        <Dato rotulo="Nombre del proyecto">{campo("nombre", ficha.nombre, { className: "font-semibold" })}</Dato>
        <Dato rotulo="Proyecto de la POA 2026 al que corresponde">
          <SelectorPrioritario
            id={ficha.id}
            campo="proyecto_id"
            valor={ficha.proyecto_id ?? ""}
            opciones={proyectos.map((p) => ({ valor: p.id, rotulo: p.nombre }))}
            mostrar={proyecto?.nombre ?? null}
            editable={editable}
            vacio="Ninguno"
          />
        </Dato>
        <Par>
          <Dato rotulo="Área responsable">{area.nombre}</Dato>
          <Dato rotulo="Proyecto prioritario">Sí</Dato>
        </Par>
        <Par>
          <Dato rotulo="Ámbito del Plan Rector">
            {eje?.ambito ?? (
              <span className="text-muted/60 italic">{editable ? "Sale del eje" : SIN_DATOS}</span>
            )}
          </Dato>
          <Dato rotulo="Eje del Plan Rector">
            {editable && eje?.origen !== "proyecto" ? (
              <SelectorPrioritario
                id={ficha.id}
                campo="plan_rector_eje_id"
                valor={ficha.plan_rector_eje_id ?? ""}
                opciones={ejes.map((e) => ({ valor: e.id, rotulo: e.rotulo, grupo: e.ambito }))}
                mostrar={eje?.eje ?? null}
                editable
                vacio="Elegir el eje del Plan Rector"
              />
            ) : (
              eje?.eje ?? <span className="text-muted/60 italic">{SIN_DATOS}</span>
            )}
          </Dato>
        </Par>
        <Dato rotulo="Horizonte estratégico">{HORIZONTE_PLAN_RECTOR}</Dato>
        {nota(
          eje?.origen === "proyecto"
            ? "Área responsable, prioridad, ámbito, eje y horizonte: automáticos en PlanIA. El ámbito y el eje salen del proyecto de la POA 2026, por su imputación al Plan Rector."
            : "Área responsable, prioridad y horizonte: automáticos en PlanIA. Sin un proyecto de la POA 2026 imputado al Plan Rector, el eje se elige acá y el ámbito sale del eje."
        )}
      </Seccion>

      <Seccion numero={2} titulo="Diagnóstico y línea de base" quien={quien("Director")}>
        <Dato rotulo="Diagnóstico">{campo("diagnostico", ficha.diagnostico, { largo: true })}</Dato>
        <Dato rotulo="Unidad de medida">
          {campo("unidad_medida", ficha.unidad_medida, { placeholder: "Ej.: calles, luminarias, árboles" })}
        </Dato>
        <Par>
          {/* 30.10: los rótulos y su explicación, con las palabras del pedido.
              05.11: aceptan texto, además de números. */}
          {/* 26.11: "debería ser ejecutada y no relevada [...] sería la
              sumatoria del histórico". Con el historial cargado se calcula
              sola; sin historial, vale lo que se haya escrito a mano. */}
          <Dato
            rotulo="Línea de base - ejecutado"
            ayuda={
              editable
                ? ejecutada
                  ? ejecutada.ultimo
                    ? "Se calcula sola: la meta es estática, así que es el último valor del historial (punto 3)."
                    : "Se calcula sola: la suma del historial de ejecución (punto 3)."
                  : "Se calcula sola con el historial de ejecución (punto 3). Mientras no esté cargado, se puede escribir acá."
                : undefined
            }
          >
            {ejecutada ? (
              <>
                {conUnidad(ejecutada.total)}
                <span className="block text-[11px] text-muted">
                  {ejecutada.ultimo ? "Último valor del historial" : "Suma del historial"}:{" "}
                  {listaAnios(ejecutada.anios)}
                </span>
              </>
            ) : (
              lineaBase("linea_base_total")
            )}
          </Dato>
          <Dato
            rotulo="Línea de base - pendiente"
            ayuda={editable ? "Cantidad total que falta ejecutar. Por ej.: 800 unidades." : undefined}
          >
            {lineaBase("linea_base_pendiente")}
            {editable && ficha.linea_base_pendiente_texto && ficha.linea_base_pendiente === null && (
              <span className="block text-[11px] text-warning mt-0.5">
                No empieza con una cantidad: el Plan Rector no puede proyectar el avance.
              </span>
            )}
          </Dato>
        </Par>
        {nota(
          <>
            Las líneas de base son opcionales: si no hay ese dato, se dejan vacías. Se pueden escribir
            con palabras; para que el Plan Rector proyecte el avance, la pendiente tiene que empezar
            con la cantidad (&ldquo;800 cuadras sin pavimentar&rdquo;).
          </>
        )}
        <Par>
          <Dato rotulo="Año de referencia">{campo("linea_base_anio", ficha.linea_base_anio, { placeholder: "Ej.: 2024" })}</Dato>
          <Dato rotulo="Fuente">{campo("linea_base_fuente", ficha.linea_base_fuente, { placeholder: "Ej.: Portal de Datos" })}</Dato>
        </Par>
        {/* 05.11: "Agregar Observaciones debajo de la línea de base". */}
        <Dato rotulo="Observaciones">
          {campo("linea_base_observaciones", ficha.linea_base_observaciones, { largo: true, placeholder: "Opcional" })}
        </Dato>
      </Seccion>

      <Seccion numero={3} titulo="Historial de ejecución" quien={quien("Director · Portal de Datos, si existen esos datos")}>
        {/* 12.11: "necesitamos que cada meta pueda vincularse con un histórico", y
            "los proyectos pueden tener más de una meta [...] ¿cómo resolveríamos el
            tema de la vista del historial?". Una tabla por meta, en el orden del punto 4. */}
        {ficha.metas.length === 0 && (
          <p className="text-xs text-muted italic">
            {editable ? "Agregá una meta en el punto 4 para cargar su historial." : SIN_DATOS}
          </p>
        )}
        {/* 26.11: "varios indicadores, ¿cómo se carga el histórico?". Una tabla
            por meta con un año por columna: la fila de la meta y, si tiene más
            de un indicador, una fila por indicador. */}
        {ficha.metas.map((m, i) => {
          const u = unidadDeMeta(ficha, m);
          // 13.11: "las metas del historial de ejecución deberían tener también su indicador".
          const nombrados = m.indicadores.filter((ind) => ind.texto.trim());
          const rotuloMeta =
            nombrados.length === 1 ? nombrados[0].texto : nombrados.length > 1 ? "Total de la meta" : "Ejecutado";
          type Fila = {
            clave: string;
            /** La fila de un indicador; sin esto, la de la meta. */
            indicadorId?: string;
            /** 02.12: el indicador cuyo nombre se edita en esta fila. */
            nombreDe?: string;
            rotulo: string;
            historial: FilaHistorial[];
            estatico: boolean;
          };
          const todas: Fila[] = [
            {
              clave: m.id,
              // Con un solo indicador, la fila de la meta lleva su nombre, y se edita ahí.
              nombreDe: nombrados.length === 1 ? nombrados[0].id : undefined,
              rotulo: rotuloMeta,
              historial: m.historial,
              estatico: m.estatico,
            },
            ...(nombrados.length > 1
              ? nombrados.map((ind) => ({
                  clave: ind.id,
                  indicadorId: ind.id,
                  nombreDe: ind.id,
                  rotulo: ind.texto,
                  historial: ind.historial,
                  estatico: ind.estatico,
                }))
              : []),
          ];
          // En la vista final, el indicador que no tiene nada cargado no sale.
          const filas = todas.filter((f) => editable || !f.indicadorId || f.historial.some((h) => h.valor !== null));
          // 04.11: 2023 es opcional; en la vista final sale solo si se cargó.
          const con2023 =
            editable ||
            filas.some((f) => f.historial.some((h) => ANIOS_ANTECEDENTE.includes(h.anio) && h.valor !== null));
          const anios = [...(con2023 ? ANIOS_ANTECEDENTE : []), ...ANIOS_HISTORIAL];
          return (
            <div key={m.id} className="space-y-1">
              {ficha.metas.length > 1 && (
                <p className="text-[11px] text-primary uppercase tracking-wider">
                  Meta {i + 1}
                  {m.valor !== null && <span className="normal-case"> · {conUnidad(m.valor, u)}</span>}
                  {m.descripcion && (
                    <span className="normal-case text-muted"> · {m.descripcion.split("\n")[0]}</span>
                  )}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[11px] text-muted uppercase tracking-wider border-b border-border">
                      <th className="text-left font-normal py-1.5">
                        {nombrados.length > 1 ? "Indicador" : "Ejecutado por año"}
                      </th>
                      {anios.map((a) => (
                        <th key={a} className="text-right font-normal py-1.5 pl-2">
                          {a}
                          {ANIOS_ANTECEDENTE.includes(a) && (
                            <span className="block text-[9px] normal-case tracking-normal">
                              {editable ? "antecedente, opcional" : "antecedente"}
                            </span>
                          )}
                        </th>
                      ))}
                      <th className="text-right font-normal py-1.5 pl-2">
                        Acumulado
                        <span className="block text-[9px] normal-case tracking-normal">
                          {ANIOS_HISTORIAL[0]} a {ANIOS_HISTORIAL[ANIOS_HISTORIAL.length - 1]}
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => {
                      const acumulado = acumuladoHistorial(f.historial, f.estatico);
                      const unidadFila = !f.indicadorId && u ? ` (${u})` : "";
                      return (
                        <tr key={f.clave} className="border-b border-border/50">
                          <td className={`py-1.5 pr-2 ${f.indicadorId ? "pl-3 text-foreground/90" : "font-semibold"}`}>
                            {/* 02.12: "poder editar y/o eliminar los nombres de los
                                indicadores", también desde el historial. */}
                            {editable && f.nombreDe ? (
                              <span className="flex items-start gap-1.5">
                                <span className="flex-1 min-w-0">
                                  <CampoPrioritario
                                    id={ficha.id}
                                    campo="indicador"
                                    valor={f.rotulo}
                                    placeholder="Nombre del indicador"
                                    editable
                                    accion={editarIndicadorPrioritario.bind(null, ficha.id, m.id, f.nombreDe)}
                                  />
                                  {unidadFila}
                                </span>
                                <BotonAccion
                                  accion={borrarIndicadorPrioritario.bind(null, ficha.id, m.id, f.nombreDe)}
                                  texto="✕"
                                  confirmar={`¿Borrar el indicador "${f.rotulo}" y su historial?`}
                                  peligro
                                />
                              </span>
                            ) : (
                              <>
                                {f.rotulo}
                                {unidadFila}
                              </>
                            )}
                          </td>
                          {anios.map((a) => (
                            <td key={a} className="py-1.5 pl-2 text-right whitespace-nowrap">
                              <CeldaHistorial
                                id={ficha.id}
                                metaId={m.id}
                                indicadorId={f.indicadorId}
                                anio={a}
                                valor={f.historial.find((h) => h.anio === a)?.valor ?? null}
                                editable={editable}
                              />
                            </td>
                          ))}
                          <td className="py-1.5 pl-2 text-right text-muted whitespace-nowrap">
                            {acumulado.valor === null ? "—" : numeroArg(acumulado.valor)}
                            {f.estatico && (
                              <span className="block text-[9px] text-muted/80">
                                {acumulado.anio ? `estático · valor ${acumulado.anio}` : "estático, no suma"}
                              </span>
                            )}
                            {editable && (
                              <span className="block mt-0.5">
                                <BotonAccion
                                  accion={cambiarEstaticoPrioritario.bind(
                                    null,
                                    ficha.id,
                                    m.id,
                                    f.indicadorId ?? null,
                                    !f.estatico
                                  )}
                                  texto={f.estatico ? "Volver a sumar" : "Es estático"}
                                />
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
        {ficha.metas.length > 1 &&
          nota("Cada meta lleva su historial. El de la primera es el que usa el Plan Rector para proyectar el avance.")}
        {ficha.metas.some((m) => m.indicadores.filter((ind) => ind.texto.trim()).length > 1) &&
          nota(
            "Con varios indicadores, cada uno tiene su fila. La fila de la meta es la que suma a la línea de base y la que usa el Plan Rector."
          )}
        {nota(
          <>
            &ldquo;Es estático&rdquo; es para los indicadores que miden cuánto hay y no cuánto se hizo
            en el año (por ejemplo, puntos fijos instalados): no se suman, y el acumulado es el último
            valor cargado. Si la fila de la meta es estática, la línea de base y el Plan Rector usan
            también ese último valor.
          </>
        )}
        {nota(
          <>
            Si no hay registros históricos, se informa &ldquo;s/d&rdquo; (sin datos disponibles); no
            equivale a cero. 2023 es anterior a la gestión: se puede cargar como antecedente. No suma
            al acumulado de la gestión ni a la proyección del Plan Rector, pero sí a la línea de base
            ejecutada (punto 2).
          </>
        )}
        {!editable && <p className="text-[11px] text-muted">s/d: sin datos disponibles.</p>}
      </Seccion>

      <Seccion numero={4} titulo={`Meta anual POA ${ANIO_POA}`} quien={quien("Director")}>
        {/* 04.11: "se debe poder cargar más de un indicador x meta y más de una
            meta x proyecto". La primera es la que proyecta el Plan Rector. */}
        {ficha.metas.length === 0 && (
          <p className="text-xs text-muted italic">{editable ? "Todavía no hay metas cargadas." : SIN_DATOS}</p>
        )}
        {ficha.metas.map((m, i) => {
          // En la vista final no salen los renglones de indicador que quedaron vacíos.
          const indicadores = editable
            ? m.indicadores
            : m.indicadores.filter((ind) => ind.texto.trim() || ind.total !== null);
          const totales = m.indicadores.filter((ind) => ind.total !== null);
          const suma = totales.reduce((s, ind) => s + (ind.total ?? 0), 0);
          const u = unidadDeMeta(ficha, m);
          return (
            <div key={m.id} className="rounded-lg border border-primary/40 bg-primary/5 p-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-primary uppercase tracking-wider">
                  {ficha.metas.length > 1 ? `Meta ${i + 1} · ` : ""}Meta comprometida para el año
                </p>
                {editable && (
                  <BotonAccion
                    accion={borrarMetaPrioritario.bind(null, ficha.id, m.id)}
                    texto="Borrar meta"
                    confirmar="¿Borrar esta meta y sus indicadores?"
                    peligro
                  />
                )}
              </div>
              <p className={m.valor === null && !editable ? "text-sm" : "text-3xl font-bold text-foreground"}>
                <CampoPrioritario
                  id={ficha.id}
                  campo="valor"
                  valor={m.valor === null ? "" : String(m.valor)}
                  mostrar={conUnidad(m.valor, u)}
                  placeholder="Completar la meta"
                  editable={editable}
                  accion={editarMetaPrioritario.bind(null, ficha.id, m.id, "valor")}
                />
              </p>
              {/* 26.11: "que la unidad de medida de la línea de base no condicione el
                  nombre de la meta 2027 [...] debería decir 10 decrementadores". */}
              {editable && (
                <Dato rotulo="Unidad de medida de la meta">
                  <CampoPrioritario
                    id={ficha.id}
                    campo="unidad"
                    valor={m.unidad ?? ""}
                    placeholder={unidad ? `Igual a la línea de base: ${unidad}` : "Ej.: decrementadores"}
                    editable
                    accion={editarMetaPrioritario.bind(null, ficha.id, m.id, "unidad")}
                  />
                </Dato>
              )}
              <Dato rotulo="Descripción de la meta">
                <CampoPrioritario
                  id={ficha.id}
                  campo="descripcion"
                  valor={m.descripcion ?? ""}
                  placeholder="Opcional"
                  largo
                  editable={editable}
                  accion={editarMetaPrioritario.bind(null, ficha.id, m.id, "descripcion")}
                />
              </Dato>
              <div>
                {/* 05.11: "nos tiene que dejar dividir la meta en totales x
                    indicador. Ahora solo deja poner el nombre del indicador". */}
                <div className="flex items-center justify-between gap-3 text-[11px] text-muted uppercase tracking-wider">
                  <span>{indicadores.length > 1 ? "Indicadores" : "Indicador"}</span>
                  {indicadores.length > 0 && <span className={editable ? "mr-8" : ""}>Total planificado</span>}
                </div>
                {indicadores.length === 0 && !editable && (
                  <p className="text-sm text-muted/60 italic mt-0.5">{SIN_DATOS}</p>
                )}
                <ul className="space-y-1 mt-0.5">
                  {indicadores.map((ind) => (
                    <li key={ind.id} className="flex items-start gap-2 text-sm text-foreground/90">
                      <span className="text-muted/60 mt-0.5">•</span>
                      <span className="flex-1 min-w-0">
                        <CampoPrioritario
                          id={ficha.id}
                          campo="indicador"
                          valor={ind.texto}
                          placeholder={`Ej.: cantidad de calles pavimentadas durante ${ANIO_POA}`}
                          editable={editable}
                          accion={editarIndicadorPrioritario.bind(null, ficha.id, m.id, ind.id)}
                        />
                      </span>
                      <span className="shrink-0 w-36 text-right">
                        <CampoPrioritario
                          id={ficha.id}
                          campo="total"
                          valor={ind.total === null ? "" : String(ind.total)}
                          mostrar={conUnidad(ind.total, u)}
                          placeholder="Sin total"
                          editable={editable}
                          accion={editarTotalIndicadorPrioritario.bind(null, ficha.id, m.id, ind.id)}
                        />
                      </span>
                      {editable && (
                        <BotonAccion
                          accion={borrarIndicadorPrioritario.bind(null, ficha.id, m.id, ind.id)}
                          texto="✕"
                          peligro
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {totales.length > 1 && (
                  <p className="text-xs text-muted mt-1.5 text-right">
                    Suma de los indicadores: <span className="text-foreground font-semibold">{conUnidad(suma, u)}</span>
                    {editable && m.valor !== null && suma !== m.valor && (
                      <span className="text-warning"> · no coincide con la meta ({conUnidad(m.valor, u)})</span>
                    )}
                  </p>
                )}
                {editable && (
                  <div className="mt-1.5">
                    <BotonAccion
                      accion={agregarIndicadorPrioritario.bind(null, ficha.id, m.id)}
                      texto="+ Agregar indicador"
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {editable && (
          <div>
            <BotonAccion
              accion={agregarMetaPrioritario.bind(null, ficha.id)}
              texto={ficha.metas.length > 0 ? "+ Agregar otra meta" : "+ Agregar una meta"}
            />
          </div>
        )}
        {ficha.metas.length > 1 &&
          nota("La primera meta es la que usa el Plan Rector para proyectar el avance del proyecto.")}
        {editable &&
          nota(
            "Cada meta usa la unidad de medida de la línea de base, salvo que se le ponga otra (por ejemplo, si no tiene línea de base). Cada indicador puede llevar su total planificado para el año, en la unidad de la meta; si la meta se divide entre los indicadores, la suma tiene que dar la meta."
          )}
        <div className="flex items-start gap-4 rounded-lg bg-background/50 p-3">
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-[11px] text-muted uppercase tracking-wider">Detalle territorial de la meta</p>
            {editable && <p className="text-xs text-muted">Listado o mapa de lo alcanzado por la intervención.</p>}
            <div className="text-sm break-all">
              {campo("enlace_territorial", ficha.enlace_territorial, {
                placeholder: "Pegar el enlace al listado o mapa",
                mostrar: ficha.enlace_territorial,
              })}
            </div>
            {esEnlaceWeb(ficha.enlace_territorial) && (
              <a
                href={ficha.enlace_territorial!}
                target="_blank"
                rel="noopener noreferrer"
                className="no-imprimir text-xs text-primary hover:underline"
              >
                Abrir enlace ↗
              </a>
            )}
          </div>
          {(qr || editable) && (
            <div className="shrink-0 text-center">
              {qr ? (
                <div
                  className="w-28 h-28 bg-white rounded p-1"
                  // El SVG lo arma la librería del QR a partir del enlace: no lleva texto del usuario.
                  dangerouslySetInnerHTML={{ __html: qr }}
                />
              ) : (
                <div className="w-28 h-28 rounded border border-dashed border-border flex items-center justify-center">
                  <span className="text-[11px] text-muted px-2">El QR sale del enlace</span>
                </div>
              )}
            </div>
          )}
        </div>
        {nota("El QR se genera a partir del enlace. Campo opcional, para metas con detalle territorial.")}
      </Seccion>

      <Seccion numero={5} titulo="Presupuesto" quien={quien("Director")}>
        <Par>
          <Dato rotulo="Presupuesto total del área">
            {campo("presupuesto_area", ficha.presupuesto_area, { mostrar: pesos(ficha.presupuesto_area) })}
          </Dato>
          <Dato rotulo="Presupuesto del proyecto">
            {campo("presupuesto_proyecto", ficha.presupuesto_proyecto, {
              mostrar: pesos(ficha.presupuesto_proyecto),
            })}
          </Dato>
        </Par>
      </Seccion>

      <Seccion numero={6} titulo="Seguimiento y evolución" quien={quien("Director")}>
        <Dato rotulo="Periodicidad de seguimiento">
          <SelectorPrioritario
            id={ficha.id}
            campo="periodicidad"
            valor={ficha.periodicidad ?? ""}
            opciones={PERIODICIDADES.map((p) => ({ valor: p, rotulo: p }))}
            mostrar={ficha.periodicidad}
            editable={editable}
            vacio="Completar por el director"
          />
        </Dato>
        <Dato rotulo="Justificación técnica">
          {campo("justificacion_tecnica", ficha.justificacion_tecnica, { largo: true })}
        </Dato>
      </Seccion>

      {/* 16.11: "agregar un botón finalizar en la carga de proyectos prioritarios.
          Abajo, supongo, para seguir el recorrido del ojo en la carga." Todo ya
          quedó guardado campo por campo: lleva a la ficha completa. */}
      {editable && (
        <div className="no-imprimir flex flex-col items-end gap-1 border-t border-border pt-4">
          <Link
            href={aqui}
            replace
            className="text-sm font-semibold bg-primary text-white rounded-lg px-5 py-2.5 hover:opacity-90"
          >
            Finalizar carga
          </Link>
          <p className="text-[11px] text-muted">Lo cargado ya está guardado. Te muestra la ficha completa.</p>
        </div>
      )}
    </div>
  );
}

function Seccion({
  numero,
  titulo,
  quien,
  children,
}: {
  numero: number;
  titulo: string;
  quien?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface overflow-hidden break-inside-avoid">
      <div className="flex items-center justify-between gap-3 bg-primary/10 px-4 py-2.5">
        <h2 className="text-sm font-bold text-foreground">
          {numero}. {titulo}
        </h2>
        {quien && <span className="text-[10px] text-primary uppercase tracking-wider text-right">{quien}</span>}
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </section>
  );
}

function Par({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>;
}

function Dato({ rotulo, ayuda, children }: { rotulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] text-muted uppercase tracking-wider">{rotulo}</p>
      {ayuda && <p className="text-[11px] text-muted/80">{ayuda}</p>}
      <div className="text-sm text-foreground/90 mt-0.5">{children}</div>
    </div>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-muted italic">{children}</p>;
}
