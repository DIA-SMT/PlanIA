/**
 * 500_traspaso_poa_2027.ts — 18.12, Planificación.
 *
 * "Debe hacerse el traspaso de los proyectos 2027 planificados a la herramienta
 * Proyectos, que es la que permite cargar el grado de avance de los proyectos.
 * [...] Necesitamos que los proyectos y los avances cargados de cada uno durante
 * el 2026 no se pierdan cuando se carguen los 2027."
 *
 * Arma el SQL que crea el período 2027 y pasa cada ficha ACEPTADA de la POA 2027
 * (ficha_prisma) a un proyecto de ese período, con sus metas y sus indicadores.
 * Lo de 2026 no se toca: cada proyecto cuelga de su período.
 *
 * Metas e indicadores, uno por uno — "hay proyectos que tienen muchas metas y
 * muchos indicadores, pero están todos juntos en el mismo renglón de la ficha.
 * En estos casos deberá poder cuantificarse por separado y de forma individual
 * cada una de esas metas y de esos indicadores". Se parten con la misma regla
 * con que se muestran (textoParaLeer, items-texto.ts):
 *   - cada ítem es una meta, o un indicador;
 *   - una proyección por trimestre ("Enero-marzo: 80%") no es otro indicador:
 *     va en la descripción del anterior;
 *   - lo que va debajo de una "Aclaración…" u "Observación…" no es meta: queda
 *     como nota del proyecto (metadata.notas_meta);
 *   - una introducción que termina en dos puntos ("Ejecutar las siguientes
 *     actividades:") es contexto, no una meta más.
 *
 * Cada indicador cuelga de una meta. Si son la misma cantidad, uno con uno. Si
 * no, por orden (Planificación, 18.12): el primero con la primera, el segundo
 * con la segunda, y los que sobran con la última; si sobran metas, se miden
 * solas. Una ficha con indicadores y sin meta lleva una meta con el nombre del
 * proyecto.
 *
 * Avance inicial en 0 — "todo con un avance del 0% porque la poa 2027 aún no
 * comenzó a ejecutarse": cada indicador arranca con valor actual 0 (No
 * iniciado). Un proyecto sin indicadores queda Sin datos.
 *
 * Se puede volver a correr (por ejemplo si Planificación corrige fichas antes
 * del 1 de enero): borra el traspaso anterior y lo vuelve a armar. Si algún
 * proyecto traspasado ya tiene un avance cargado, no hace nada y avisa.
 *
 * Uso:
 *   1. Exportar las fichas (json_agg de ficha_prisma 2027 aceptadas, ver
 *      SELECT_FICHAS abajo) a un archivo.
 *   2. npx tsx supabase/import/500_traspaso_poa_2027.ts fichas.json salida.sql
 *   3. Correr salida.sql con psql. Termina en COMMIT; para probar, cambiarlo
 *      por ROLLBACK.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { textoParaLeer, formaDelCampo } from "../../src/lib/items-texto";

/** Igual a ORIGEN_TRASPASO_2027 en src/lib/proyectos-prioritarios.ts. */
const ORIGEN = "poa_2027_fichas";
const ANIO = 2027;

export const SELECT_FICHAS = `select json_agg(json_build_object(
  'id', id, 'unidad_id', unidad_id, 'codigo', codigo, 'programa', programa,
  'relevancia', relevancia, 'periodo', periodo, 'hito', hito, 'ancla', ancla,
  'meta_anual', meta_anual, 'indicador', indicador,
  'proyecto_origen_id', proyecto_origen_id, 'created_at', created_at))
from ficha_prisma where anio = ${ANIO} and estado = 'aceptada' and deleted_at is null`;

interface Ficha {
  id: string;
  unidad_id: string;
  codigo: string | null;
  programa: string | null;
  relevancia: string | null;
  periodo: string | null;
  hito: string | null;
  ancla: string | null;
  meta_anual: string | null;
  indicador: string | null;
  proyecto_origen_id: string | null;
  created_at: string;
}

interface Unidad {
  nombre: string;
  detalle: string[];
}

const NOTA = /^(aclaraci[oó]n|observaci[oó]n|nota)/iu;
const PROYECCION =
  /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|[1-4]\s*[°ºer]*\s*(trim|sem)|primer|segundo|tercer|cuarto|trimestre|semestre|t[1-4]\b)[^:]{0,40}:/iu;

