"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  crearProyectoPrioritario,
  editarCampoPrioritario,
  editarHistorialPrioritario,
  editarHistorialIndicadorPrioritario,
  borrarProyectoPrioritario,
} from "@/lib/actions-proyectos-prioritarios";

/**
 * Proyectos prioritarios — corrección del 28.10.
 *
 * La ficha se edita como las de la POA 2027 (CampoEditable): se ve como texto, al
 * hacer clic se abre el cuadro y guarda al salir. Va aparte de CampoEditable
 * porque acá hay números, años, un enlace y listas, y aquel trabaja con texto
 * corrido (renglones, viñetas, mayúsculas) que a un número le haría mal.
 */

type Guardar = (texto: string) => Promise<{ success: boolean; error?: string }>;

/**
 * 05.11: en la ficha final, "lo que no se cargó poner no se registran datos en
 * vez de dejar los lugares u opciones vacías".
 */
export const SIN_DATOS = "No se registran datos";

function useGuardar(guardar: Guardar, alTerminar: () => void) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const correr = (texto: string) => {
    setError(null);
    startTransition(async () => {
      const r = await guardar(texto);
      if (!r.success) {
        setError(r.error ?? "No se pudo guardar");
        return;
      }
      alTerminar();
      router.refresh();
    });
  };
  return { correr, error, pendiente };
}

/**
 * Un campo de la ficha. `mostrar` es como se ve guardado ("3.000 calles");
 * `valor` es lo que se edita ("3000").
 */
export function CampoPrioritario({
  id,
  campo,
  valor,
  mostrar,
  editable,
  largo = false,
  placeholder = "Completar por el director",
  className = "",
  accion,
}: {
  id: string;
  campo: string;
  valor: string;
  mostrar?: React.ReactNode;
  editable: boolean;
  largo?: boolean;
  placeholder?: string;
  className?: string;
  /**
   * 04.11: otra acción de guardado en vez de editarCampoPrioritario, ya atada
   * a lo que guarda (una meta, un indicador). Es una server action con .bind.
   */
  accion?: (texto: string) => Promise<{ success: boolean; error?: string }>;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(valor);
  const { correr, error, pendiente } = useGuardar(
    (t) => (accion ? accion(t) : editarCampoPrioritario(id, campo, t)),
    () => setEditando(false)
  );

  const vacio = !valor.trim();
  const visible = vacio ? placeholder : mostrar ?? valor;

  if (!editable) {
    return (
      <span className={`${className} ${vacio ? "text-muted/60 italic" : ""} ${largo ? "block whitespace-pre-wrap" : ""}`}>
        {vacio ? SIN_DATOS : visible}
      </span>
    );
  }

  if (!editando) {
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={() => {
          setTexto(valor);
          setEditando(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setTexto(valor);
            setEditando(true);
          }
        }}
        title="Hacé clic para editar"
        className={`${className} cursor-text rounded px-0.5 -mx-0.5 hover:bg-primary/10 ${
          vacio ? "text-muted/60 italic" : ""
        } ${largo ? "block whitespace-pre-wrap" : ""}`}
      >
        {visible}
      </span>
    );
  }

  const guardar = () => (texto.trim() === valor.trim() ? setEditando(false) : correr(texto));
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setEditando(false);
    if (e.key === "Enter" && (!largo || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      guardar();
    }
  };
  const estilo = "w-full bg-background border border-primary/40 rounded px-2 py-1 text-sm disabled:opacity-50";

  return (
    <span className="block">
      {largo ? (
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={guardar}
          onKeyDown={teclas}
          disabled={pendiente}
          autoFocus
          rows={3}
          className={`${estilo} resize-y`}
        />
      ) : (
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={guardar}
          onKeyDown={teclas}
          disabled={pendiente}
          autoFocus
          className={estilo}
        />
      )}
      <span className="block text-[10px] text-muted/70 mt-0.5">
        {pendiente ? "Guardando…" : "Se guarda al salir del campo · Escape para cancelar"}
      </span>
      {error && <span className="block text-xs font-medium text-danger">{error}</span>}
    </span>
  );
}

/**
 * Un campo que se elige de una lista (el proyecto del 2026, la periodicidad,
 * el eje del Plan Rector). Guarda al elegir. Las opciones con `grupo` van
 * juntas bajo ese rótulo (los ejes, bajo su ámbito).
 */
