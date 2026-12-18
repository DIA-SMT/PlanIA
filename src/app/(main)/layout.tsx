import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { CartelAlertas } from "@/components/layout/cartel-alertas";
import { AvisoCuil } from "@/components/layout/aviso-cuil";
import { getPerfilActual, getPerfilReal, requireSesion } from "@/lib/auth";
import { puedeVerComo, getVistaElegida } from "@/lib/ver-como";
import { getUnidades } from "@/lib/queries";
import { VerComo } from "@/components/layout/ver-como";
import { getAlertasDelUsuario, getIndicadoresPorVencer } from "@/lib/queries";
import { getAreaPrioritarios } from "@/lib/proyectos-prioritarios";
import { unidadesDelPerfil, perfilVeTodo } from "@/lib/utils";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  await requireSesion();
  const perfil = await getPerfilActual();

  // Las alertas se traen acá, una vez para todo el layout: la campanita las
  // necesita en la barra y el cartel arriba del contenido. Si algo falla, la
  // navegación no se cae por un aviso — se muestra la campanita vacía. (26.08)
  const [alertas, porVencer] = perfil
    ? await Promise.all([
        getAlertasDelUsuario().catch(() => []),
        getIndicadoresPorVencer().catch(() => []),
      ])
    : [[], []];

  // 03.11: el director ve "Proyectos prioritarios" en el menú solo si su
  // dirección está en la lista. Los demás roles lo siguen viendo.
  // 27.11: con más de una dirección, alcanza con que una esté en la lista.
  const sinPrioritarios =
    perfil?.rol === "director" &&
    !(await Promise.all(unidadesDelPerfil(perfil).map((id) => getAreaPrioritarios(id)))).some((a) => a?.habilitada);

  // 28.09: "ver la aplicación como…". El perfil REAL es el que decide si el
  // selector aparece; el de arriba ya viene con el área elegida aplicada.
  const real = await getPerfilReal();
  const habilitado = puedeVerComo(real);
  const elegida = habilitado ? await getVistaElegida() : null;
  const unidades = habilitado ? await getUnidades().catch(() => []) : [];
  const nombreElegido = elegida
    ? unidades.find((u) => u.id === elegida.unidad_id)?.nombre_corto ??
      unidades.find((u) => u.id === elegida.unidad_id)?.nombre ??
      "otra área"
    : null;

  // 30.11: "Cargá tu CUIL" antes del paso a CiDiTuc. Solo a quien va a entrar
  // con CiDi (coordinadores y admins siguen con usuario y contraseña) y solo si
  // la columna ya existe: sin la migración 067 el perfil no trae `cuil` y no se
  // pide algo que todavía no se puede guardar.
  const pedirCuil =
    !!real &&
    "cuil" in real &&
    !real.cuil &&
    !["coordinador", "admin_funcional", "admin_tecnico"].includes(real.rol);

  return (
    <div className="flex h-full">
      <Sidebar rol={perfil?.rol ?? null} sinPrioritarios={sinPrioritarios} sinPoa2027={!perfilVeTodo(perfil)} />
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <Topbar
          perfilNombre={perfil?.nombre ?? perfil?.email ?? null}
          rol={perfil?.rol ?? null}
          sinPrioritarios={sinPrioritarios}
          sinPoa2027={!perfilVeTodo(perfil)}
          alertas={alertas}
          porVencer={porVencer}
          verComo={
            habilitado ? (
              <VerComo
                unidades={unidades}
                vista={
                  elegida && nombreElegido
                    ? { ...elegida, nombre: nombreElegido }
                    : null
                }
              />
            ) : null
          }
        />
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          {pedirCuil && <AvisoCuil />}
          <CartelAlertas alertas={alertas} />
          {children}
        </main>
      </div>
    </div>
  );
}
