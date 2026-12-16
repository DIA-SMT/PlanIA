/**
 * La estrellita de las cards de la POA 2027 que son proyectos prioritarios —
 * 16.12: "que los que sean proyectos prioritarios tengan un pequeño distintivo,
 * por ejemplo una estrellita en una de las esquinas de la card".
 *
 * Va en la esquina de arriba a la derecha; la card tiene que ser `relative` y
 * dejarle lugar al contenido (pr-7 o similar).
 */
export function EstrellaPrioritario({ className = "absolute top-2 right-2" }: { className?: string }) {
  return (
    <span
      className={`${className} inline-flex h-6 w-6 items-center justify-center rounded-full border border-warning/60 bg-warning/20 text-[13px] leading-none text-warning shadow-sm`}
      title="Proyecto prioritario: tiene su ficha de formulación y seguimiento"
      aria-label="Proyecto prioritario"
    >
      ★
    </span>
  );
}
