import Link from "next/link";
import { redirect } from "next/navigation";
import { getPerfilActual, getScopeUnidades, requirePoa2027 } from "@/lib/auth";
import { getPoaDelArea, ANIO_POA, type AreaDelPoa } from "@/lib/poa-2027";
import { getUnidades } from "@/lib/queries";
import { fichasPrioritarias, unidadesConPrioritarios } from "@/lib/proyectos-prioritarios";
import { perfilVeTodo } from "@/lib/utils";
import { DocumentoPoa } from "@/components/poa2027/documento-poa";
import { BotonImprimir } from "@/components/poa2027/prioritarios-acciones";

export const revalidate = 0;

/**
 * Imprimir la POA 2027 — 16.12, Planificación: "podrían ponernos la
 * posibilidad de imprimir toda la POA? Estamos entrando con los usuarios de
 * cada secretario para imprimir", y "que se pueda imprimir todo en general o
 * elegir imprimir por secretaría o dirección específica".
 *
 * Es el mismo documento que ve cada área en /poa-2027 (getPoaDelArea +
 * DocumentoPoa): lo propio y lo que cuelga de ella, sin nada para editar.
 *   - Todas: una secretaría detrás de otra, cada una en hoja nueva.
 *   - Una secretaría (?secretaria=) o un área cualquiera (?area=), con lo suyo.
 * Quien ve todo (Planificación, la intendenta, acceso_global) elige cualquiera;
 * los demás, su área o una de las que tienen a cargo.
 */