export function SelectorPrioritario({
  id,
  campo,
  valor,
  opciones,
  mostrar,
  editable,
  vacio,
}: {
  id: string;
  campo: string;
  valor: string;
  opciones: { valor: string; rotulo: string; grupo?: string }[];
  mostrar: string | null;
  editable: boolean;
  vacio: string;
}) {
  const { correr, error, pendiente } = useGuardar((t) => editarCampoPrioritario(id, campo, t), () => {});
  const grupos = [...new Set(opciones.map((o) => o.grupo ?? ""))];
  const opcion = (o: { valor: string; rotulo: string }) => (
    <option key={o.valor} value={o.valor}>
      {o.rotulo}
    </option>
  );

  if (!editable) {
    return <span className={mostrar ? "" : "text-muted/60 italic"}>{mostrar ?? SIN_DATOS}</span>;
  }
  return (
    <span className="block">
      <select
        value={valor}
        onChange={(e) => correr(e.target.value)}
        disabled={pendiente}
        className="w-full bg-background border border-border rounded px-2 py-1 text-sm disabled:opacity-50"
      >
        <option value="">{vacio}</option>
        {grupos.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {opciones.filter((o) => o.grupo === g).map(opcion)}
            </optgroup>
          ) : (
            opciones.filter((o) => !o.grupo).map(opcion)
          )
        )}
      </select>
      {error && <span className="block text-[11px] text-danger">{error}</span>}
    </span>
  );
}

/** Lo ejecutado en un año del historial de una meta (12.11: cada meta tiene el suyo). */
export function CeldaHistorial({
  id,
  metaId,
  indicadorId,
  anio,
  valor,
  editable,
}: {
  id: string;
  metaId: string;
  /** 26.11: la celda de un indicador; sin esto, la de la meta. */
  indicadorId?: string;
  anio: number;
  valor: number | null;
  editable: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const inicial = valor === null ? "" : String(valor);
  const [texto, setTexto] = useState(inicial);
  const { correr, error, pendiente } = useGuardar(
    (t) =>
      indicadorId
        ? editarHistorialIndicadorPrioritario(id, metaId, indicadorId, anio, t)
        : editarHistorialPrioritario(id, metaId, anio, t),
    () => setEditando(false)
  );
  // 26.11: la tabla lleva un año por columna; "s/d" entra, y la nota de abajo lo explica.
  const mostrar =
    valor === null ? (
      <span className="text-muted/60 italic" title="sin datos disponibles">
        s/d
      </span>
    ) : (
      valor.toLocaleString("es-AR", { maximumFractionDigits: 2 })
    );

  if (!editable) return <>{mostrar}</>;
  if (!editando) {
    // 27.11: "no se pueden editar los historiales? todo lo demás sí pero eso
    // no". La celda se veía como texto suelto; ahora se ve como un campo.
    return (
      <button
        type="button"
        onClick={() => {
          setTexto(inicial);
          setEditando(true);
        }}
        title="Hacé clic para editar"
        className="inline-flex min-w-16 items-center justify-end gap-1.5 rounded border border-dashed border-primary/40 px-2 py-0.5 cursor-text hover:bg-primary/10 hover:border-primary"
      >
        {mostrar}
        <span aria-hidden className="text-[10px] text-primary/70">✎</span>
      </button>
    );
  }
  const guardar = () => (texto.trim() === inicial ? setEditando(false) : correr(texto));
  return (
    <span className="inline-block">
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={guardar}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditando(false);
          if (e.key === "Enter") guardar();
        }}
        disabled={pendiente}
        autoFocus
        placeholder="vacío = s/d"
        className="w-20 bg-background border border-primary/40 rounded px-2 py-0.5 text-sm text-right disabled:opacity-50"
      />
      {error && <span className="block text-[11px] text-danger">{error}</span>}
    </span>
  );
}

