import { cache } from "react";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "./supabase/server";
import type { PerfilUsuario, RolUsuario } from "@/types/database";
import { unidadesDelPerfil, perfilVeTodo } from "./utils";

/**
 * La unidad y lo que cuelga de ella, de cada área a cargo del perfil — 27.11:
 * un director puede tener más de una dirección (migración 066).
 */
async function descendientesDelPerfil(perfil: PerfilUsuario): Promise<string[]> {
  const mias = unidadesDelPerfil(perfil);
  if (mias.length === 0) return [];
  const supabase = await getSupabaseServer();
  const listas = await Promise.all(
    mias.map(async (id) => {
      const { data } = await supabase.rpc("unidades_descendientes", { p_unidad_id: id });
      return ((data ?? []) as { id: string }[]).map((row) => row.id);
    })
  );
  return [...new Set(listas.flat())];
}

/**
 * Devuelve el perfil del usuario autenticado actual (o null si no hay sesión).
 * Usar en Server Components y Server Actions.
 *
 * Va con cache() de React (15.08): el layout y la página lo pedían por separado
 * y cada llamada eran DOS viajes a Supabase (auth.getUser + select del perfil).
 * El dedupe es por request, así que no se comparte entre usuarios.
 */
export const getPerfilActual = cache(async function getPerfilActual(): Promise<PerfilUsuario | null> {
  const supabase = await getSupabaseServer();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;

  const { data, error } = await supabase
    .from("perfil_usuario")
    .select("*, unidad:unidad_organizacional(*)")
    .eq("user_id", userData.user.id)
    .eq("activo", true)
    .maybeSingle();

  if (error || !data) return null;

  // 28.09: "ver la aplicación como…". Si el usuario está habilitado y eligió un
  // área, el perfil sale con ESA área y ESE rol, para que las pantallas decidan
  // como decidirían para esa persona. La comprobación de quién puede vive en
  // `aplicarVista`, no acá, así no queda una segunda copia de la regla.
  const { aplicarVista } = await import("./ver-como");
  return aplicarVista(data as PerfilUsuario);
});

/**
 * El perfil REAL, sin el "ver como".
 *
 * Lo usan la barra de arriba —para saber quién está de verdad y ofrecer el
 * selector— y cualquier cosa que tenga que responder por la persona y no por el
 * papel que está mirando.
 */
export const getPerfilReal = cache(async function getPerfilReal(): Promise<PerfilUsuario | null> {
  const supabase = await getSupabaseServer();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;

  const { data, error } = await supabase
    .from("perfil_usuario")
    .select("*, unidad:unidad_organizacional(*)")
    .eq("user_id", userData.user.id)
    .eq("activo", true)
    .maybeSingle();

  if (error || !data) return null;
  return data as PerfilUsuario;
});

/**
 * Devuelve los ids de unidades sobre las que el perfil opera: es el espejo en
 * la app de `usuario_puede_cargar_unidad` (SQL), y se usa para decidir qué
 * mostrar como editable. La RLS sigue siendo la que manda.
 * - intendenta / admins → todas las unidades activas
 * - todos los demás → su unidad + lo que cuelga de ella
 *
 * 17.09: "los directores solo pueden trabajar y cargar los datos de su
 * dirección". Hasta acá el director sumaba también sus ANCESTROS, por el pedido
 * del 26.08 de poder cargar en su secretaría (migración 042). El pedido nuevo
 * es el contrario y con la regla general, así que los cuatro roles quedan con
 * el mismo criterio y lo único que los distingue es de dónde cuelgan.
 *
 * Va junto con la migración 051: si cambia solo acá, la pantalla deja de
 * ofrecer lo que la base sigue permitiendo.
 */
export async function getScopeUnidades(perfil: PerfilUsuario): Promise<string[]> {
  const supabase = await getSupabaseServer();

  const accesoGlobal: RolUsuario[] = ["intendenta", "admin_funcional", "admin_tecnico"];
  if (accesoGlobal.includes(perfil.rol)) {
    const { data } = await supabase
      .from("unidad_organizacional")
      .select("id")
      .eq("activa", true);
    return (data ?? []).map((u) => (u as { id: string }).id);
  }

  // `unidades_descendientes` incluye la propia unidad. 27.11: de cada área a cargo.
  return descendientesDelPerfil(perfil);
}

/**
 * Alcance de LECTURA de reportes: qué áreas puede ver un perfil en el reporte
 * trimestral. Solo hacia abajo — su unidad y las que dependen de ella.
 *
 * Va aparte de `getScopeUnidades` a propósito (09.09, pedido del párrafo 732:
 * "desde este perfil de director se puede ver este cuadro de desempeño que
 * contiene la información de todas las subsecretarías de la Sec. Gral. Esto no
 * puede ser así").
 *
 * `getScopeUnidades` es el alcance de CARGA. Entre el 26.08 y el 17.09 al
 * director le daba también sus ancestros, porque habían pedido que pudiera
 * cargar en su secretaría (página 38), y el reporte usaba esa misma función
 * como puerta: por eso un director veía el cuadro de toda la secretaría. El
 * 17.09 la carga volvió a ser solo hacia abajo, así que hoy las dos funciones
 * devuelven casi lo mismo. Siguen separadas a propósito: son dos preguntas
 * distintas —qué puedo escribir y qué puedo leer— y juntarlas hace que el día
 * que una cambie se lleve puesta a la otra sin que nadie lo note, que es
 * exactamente lo que pasó en agosto.
 *
 *   Director      → su dirección y sus departamentos
 *   Subsecretario → su subsecretaría y las direcciones a su cargo
 *   Secretario    → toda su secretaría
 *   Intendenta / admins / `acceso_global` → todas
 *
 * Un rol desconocido o un perfil sin unidad se quedan SIN alcance. Es a
 * propósito: acá el que falla, falla cerrado.
 */
