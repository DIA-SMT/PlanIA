import Link from "next/link";
import { getPerfilActual, requirePoa2027 } from "@/lib/auth";
import {
  getPoaDelArea,
  getObservaciones,
  getResumenPoaParaPlanificacion,
  ANIO_POA,
} from "@/lib/poa-2027";
import { TraerTodasBoton } from "@/components/poa2027/traer-todas-boton";
import { TablaAreasPoa } from "@/components/poa2027/tabla-areas";
import { TarjetasPoa } from "@/components/poa2027/tarjetas-poa";
import { BotonInstructivo } from "@/components/poa2027/instructivo";
import { EnviarPoa } from "@/components/poa2027/circuito-acciones";
import { fichasPrioritarias, getAreasPrioritariosACargo } from "@/lib/proyectos-prioritarios";
import { getUnidades } from "@/lib/queries";
import { subtreeDeVarias, perfilVeTodo } from "@/lib/utils";

export const revalidate = 0;

/**
 * POA 2027 — el documento, editable, en la pantalla principal.
 *
 * 28.09: "en esta pantalla me gustaría que aparezca ya el pdf editable". Antes
 * acá había tres tarjetas y el documento estaba a un clic de distancia, en
 * /poa-2027/exportar. Ahora la pantalla ES la POA: arriba las acciones, abajo el
 * documento con lo propio y lo que mandaron las áreas de abajo.
 *
 * El circuito —quién envió y quién no, y las observaciones— tampoco está en un
 * bloque aparte: cada área lo dice en su encabezado dentro del documento, y las
 * observaciones cuelgan de la ficha que observan.
 */