/** "Generar proyecto prioritario": nombre y, si corresponde, el proyecto del 2026. */
export function NuevoPrioritario({
  unidadId,
  proyectos,
}: {
  unidadId: string;
  proyectos: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [proyectoId, setProyectoId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        className="text-sm bg-primary/10 text-primary border border-primary/30 rounded-lg px-4 py-2 hover:bg-primary/20"
      >
        + Generar proyecto prioritario
      </button>
    );
  }

  const crear = () => {
    setError(null);
    startTransition(async () => {
      const r = await crearProyectoPrioritario(unidadId, nombre, proyectoId || null);
      if (!r.success || !r.id) {
        setError(r.error ?? "No se pudo crear");
        return;
      }
      // 05.11: la ficha nueva abre en la plantilla para completar.
      router.push(`/poa-2027/prioritarios/${r.id}?editar=1`);
    });
  };

  return (
    <div className="rounded-xl border border-primary/30 bg-surface p-4 space-y-3">
      <div>
        <label className="text-[11px] text-muted uppercase tracking-wider">Nombre del proyecto</label>
        <input
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
          }}
          autoFocus
          placeholder="Ej.: Plan Integral de Pavimentación de Calles"
          className="mt-1 w-full bg-background border border-border rounded px-3 py-2 text-sm"
        />
      </div>
      {proyectos.length > 0 && (
        <div>
          <label className="text-[11px] text-muted uppercase tracking-wider">
            Proyecto de la POA 2026 al que corresponde (opcional)
          </label>
          <select
            value={proyectoId}
            onChange={(e) => {
              setProyectoId(e.target.value);
              // Si todavía no escribió el nombre, se propone el del proyecto.
              const py = proyectos.find((p) => p.id === e.target.value);
              if (py && !nombre.trim()) setNombre(py.nombre);
            }}
            className="mt-1 w-full bg-background border border-border rounded px-3 py-2 text-sm"
          >
            <option value="">Ninguno</option>
            {proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-muted mt-1">
            De ahí sale el eje del Plan Rector de la ficha.
          </p>
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          onClick={crear}
          disabled={pendiente || !nombre.trim()}
          className="text-sm bg-primary text-white rounded-lg px-4 py-2 hover:opacity-90 disabled:opacity-50"
        >
          {pendiente ? "Generando…" : "Generar ficha"}
        </button>
        <button
          onClick={() => setAbierto(false)}
          disabled={pendiente}
          className="text-sm border border-border rounded-lg px-4 py-2 hover:bg-surface-hover"
        >
          Cancelar
        </button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** 05.11: "un botón para imprimir" la ficha final. El menú y los botones no salen en el papel. */
export function BotonImprimir() {
  return (
    <button
      onClick={() => window.print()}
      className="text-xs border border-border rounded-lg px-3 py-1.5 hover:bg-surface-hover"
    >
      Imprimir
    </button>
  );
}

/**
 * Borrar una ficha. Desde la ficha vuelve a la lista (volverA); desde la lista
 * (26.11) se queda y la refresca.
 */
export function BorrarPrioritario({ id, volverA, nombre }: { id: string; volverA?: string; nombre?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const borrar = () => {
    if (!confirm(nombre ? `¿Borrar la ficha "${nombre}"?` : "¿Borrar esta ficha de proyecto prioritario?")) return;
    setError(null);
    startTransition(async () => {
      const r = await borrarProyectoPrioritario(id);
      if (!r.success) {
        setError(r.error ?? "No se pudo borrar");
        return;
      }
      if (volverA) router.push(volverA);
      else router.refresh();
    });
  };
  return (
    <span>
      <button
        onClick={borrar}
        disabled={pendiente}
        className="text-xs text-danger border border-danger/30 rounded-lg px-3 py-1.5 hover:bg-danger/10 disabled:opacity-50"
      >
        {pendiente ? "Borrando…" : "Borrar ficha"}
      </button>
      {error && <span className="block text-[11px] text-danger">{error}</span>}
    </span>
  );
}

/**
 * 04.11: un botón que corre una acción ya atada (agregar o borrar una meta o
 * un indicador) y refresca. Con `confirmar`, pregunta antes.
 */
export function BotonAccion({
  accion,
  texto,
  confirmar,
  peligro = false,
}: {
  accion: () => Promise<{ success: boolean; error?: string }>;
  texto: string;
  confirmar?: string;
  peligro?: boolean;
}) {
  const { correr, error, pendiente } = useGuardar(() => accion(), () => {});
  return (
    <span className="inline-flex flex-col">
      <button
        onClick={() => {
          if (confirmar && !confirm(confirmar)) return;
          correr("");
        }}
        disabled={pendiente}
        className={`text-[11px] rounded px-2 py-0.5 border disabled:opacity-50 ${
          peligro
            ? "text-danger border-danger/30 hover:bg-danger/10"
            : "text-primary border-primary/30 hover:bg-primary/10"
        }`}
      >
        {pendiente ? "…" : texto}
      </button>
      {error && <span className="text-[11px] text-danger">{error}</span>}
    </span>
  );
}