export async function getScopeReporte(perfil: PerfilUsuario): Promise<string[]> {
  const supabase = await getSupabaseServer();

  const veTodo: RolUsuario[] = ["intendenta", "admin_funcional", "admin_tecnico"];
  if (veTodo.includes(perfil.rol) || perfil.acceso_global === true) {
    const { data } = await supabase
      .from("unidad_organizacional")
      .select("id")
      .eq("activa", true);
    return (data ?? []).map((u) => (u as { id: string }).id);
  }

  const porUnidad: RolUsuario[] = ["secretario", "subsecretario", "director", "coordinador"];
  if (!porUnidad.includes(perfil.rol)) return [];

  // `unidades_descendientes` ya incluye la propia unidad y es recursiva
  // (010_rbac.sql:60), así que un secretario recibe su secretaría completa.
  // 27.11: de cada área a cargo.
  return descendientesDelPerfil(perfil);
}

/**
 * Corta la carga y manda al login si Supabase no reconoce la sesión.
 *
 * 15.12: el middleware dejó de validar la sesión contra Supabase en cada pedido
 * (cada carga, cada precarga de link y cada router.refresh() era un viaje a
 * /auth/v1/user) y ahora solo mira que haya una sesión en las cookies. La
 * validación de verdad quedó acá, en los layouts: una cookie falsa o la sesión
 * de un usuario dado de baja pasan el middleware, pero no esto.
 *
 * No suma viajes: Next junta en uno los pedidos idénticos de una misma carga, y
 * este es el mismo auth.getUser() que hace getPerfilActual.
 */
export async function requireSesion(): Promise<void> {
  const supabase = await getSupabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
}

/**
 * Lanza error si el perfil actual no tiene uno de los roles permitidos.
 * Para usar al inicio de Server Actions.
 */
export async function requireRol(...roles: RolUsuario[]): Promise<PerfilUsuario> {
  const perfil = await getPerfilActual();
  if (!perfil) throw new Error("No autenticado");
  if (!roles.includes(perfil.rol)) {
    throw new Error(`Permisos insuficientes (requiere: ${roles.join(", ")})`);
  }
  return perfil;
}

/**
 * Quién carga el POA 2027 y los proyectos prioritarios de un área — 03.11.
 *
 * "Los secretarios (de todas las direcciones) y la dirección de planificación
 * deben poder cargar proyectos en la POA 2027 y en proyectos prioritarios [...],
 * ahora solo pueden los directores de cada área." La base ya lo dejaba
 * (usuario_puede_cargar_unidad, 051); lo que faltaba era la pantalla. Es la
 * misma regla: Planificación (admin_funcional), todas; director, secretario,
 * subsecretario y coordinador, su área y las que cuelgan de ella.
 */
const ROLES_CARGA_AREA: RolUsuario[] = ["director", "secretario", "subsecretario", "coordinador"];

export async function puedeCargarArea(perfil: PerfilUsuario, unidadId: string): Promise<boolean> {
  if (perfil.rol === "admin_funcional") return true;
  if (!ROLES_CARGA_AREA.includes(perfil.rol)) return false;
  return (await getScopeUnidades(perfil)).includes(unidadId);
}

/**
 * Verifica que el perfil pueda cargar datos sobre una unidad específica.
 * Director solo carga sobre su propia unidad; admin_funcional sobre cualquiera.
 */
export async function requireCargaSobreUnidad(unidadId: string): Promise<PerfilUsuario> {
  const perfil = await getPerfilActual();
  if (!perfil) throw new Error("No autenticado");
  if (perfil.rol === "admin_funcional") return perfil;
  if (perfil.rol === "director" && unidadesDelPerfil(perfil).includes(unidadId)) return perfil;
  throw new Error("Permisos insuficientes para cargar sobre esta unidad");
}

/**
 * Verifica que el perfil pueda validar avances sobre una unidad.
 * Subsecretario para sus direcciones hijas; admin_funcional siempre.
 */
export async function requireValidacionSobreUnidad(unidadId: string): Promise<PerfilUsuario> {
  const perfil = await getPerfilActual();
  if (!perfil) throw new Error("No autenticado");
  if (perfil.rol === "admin_funcional") return perfil;
  if (perfil.rol === "subsecretario" && (await descendientesDelPerfil(perfil)).includes(unidadId)) {
    return perfil;
  }
  throw new Error("Permisos insuficientes para validar avances de esta unidad");
}

/**
 * 18.12, Planificación: "al ya estar lista la poa 2027, la herramienta 'poa
 * 2027' debe quedar oculta a los usuarios de directores/subsecretarios/
 * secretarios". Queda para quien ve todo (Planificación, la intendenta,
 * acceso_global). Las fichas de proyectos prioritarios (/poa-2027/prioritarios)
 * no son parte: se siguen viendo desde Proyectos prioritarios.
 */
export async function puedeVerPoa2027(): Promise<boolean> {
  return perfilVeTodo(await getPerfilActual());
}

export async function requirePoa2027(): Promise<void> {
  if (!(await puedeVerPoa2027())) redirect("/dashboard");
}