/** Las metas (o los indicadores) de un campo, y las notas que no son ninguna de las dos. */
export function partir(texto: string | null, campo: "meta_anual" | "indicador"): { unidades: Unidad[]; notas: string[] } {
  const r = textoParaLeer(texto, formaDelCampo(campo));
  const unidades: Unidad[] = [];
  const notas: string[] = [];
  if (r.items.length === 0) {
    if (r.intro) unidades.push({ nombre: r.intro, detalle: [] });
    return { unidades, notas };
  }
  if (r.intro && !r.intro.trim().endsWith(":")) unidades.push({ nombre: r.intro, detalle: [] });
  let enNota = false;
  for (const i of r.items) {
    if (!i.vineta) {
      enNota = NOTA.test(i.negrita);
      if (enNota) notas.push([i.negrita, i.texto].filter(Boolean).join(" "));
      continue;
    }
    if (enNota) notas.push(i.texto);
    else if (PROYECCION.test(i.texto) && unidades.length > 0) unidades[unidades.length - 1].detalle.push(i.texto);
    else unidades.push({ nombre: i.texto, detalle: [] });
  }
  return { unidades, notas };
}

/** El orden del documento de la POA 2027 (ordenDelDocumento en src/lib/poa-2027.ts). */
function orden(a: Ficha, b: Ficha): number {
  const f = a.created_at.localeCompare(b.created_at);
  if (f !== 0) return f;
  const num = (c: string | null) => {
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

const lit = (v: string | null | undefined) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);
const json = (v: unknown) => `${lit(JSON.stringify(v))}::jsonb`;
const texto = (v: string | null) => (v?.trim() ? v.trim() : null);

export function armarSql(fichas: Ficha[]): { sql: string; resumen: Record<string, number> } {
  const proyectos: string[] = [];
  const metas: string[] = [];
  const indicadores: string[] = [];
  const resumen = { proyectos: 0, metas: 0, indicadores: 0, sin_indicadores: 0, sin_meta_con_indicadores: 0, repartidos_por_orden: 0 };

  const porUnidad = new Map<string, Ficha[]>();
  for (const f of fichas) porUnidad.set(f.unidad_id, [...(porUnidad.get(f.unidad_id) ?? []), f]);

  for (const lista of porUnidad.values()) {
    lista.sort(orden).forEach((f, n) => {
      const pid = randomUUID();
      const nombre = texto(f.programa) ?? "Proyecto sin nombre";
      const m = partir(f.meta_anual, "meta_anual");
      const ind = partir(f.indicador, "indicador");
      let lasMetas = m.unidades;
      if (lasMetas.length === 0 && ind.unidades.length > 0) {
        lasMetas = [{ nombre, detalle: [] }];
        resumen.sin_meta_con_indicadores++;
      }
      if (ind.unidades.length === 0) resumen.sin_indicadores++;
      else if (lasMetas.length > 1 && lasMetas.length !== ind.unidades.length) resumen.repartidos_por_orden++;

      const metadata = {
        import_source: ORIGEN,
        ficha_prisma_id: f.id,
        proyecto_origen_id: f.proyecto_origen_id,
        // La ficha como se escribió, igual que el libro_poa de los proyectos 2026.
        libro_poa: {
          libro: "POA 2027 (PlanIA)",
          meta: texto(f.meta_anual),
          indicador: texto(f.indicador),
          periodo: texto(f.periodo),
          hito: texto(f.hito),
          linea_base: texto(f.ancla),
        },
        ...(m.notas.length + ind.notas.length > 0 ? { notas_meta: [...m.notas, ...ind.notas] } : {}),
      };
      proyectos.push(
        `(${lit(pid)}, (select id from periodo where anio = ${ANIO}), ${lit(f.unidad_id)}, ${lit(nombre)}, ${lit(texto(f.relevancia))}, '${ANIO}-01-01', '${ANIO}-12-31', 'activo', ${n + 1}, ${json(metadata)})`
      );
      resumen.proyectos++;

      const ids = lasMetas.map((meta, k) => {
        const mid = randomUUID();
        metas.push(
          `(${lit(mid)}, ${lit(pid)}, ${lit(meta.nombre)}, ${lit(meta.detalle.join("\n") || null)}, 'cuantitativo', ${k + 1}, ${json({ import_source: ORIGEN })})`
        );
        resumen.metas++;
        return mid;
      });
      ind.unidades.forEach((i, k) => {
        const mid = ids[Math.min(k, ids.length - 1)];
        indicadores.push(
          `(${lit(mid)}, ${lit(i.nombre)}, ${lit(i.detalle.join("\n") || null)}, 0, 'rojo', ${k + 1}, ${json({ import_source: ORIGEN })})`
        );
        resumen.indicadores++;
      });
    });
  }

  const deOrigen = `select id from proyecto where metadata->>'import_source' = '${ORIGEN}'`;
  const sql = `-- Traspaso de la POA ${ANIO} a Proyectos (supabase/import/500_traspaso_poa_2027.ts).
-- ${resumen.proyectos} proyectos, ${resumen.metas} metas, ${resumen.indicadores} indicadores.
begin;

insert into periodo (anio, nombre, fecha_inicio, fecha_fin, activo, configuracion)
select ${ANIO}, 'Plan Operativo Anual ${ANIO}', '${ANIO}-01-01', '${ANIO}-12-31', false, configuracion
from periodo where anio = ${ANIO - 1}
on conflict (anio) do nothing;

do $$
begin
  if exists (select 1 from avance where proyecto_id in (${deOrigen})) then
    raise exception 'Hay proyectos traspasados con avances cargados: no se vuelve a traspasar.';
  end if;
end $$;

-- Un traspaso anterior, si lo hubo (volver a correrlo antes del 1 de enero).
delete from proyecto_plan_rector where proyecto_id in (${deOrigen});
delete from indicador where meta_id in (select id from meta where proyecto_id in (${deOrigen}));
delete from meta where proyecto_id in (${deOrigen});
delete from proyecto where id in (${deOrigen});

insert into proyecto (id, periodo_id, unidad_id, nombre, descripcion, fecha_inicio, fecha_fin, estado, orden, metadata) values
${proyectos.join(",\n")};

insert into meta (id, proyecto_id, nombre, descripcion, tipo_medicion, orden, metadata) values
${metas.join(",\n")};

insert into indicador (meta_id, nombre, descripcion, valor_actual, estado_semaforo, orden, metadata) values
${indicadores.join(",\n")};

-- La imputación al Plan Rector del proyecto 2026 del que viene, si estaba confirmada.
insert into proyecto_plan_rector (proyecto_id, nodo_id, principal, estado, origen, metodo, justificacion, confirmado_por, confirmado_at)
select n.id, v.nodo_id, v.principal, v.estado, 'importacion', 'traspaso_poa_${ANIO}', v.justificacion, v.confirmado_por, v.confirmado_at
from proyecto n
join proyecto_plan_rector v on v.proyecto_id = (n.metadata->>'proyecto_origen_id')::uuid
where n.metadata->>'import_source' = '${ORIGEN}' and v.estado = 'confirmado';

select
  (select count(*) from proyecto where metadata->>'import_source' = '${ORIGEN}') as proyectos,
  (select count(*) from meta where proyecto_id in (${deOrigen})) as metas,
  (select count(*) from indicador where meta_id in (select id from meta where proyecto_id in (${deOrigen}))) as indicadores,
  (select count(*) from proyecto_plan_rector where proyecto_id in (${deOrigen})) as imputaciones,
  (select count(*) from proyecto p join periodo pe on pe.id = p.periodo_id where pe.anio = ${ANIO - 1} and p.deleted_at is null) as proyectos_${ANIO - 1};

commit;
`;
  return { sql, resumen };
}

if (process.argv[1]?.includes("500_traspaso_poa_2027")) {
  const [entrada, salida] = process.argv.slice(2);
  if (!entrada || !salida) {
    console.error("Uso: npx tsx supabase/import/500_traspaso_poa_2027.ts fichas.json salida.sql");
    process.exit(1);
  }
  const fichas = JSON.parse(readFileSync(entrada, "utf8").trim()) as Ficha[];
  const { sql, resumen } = armarSql(fichas);
  writeFileSync(salida, sql);
  console.log(resumen);
}
