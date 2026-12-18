import { NextResponse, type NextRequest } from "next/server";
import { getPerfilActual, getScopeUnidades } from "@/lib/auth";
import { getPoaDelArea, PARRAFOS_POA, ANIO_POA, type AreaDelPoa, type TextoPoa } from "@/lib/poa-2027";
import { textoParaLeer, formaDelCampo, type FormaTexto } from "@/lib/items-texto";
import { unidadesDelPerfil, perfilVeTodo } from "@/lib/utils";
import { getUnidades } from "@/lib/queries";
import { unidadesConPrioritarios } from "@/lib/proyectos-prioritarios";

export const dynamic = "force-dynamic";

function esc(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

/**
 * Un párrafo del documento, con su rótulo y sus ítems como lista de Word —
 * 05.10.
 *
 * Es la misma regla que la pantalla (partirEnItems): el documento que se baja
 * tiene que verse igual que el que se edita. Word dibuja un <ul> como lista con
 * viñetas, así que en el archivo los ítems también quedan uno debajo del otro y
 * no "todo de corrido". El rótulo va en el mismo renglón que la introducción de
 * la lista, como en el libro.
 */
function parrafo(rotulo: string | null, valor: string | null | undefined, forma?: FormaTexto): string {
  if (!valor?.trim()) return "";
  // Los ítems y las mayúsculas según el campo, igual que en pantalla (16.12).
  const p = textoParaLeer(valor, forma);
  const r = rotulo ? `<b>${esc(rotulo)}:</b> ` : "";
  if (p.items.length === 0) return `<p style="margin:0 0 6px 0;">${r}${esc(p.intro)}</p>`;
  const intro = r || p.intro ? `<p style="margin:0 0 4px 0;">${r}${esc(p.intro)}</p>` : "";
  // Los ítems seguidos van en una lista; un subtítulo (17.12) corta la lista y
  // va en negrita, sin viñeta.
  let html = intro;
  let lista = "";
  const cerrar = () => {
    if (lista) html += `<ul style="margin:0 0 6px 18px;padding:0;">${lista}</ul>`;
    lista = "";
  };
  for (const i of p.items) {
    if (i.vineta) {
      lista += `<li style="margin-bottom:4px;">${esc(i.texto)}</li>`;
      continue;
    }
    cerrar();
    html += `<p style="margin:4px 0 4px 0;"><b>${esc(i.negrita)}</b>${i.texto ? ` ${esc(i.texto)}` : ""}</p>`;
  }
  cerrar();
  return html;
}

const conTexto = (t: TextoPoa) => !!(t.titulo?.trim() || t.texto?.trim());

/** Un área del documento: introducciones, proyectos y banco de ideas (08.10). */
function bloque(area: AreaDelPoa, conPrioritarios: Set<string>): string {
  const intros = area.introducciones
    .filter(conTexto)
    .map(
      (t) =>
        (t.titulo?.trim() ? `<h3 style="font-size:12pt;margin:12px 0 4px 0;">${esc(t.titulo)}</h3>` : "") +
        parrafo(null, t.texto)
    )
    .join("");

  // Solo el nombre, sin "Proyecto N:" (15.12, Planificación).
  const proyectos = area.fichas
    .map(
      (f) =>
        `<h3 style="font-size:12pt;margin:14px 0 4px 0;">${esc(f.programa)}</h3>` +
        PARRAFOS_POA.map((p) => parrafo(p.rotulo, f[p.campo], formaDelCampo(p.campo))).join("")
    )
    .join("");

  const ideas = area.ideas.filter(conTexto);
  const banco =
    ideas.length === 0
      ? ""
      : `<h3 style="font-size:12pt;margin:18px 0 4px 0;">Banco de ideas</h3>` +
        ideas
          .map(
            (t) =>
              `<h4 style="font-size:11pt;margin:10px 0 4px 0;">Proyecto: ${esc(t.titulo)}</h4>` +
              parrafo(null, t.texto)
          )
          .join("");

  // 17.12: la leyenda de los prioritarios, debajo del nombre del área.
  const leyenda = conPrioritarios.has(area.id)
    ? `<p style="margin:0 0 2px 0;"><span style="color:#d4a017;">★</span> <b>Cuenta con proyectos prioritarios.</b></p>` +
      `<p style="margin:0 0 8px 0;color:#666;">Consultar sus fichas en la sección inicial del documento.</p>`
    : "";

  return `<h2 style="font-size:14pt;color:#1f4e9c;border-bottom:1px solid #9cb3d6;margin:24px 0 8px 0;">${esc(area.nombre)}</h2>${leyenda}${intros}${proyectos}${banco}`;
}

/**
 * El POA 2027 de un área en Word.
 *
 * 08.10: arma el MISMO documento que la pantalla, con la misma función que la
 * arma (getPoaDelArea): lo del área y lo que mandaron las de abajo, solo las
 * fichas ACEPTADAS, redactado como el libro y con las introducciones y el banco
 * de ideas. Hasta hoy el Word iba por su lado: traía también las propuestas que
 * nadie había aceptado y seguía en el formato de tabla PRISMA, que la pantalla
 * dejó el 28.09 ("no son fichas, están como redactados").
 *
 * Planificación Estratégica no tiene área: pide la de cualquiera con ?unidad=.
 * Para cualquier otro rol el parámetro se ignora, como en "Editar mi POA".
 * 16.12: lo mismo para quien ve todo, y ?todas=1 baja todas las secretarías.
 */
export async function GET(req: NextRequest) {
  const perfil = await getPerfilActual();
  if (!perfil) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  // 18.12: la POA 2027 queda para quien ve todo (ver puedeVerPoa2027).
  if (!perfilVeTodo(perfil)) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });

  // 16.12: quien ve todo (Planificación, la intendenta, acceso_global) puede
  // bajar la de cualquier área, o todas las secretarías juntas con ?todas=1.
  const veTodo = perfilVeTodo(perfil);
  const todas = veTodo && req.nextUrl.searchParams.get("todas") === "1";

  const pedida = req.nextUrl.searchParams.get("unidad");
  // 27.11: quien tiene más de un área a cargo pide la otra con ?unidad=.
  // 16.12: también una de las que cuelgan de las suyas (imprimir una dirección).
  const puedePedir =
    !!pedida &&
    (veTodo ||
      unidadesDelPerfil(perfil).includes(pedida) ||
      (await getScopeUnidades(perfil)).includes(pedida));
  const unidadId = puedePedir ? pedida : perfil.unidad_id;
  if (!todas && !unidadId) {
    return NextResponse.json({ error: "Elegí un área para descargar su POA." }, { status: 400 });
  }

  const ids = todas
    ? (await getUnidades()).filter((u) => u.nivel === 0).map((u) => u.id)
    : [unidadId as string];
  const conAlgo = (a: AreaDelPoa) =>
    a.fichas.length > 0 || a.introducciones.some(conTexto) || a.ideas.some(conTexto);
  const documentos = (await Promise.all(ids.map((id) => getPoaDelArea(id))))
    .filter((d): d is typeof d & { propia: AreaDelPoa } => d.propia !== null)
    .map((d) => ({ propia: d.propia, areas: [d.propia, ...d.recibidas].filter(conAlgo) }));
  if (documentos.length === 0) return NextResponse.json({ error: "No se encontró esa área." }, { status: 404 });

  const conPrioritarios = await unidadesConPrioritarios();
  const fecha = new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
  // Cada secretaría con su portada, como en pantalla; con ?todas=1, las que
  // todavía no tienen nada no salen, y cada una arranca en hoja nueva.
  const partes = (todas ? documentos.filter((d) => d.areas.length > 0) : documentos).map((d, i) => {
    const total = d.areas.reduce((s, a) => s + a.fichas.length, 0);
    const salto = i > 0 ? `<br clear="all" style="page-break-before:always" />` : "";
    return `${salto}
  <h1 style="color:#1f4e9c;font-size:18pt;margin-bottom:2px;">PLAN OPERATIVO ANUAL ${ANIO_POA}</h1>
  <p style="font-size:13pt;font-weight:bold;margin:0;">${esc(d.propia.nombre)}</p>
  <p style="font-size:9pt;color:#666;">Municipalidad de San Miguel de Tucumán · ${total} ${total === 1 ? "proyecto" : "proyectos"} · generado el ${fecha}</p>
  <hr/>
  ${d.areas.length === 0 ? "<p>Todavía no hay nada cargado en este POA.</p>" : d.areas.map((a) => bloque(a, conPrioritarios)).join("")}`;
  });
  const titulo = todas ? "todas las secretarías" : documentos[0].propia.nombre;

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
  <meta charset="utf-8" />
  <title>POA ${ANIO_POA} — ${esc(titulo)}</title>
</head>
<body style="font-family:Arial,sans-serif;font-size:11pt;">
  ${partes.length === 0 ? "<p>Todavía no hay nada cargado en la POA.</p>" : partes.join("")}
</body>
</html>`;

  const filename = `POA${ANIO_POA}_${(todas ? "Municipalidad" : titulo || "area")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")}.doc`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "application/msword; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
