import { textoParaLeer, type FormaTexto } from "@/lib/items-texto";

/**
 * Un texto del POA con sus ítems uno debajo del otro — 05.10.
 *
 * Si el texto no trae al menos dos viñetas, se muestra tal cual. Si las trae, la
 * introducción va arriba y cada ítem en su renglón, con su viñeta.
 *
 * Todo con `span` y no con `ul`/`li`: lo usa el campo editable, que es un
 * `span` clickeable dentro de una línea de texto, y una lista dentro de un
 * `span` no es HTML válido. Los ítems se ven como lista igual.
 */
export function TextoConItems({
  texto,
  placeholder = "—",
  forma,
}: {
  texto: string | null | undefined;
  placeholder?: string;
  /** 16.12: los ítems y las mayúsculas según el campo (formaDelCampo). */
  forma?: FormaTexto;
}) {
  const p = textoParaLeer(texto, forma);
  if (p.items.length === 0) return <>{p.intro || placeholder}</>;
  return (
    <>
      {p.intro && <span className="block">{p.intro}</span>}
      {p.items.map((item, i) => {
        const separado = p.intro || i > 0 ? "mt-1.5" : "";
        // 17.12: el subtítulo ("Proyección:") va en negrita y sin viñeta.
        if (!item.vineta) {
          return (
            <span key={i} className={`block ${separado}`}>
              <span className="font-semibold">{item.negrita}</span>
              {item.texto && <> {item.texto}</>}
            </span>
          );
        }
        return (
          <span key={i} className={`flex gap-2 ${separado}`}>
            <span aria-hidden="true" className="shrink-0 select-none">
              ●
            </span>
            <span className="min-w-0">{item.texto}</span>
          </span>
        );
      })}
    </>
  );
}