export default async function Poa2027Page() {
  await requirePoa2027(); // 18.12: solo para quien ve todo
  const perfil = await getPerfilActual();

  const puedeCargar =
    perfil?.rol === "director" ||
    perfil?.rol === "subsecretario" ||
    perfil?.rol === "secretario" ||
    perfil?.rol === "coordinador" ||
    perfil?.rol === "admin_funcional";

  let circuito: Awaited<ReturnType<typeof getPoaDelArea>> | null = null;
  let observaciones: Awaited<ReturnType<typeof getObservaciones>> = [];
  let prioritarias = new Set<string>();
  let error: string | null = null;

  if (perfil?.unidad_id) {
    try {
      circuito = await getPoaDelArea(perfil.unidad_id);
      const fichas = [...(circuito.propia?.fichas ?? []), ...circuito.recibidas.flatMap((r) => r.fichas)];
      [observaciones, prioritarias] = await Promise.all([
        getObservaciones(fichas.map((f) => f.id)),
        fichasPrioritarias(fichas),
      ]);
    } catch (e) {
      // La migración 053 puede no estar aplicada: el código se despliega solo.
      error = e instanceof Error ? e.message : String(e);
    }
  }

  // 05.10: Planificación Estratégica no tiene área, así que acá no veía nada y
  // el cartel le pedía que le escribiera a Planificación Estratégica. Ahora ve
  // todas las áreas, y desde acá puede traer los proyectos del 2026 de las que
  // todavía no lo hicieron: "la idea es que ustedes carguen y nosotros editamos".
  const esPlanificacion = perfil?.rol === "admin_funcional";
  // 16.12: "podrían ponernos la posibilidad de imprimir toda la POA?". Quien ve
  // todo imprime todas las secretarías juntas o la que elija, sin entrar con
  // el usuario de cada secretario.
  const veTodo = perfilVeTodo(perfil);
  let resumen: Awaited<ReturnType<typeof getResumenPoaParaPlanificacion>> | null = null;
  if (esPlanificacion) {
    try {
      resumen = await getResumenPoaParaPlanificacion();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  // 28.10: el botón de Proyectos prioritarios, solo para las áreas de la lista.
  // 03.11: también si alguna de las áreas que el perfil carga está en la lista
  // (una secretaría con direcciones prioritarias, aunque ella no lo sea).
  const conPrioritarios =
    puedeCargar && perfil?.unidad_id
      ? (await getAreasPrioritariosACargo(perfil)).length > 0
      : false;

  // 03.11: "los secretarios (de todas las direcciones) [...] deben poder
  // cargar proyectos en la POA 2027". Las áreas de abajo que el perfil puede
  // cargar, para entrar a editar la POA de cada una.
  //
  // 27.11: también las otras áreas a cargo del perfil (migración 066), como el
  // director del COMM, que tiene además la PPC, con lo que cuelga de ellas.
  const extras = (perfil?.unidades_extra ?? []).filter((id) => id !== perfil?.unidad_id);
  const areasExtra =
    puedeCargar && !esPlanificacion && extras.length > 0
      ? subtreeDeVarias(await getUnidades(), extras).map((u) => ({ id: u.id, nombre: u.nombre_corto ?? u.nombre }))
      : [];
  const areasACargo = [
    ...(puedeCargar && perfil?.unidad_id && !esPlanificacion && circuito ? circuito.areasDeAbajo : []),
    ...areasExtra,
  ].filter((a, i, todas) => todas.findIndex((b) => b.id === a.id) === i);

  const propia = circuito?.propia;
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="no-imprimir space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">POA {ANIO_POA}</h1>
            <p className="text-sm text-muted mt-1">
              {puedeCargar
                ? "Los proyectos de tu POA y los de las áreas que dependen de la tuya. Abrí uno para leerlo entero; en los tuyos, hacé clic sobre el texto para corregirlo acá mismo."
                : "La Planificación Operativa Anual 2027, armada con las fichas PRISMA de cada área."}
            </p>
          </div>
          {/* 16.11: el instructivo, antes de comenzar la carga. */}
          {(puedeCargar || esPlanificacion) && <BotonInstructivo guia="poa" />}
        </div>

        {puedeCargar && perfil?.unidad_id && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/poa-2027/mis-fichas"
              className="text-sm bg-primary/10 text-primary border border-primary/30 rounded-lg px-4 py-2 hover:bg-primary/20"
            >
              Editar mi POA
            </Link>
            <a
              href="/api/poa-2027/exportar"
              className="text-sm border border-border rounded-lg px-4 py-2 hover:bg-surface-hover"
            >
              Descargar Word
            </a>
            {!veTodo && (
              <Link
                href="/poa-2027/imprimir"
                className="text-sm border border-border rounded-lg px-4 py-2 hover:bg-surface-hover"
              >
                Imprimir
              </Link>
            )}
            {conPrioritarios && (
              <Link
                href="/poa-2027/prioritarios"
                className="text-sm font-semibold bg-primary/10 text-primary border border-primary/30 rounded-lg px-4 py-2 hover:bg-primary/20"
              >
                Proyectos prioritarios
              </Link>
            )}
          </div>
        )}

        {areasACargo.length > 0 && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
            <p className="text-xs font-semibold text-foreground">Editar la POA de un área a tu cargo</p>
            <div className="flex flex-wrap gap-2">
              {areasACargo.map((a) => (
                <Link
                  key={a.id}
                  href={`/poa-2027/mis-fichas?unidad=${a.id}`}
                  className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover hover:text-primary"
                >
                  {a.nombre}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* 30.10: Planificación no tiene área, así que no le salía el botón de arriba. */}
        {(esPlanificacion || veTodo) && (
          <div className="flex flex-wrap items-center gap-2">
            {esPlanificacion && (
              <Link
                href="/poa-2027/prioritarios"
                className="text-sm font-semibold bg-primary/10 text-primary border border-primary/30 rounded-lg px-4 py-2 hover:bg-primary/20"
              >
                Proyectos prioritarios
              </Link>
            )}
            {veTodo && (
              <Link
                href="/poa-2027/imprimir"
                className="text-sm border border-border rounded-lg px-4 py-2 hover:bg-surface-hover"
              >
                Imprimir toda la POA
              </Link>
            )}
          </div>
        )}

        {propia && (
          <div className="rounded-xl border border-border bg-surface p-4">
            <EnviarPoa
              unidadId={propia.id}
              destino={circuito?.destino?.nombre ?? null}
              enviado={propia.enviado}
              enviadoEl={propia.enviado_at}
              sinFichas={propia.fichas.length === 0}
            />
            {propia.tocadoDespues && (
              <p className="text-[11px] text-warning mt-2">
                Editaste alguna ficha después de enviar. Quien la recibió ve la versión nueva.
              </p>
            )}
          </div>
        )}
      </div>

      {error ? (
        <div className="no-imprimir rounded-xl border border-danger/30 bg-danger/5 p-4">
          <p className="text-sm font-semibold text-danger">No se pudo armar el documento</p>
          <p className="text-xs text-muted mt-1 font-mono break-all">{error}</p>
          <p className="text-xs text-muted mt-2">
            Si dice que no existe la tabla, falta aplicar la migración 053.
          </p>
        </div>
      ) : esPlanificacion && resumen ? (
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-foreground">Todas las áreas</h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              {resumen.sinTraer > 0
                ? `Hay ${resumen.sinTraer} proyectos del 2026 de ${resumen.areasSinTraer} ${resumen.areasSinTraer === 1 ? "área" : "áreas"} que todavía no están en la POA ${ANIO_POA}.`
                : `Todos los proyectos del 2026 ya están en la POA ${ANIO_POA}, como fichas aceptadas o propuestas.`}{" "}
              Las propuestas no entran en el documento de un área hasta que alguien las acepta.
            </p>
          </div>
          <TraerTodasBoton sinTraer={resumen.sinTraer} areasSinTraer={resumen.areasSinTraer} />
          <TablaAreasPoa areas={resumen.areas} />
        </section>
      ) : !perfil?.unidad_id ? (
        <div className="rounded-xl border border-border bg-surface p-6 text-center">
          <p className="text-sm text-muted">
            Tu perfil no tiene un área asignada, así que no hay una POA que mostrar. Escribile a
            Planificación Estratégica.
          </p>
        </div>
      ) : (
        propia && (
          // 16.12: en cards, como Proyectos del 2026. El documento de corrido
          // quedó para Imprimir y para el Word.
          <TarjetasPoa
            propia={propia}
            recibidas={circuito?.recibidas ?? []}
            anio={ANIO_POA}
            observaciones={observaciones}
            // La secretaría no corrige la ficha de una dirección: la observa.
            puedeObservar={puedeCargar}
            prioritarias={prioritarias}
          />
        )
      )}
    </div>
  );
}