export default async function ImprimirPoaPage({
  searchParams,
}: {
  searchParams: Promise<{ secretaria?: string; area?: string }>;
}) {
  await requirePoa2027(); // 18.12: solo para quien ve todo
  const perfil = await getPerfilActual();
  if (!perfil) redirect("/login");
  const params = await searchParams;

  const unidades = await getUnidades();
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const nombre = (u: { nombre: string; nombre_corto: string | null }) => u.nombre_corto ?? u.nombre;

  const veTodo = perfilVeTodo(perfil);
  const alcance = veTodo ? null : new Set(await getScopeUnidades(perfil));
  const permitida = (id: string) => (alcance ? alcance.has(id) : porId.has(id));

  const secretarias = veTodo ? unidades.filter((u) => u.nivel === 0) : [];
  const area = params.area && permitida(params.area) ? porId.get(params.area) ?? null : null;
  const raizDe = (id: string) => {
    let u = porId.get(id);
    while (u?.parent_id && porId.has(u.parent_id)) u = porId.get(u.parent_id);
    return u?.id ?? null;
  };
  const secretaria = veTodo
    ? secretarias.find((s) => s.id === (params.secretaria ?? (area ? raizDe(area.id) : null))) ?? null
    : null;

  // Las áreas para elegir: las de la secretaría elegida, o las que el perfil
  // tiene a cargo. En el orden del organigrama —cada dirección debajo de su
  // subsecretaría— y con sangría por nivel.
  const hijos = new Map<string, typeof unidades>();
  for (const u of unidades) {
    if (!u.parent_id) continue;
    hijos.set(u.parent_id, [...(hijos.get(u.parent_id) ?? []), u]);
  }
  const debajoDe = (id: string): typeof unidades =>
    (hijos.get(id) ?? []).flatMap((u) => [u, ...debajoDe(u.id)]);
  const raiz = veTodo ? secretaria?.id ?? null : perfil.unidad_id;
  const opciones = raiz ? debajoDe(raiz).filter((u) => permitida(u.id)) : [];

  const ids = area
    ? [area.id]
    : veTodo
      ? secretaria
        ? [secretaria.id]
        : secretarias.map((s) => s.id)
      : perfil.unidad_id
        ? [perfil.unidad_id]
        : [];
  const todas = veTodo && !area && !secretaria;

  const conAlgo = (a: AreaDelPoa) =>
    a.fichas.length > 0 || a.introducciones.length > 0 || a.ideas.length > 0;
  const documentos = (await Promise.all(ids.map((id) => getPoaDelArea(id))))
    .filter((d): d is typeof d & { propia: AreaDelPoa } => d.propia !== null)
    .filter((d) => [d.propia, ...d.recibidas].some(conAlgo));

  const [prioritarias, conPrioritarios] = await Promise.all([
    fichasPrioritarias(documentos.flatMap((d) => [d.propia, ...d.recibidas]).flatMap((a) => a.fichas)),
    unidadesConPrioritarios(),
  ]);

  const sinNada = todas ? secretarias.filter((s) => !documentos.some((d) => d.propia.id === s.id)) : [];
  const elegidaId = area?.id ?? secretaria?.id ?? null;
  const word = elegidaId
    ? `/api/poa-2027/exportar?unidad=${elegidaId}`
    : todas
      ? "/api/poa-2027/exportar?todas=1"
      : "/api/poa-2027/exportar";
  const proyectos = documentos.reduce(
    (s, d) => s + [d.propia, ...d.recibidas].reduce((t, a) => t + a.fichas.length, 0),
    0
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="no-imprimir space-y-4">
        <div>
          <Link href="/poa-2027" className="text-xs text-muted hover:text-primary">
            ← POA {ANIO_POA}
          </Link>
          <h1 className="text-2xl font-bold text-foreground mt-1">Imprimir la POA {ANIO_POA}</h1>
          <p className="text-sm text-muted mt-1">
            {veTodo
              ? "Toda la POA, una secretaría detrás de otra y cada una en hoja nueva, o la de una secretaría o un área. Cada una sale como la ve quien la arma: lo suyo y lo de las áreas que dependen de ella."
              : "La POA de tu área, o la de un área a tu cargo, como se va a enviar."}{" "}
            Al imprimir, elegí &quot;Guardar como PDF&quot; si la querés en un archivo.
          </p>
        </div>

        {veTodo && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-foreground">Secretaría</p>
            <div className="flex flex-wrap gap-2">
              <Chip href="/poa-2027/imprimir" activo={todas}>
                Toda la POA
              </Chip>
              {secretarias.map((s) => (
                <Chip
                  key={s.id}
                  href={`/poa-2027/imprimir?secretaria=${s.id}`}
                  activo={secretaria?.id === s.id && !area}
                >
                  {nombre(s)}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {opciones.length > 0 && (
          // Un formulario común: elegir y "Ver". Son hasta 28 áreas en una
          // secretaría, demasiadas para botones.
          <form method="get" className="flex flex-wrap items-center gap-2">
            {secretaria && <input type="hidden" name="secretaria" value={secretaria.id} />}
            <label htmlFor="area" className="text-xs font-semibold text-foreground">
              {veTodo ? `Un área de ${nombre(secretaria!)}` : "Un área a tu cargo"}
            </label>
            <select
              id="area"
              name="area"
              defaultValue={area?.id ?? ""}
              className="text-xs bg-surface border border-border rounded-lg px-2 py-1.5 max-w-full"
            >
              <option value="">{veTodo ? "Toda la secretaría" : "Toda mi POA"}</option>
              {opciones.map((u) => (
                <option key={u.id} value={u.id}>
                  {"  ".repeat(Math.max(0, u.nivel - 1))}
                  {nombre(u)}
                </option>
              ))}
            </select>
            <button type="submit" className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover">
              Ver
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <BotonImprimir />
          <a href={word} className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover">
            Descargar Word
          </a>
          <span className="text-xs text-muted">
            {area ? nombre(area) : secretaria ? nombre(secretaria) : todas ? "Toda la POA" : "Tu POA"} ·{" "}
            {proyectos} {proyectos === 1 ? "proyecto" : "proyectos"}
          </span>
        </div>

        {sinNada.length > 0 && (
          <p className="text-[11px] text-muted">
            Todavía sin nada cargado, no salen: {sinNada.map(nombre).join(", ")}.
          </p>
        )}
      </div>

      {documentos.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-6 text-center">
          <p className="text-sm text-muted">
            {ids.length === 0
              ? "Tu perfil no tiene un área asignada, así que no hay una POA para imprimir."
              : "Todavía no hay nada cargado para imprimir."}
          </p>
        </div>
      ) : (
        documentos.map((d, i) => (
          <div key={d.propia.id} className={i > 0 ? "rompe-pagina pt-8 print:pt-0" : ""}>
            <DocumentoPoa
              propia={d.propia}
              recibidas={d.recibidas}
              anio={ANIO_POA}
              prioritarias={prioritarias}
              conPrioritarios={conPrioritarios}
              soloLectura
            />
          </div>
        ))
      )}
    </div>
  );
}

function Chip({ href, activo, children }: { href: string; activo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`text-xs rounded-lg px-3 py-1.5 border ${
        activo
          ? "bg-primary/10 text-primary border-primary/30 font-semibold"
          : "border-border hover:bg-surface-hover hover:text-primary"
      }`}
    >
      {children}
    </Link>
  );
}
