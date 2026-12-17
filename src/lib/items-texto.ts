/**
 * Los ítems de un texto del POA, para mostrarlos uno debajo del otro — 05.10.
 *
 * "La visión editable y a primera vista de las POAs es muy incómoda, está todo
 * de corrido. [...] Fíjense que hay ítems y están uno al lado del otro."
 *
 * El texto de las fichas viene de los libros del POA y llegó SIN saltos de
 * línea: las viñetas quedaron en el medio del renglón, "● Etapa 1: ... ● Etapa
 * 2: ...". Por eso no alcanzaba con respetar los saltos al mostrar —no había
 * ninguno—: hay que partir el texto en las viñetas.
 *
 * Es una sola regla para todos los lugares donde aparece este texto: el
 * documento del POA 2027, la pantalla de edición, el Word que se descarga y la
 * ficha del libro en cada proyecto. Si cada uno partiera a su manera, el Word y
 * la pantalla mostrarían ítems distintos del mismo texto.
 *
 * No toca lo guardado. Solo cambia cómo se lee.
 */

/**
 * Las viñetas que aparecen en los libros. Son caracteres que no se usan para
 * otra cosa, así que no hay riesgo de partir una frase por una coma o un guion.
 * El guion "-" queda afuera a propósito: aparece a mitad de frase todo el
 * tiempo ("BAM - 2° Aniversario").
 */
const VINETAS = /[●•▪◦‣]/g;

/**
 * Un rango de meses que abre un ítem: "Enero - Mar:", "Abr - Junio:" — 06.10.
 *
 * "Las POA se ven mejor pero sigue figurando de corrido. [...] La meta tiene
 * ítems en el documento pero no en el PlanIA." El ejemplo era la calendarización
 * trimestral de los proyectos del Parque 9 de Julio. En el libro original esos
 * renglones eran una lista de Word, y la viñeta de una lista de Word no es un
 * carácter del texto: es formato. Al leer el libro se perdió, así que acá no
 * hay nada que buscar con VINETAS.
 *
 * Lo que sí quedó es el rango de meses con dos puntos, que es inconfundible: en
 * una frase común un "Abr - Junio:" no aparece. Medido el 06.10: 28 fichas del
 * POA 2027 tienen los cuatro trimestres así, sin viñetas, y ninguna otra forma
 * de lista sin viñetas aparece más de dos veces.
 *
 * Busca el lugar donde empieza cada ítem; la letra anterior no puede ser parte
 * de una palabra, para que "Primavera - Junio:" no corte en "vera".
 */
const MES = "(?:Ene(?:ro)?|Feb(?:rero)?|Mar(?:zo)?|Abr(?:il)?|May(?:o)?|Jun(?:io)?|Jul(?:io)?|Ago(?:sto)?|Sep(?:t(?:iembre)?)?|Set(?:iembre)?|Oct(?:ubre)?|Nov(?:iembre)?|Dic(?:iembre)?)";
const RANGO_DE_MESES = new RegExp(
  "(?<!\\p{L})(?=" + MES + "\\.?\\s*[-–]\\s*" + MES + "\\.?\\s*:)",
  "gu"
);

export interface TextoConItems {
  /** Lo que viene antes de la primera viñeta. Puede estar vacío. */
  intro: string;
  items: string[];
}

/**
 * Cómo se lee cada campo — 16.12, Planificación, sobre la versión para imprimir:
 *
 *   - "Después de los dos puntos va minúscula, salvo que sea un nombre propio."
 *     Los campos que van detrás de su rótulo ("Meta: lograr…") arrancan en
 *     minúscula. El 05.10 se había pedido lo contrario ("todo debe estar
 *     iniciado con Mayúscula") y se forzaba al mostrar y al editar, así que lo
 *     que cargaban en minúscula salía en mayúscula.
 *   - "Los indicadores sí van con mayúscula porque son nombres."
 *   - "La meta y el indicador: el rótulo y abajo la lista." En esos dos campos
 *     cada renglón es un ítem, tenga o no viñeta, guion o nada: "cuando los
 *     cargamos no siempre se convierten en puntitos, a veces sí y otras no".
 *
 * Lo que no es un campo de la ficha (el nombre del proyecto, los textos de la
 * introducción y el banco de ideas) arranca con mayúscula, como antes.
 */
export interface FormaTexto {
  /** "si": mayúscula al empezar. "tras-rotulo": minúscula, salvo nombre propio. */
  mayuscula: "si" | "tras-rotulo";
  /** Cada renglón es un ítem, aunque no tenga viñeta. */
  renglones: boolean;
  /**
   * Los meses en minúscula dentro del texto y con mayúscula si abren el campo o
   * el ítem: "Enero-marzo", "durante enero y julio" (17.12).
   */
  meses?: boolean;
}

const ORACION: FormaTexto = { mayuscula: "si", renglones: false };

export function formaDelCampo(campo: string, de: "ficha" | "texto" = "ficha"): FormaTexto {
  if (de === "texto") return ORACION;
  switch (campo) {
    case "indicador":
      return { mayuscula: "si", renglones: true, meses: true };
    case "meta_anual":
      return { mayuscula: "tras-rotulo", renglones: true, meses: true };
    case "relevancia":
    case "periodo":
    case "hito":
    case "ancla":
      return { mayuscula: "tras-rotulo", renglones: false, meses: true };
    default:
      return ORACION;
  }
}

/** Lo que abre un renglón de lista: viñeta, guion o asterisco. */
const MARCA_DE_RENGLON = /^\s*(?:[●•▪◦‣*]|[-–—](?=\s))\s*/;

/**
 * Parte un texto en su introducción y sus ítems.
 *
 * Devuelve null si no hay al menos dos ítems: un texto con una sola viñeta no es
 * una lista, y mostrarlo como tal sería decorar de más.
 *
 * Por orden:
 *   1. Con `renglones` (meta e indicador), cada renglón es un ítem, y dentro de
 *      un renglón también se parte en las viñetas. Un primer renglón que
 *      termina en dos puntos es la introducción ("Se proponen tres etapas:").
 *   2. Las viñetas (●, •…), en el medio del renglón o donde sea.
 *   3. Los renglones que empiezan con guion o asterisco (16.12): al cargar a
 *      mano no siempre quedan "puntitos". Solo si después del primero son
 *      todos así: un texto que mezcla títulos, guiones y párrafos ("1. IA para
 *      la gestión" con sus guiones abajo, y una observación al final) tiene su
 *      propio orden, y aplanarlo en una lista lo rompería. Se muestra como se
 *      escribió.
 *   4. Los rangos de meses ("Enero - Mar:").
 */
export function partirEnItems(
  texto: string | null | undefined,
  forma: Pick<FormaTexto, "renglones"> = ORACION
): TextoConItems | null {
  if (!texto) return null;
  const limpiar = (t: string) => t.replace(MARCA_DE_RENGLON, "").trim();
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim());

  if (forma.renglones && lineas.length >= 2) {
    let intro = "";
    let resto = lineas;
    if (!MARCA_DE_RENGLON.test(lineas[0]) && lineas[0].trim().endsWith(":")) {
      intro = lineas[0].trim();
      resto = lineas.slice(1);
    }
    const items = resto.flatMap((l) => l.split(VINETAS)).map(limpiar).filter(Boolean);
    if (items.length >= 2) return { intro, items };
  }

  // Las viñetas mandan: si el texto las tiene, los ítems son esos, aunque
  // adentro haya rangos de meses.
  if ((texto.match(VINETAS) ?? []).length >= 2) {
    const [antes, ...resto] = texto.split(VINETAS);
    const items = resto.map((t) => t.trim()).filter(Boolean);
    if (items.length >= 2) return { intro: antes.trim(), items };
  }

  const primera = lineas.findIndex((l) => MARCA_DE_RENGLON.test(l));
  if (primera >= 0 && lineas.slice(primera).every((l) => MARCA_DE_RENGLON.test(l))) {
    const items = lineas.slice(primera).map(limpiar).filter(Boolean);
    if (items.length >= 2) {
      return { intro: lineas.slice(0, primera).map((l) => l.trim()).join(" "), items };
    }
  }

  // El rango de meses no se descarta como la viñeta: es parte del ítem. Se
  // corta por posición y no con split, porque split no corta en la posición
  // 0 y un texto que arranca con "Enero - Mar:" tomaría el primer ítem como
  // introducción.
  const cortes = [...texto.matchAll(RANGO_DE_MESES)].map((m) => m.index);
  if (cortes.length < 2) return null;
  const items = cortes.map((c, i) => texto.slice(c, cortes[i + 1]).trim()).filter(Boolean);
  if (items.length < 2) return null;
  return { intro: texto.slice(0, cortes[0]).trim(), items };
}

/**
 * El mismo texto con cada ítem en su renglón, para editarlo.
 *
 * Es lo que se pone en el cuadro de texto al hacer clic: editar un ítem en el
 * medio de un párrafo de mil caracteres es lo "difícil de editar" que pidieron
 * arreglar. Si alguien guarda, queda guardado así, con los saltos y con la
 * viñeta en cada ítem. Si no toca nada, no se guarda: lo controla el campo
 * editable. Las mayúsculas quedan como se cargaron (16.12).
 *
 * Aplicarlo dos veces da lo mismo que una.
 */
export function conRenglones(texto: string, forma: Pick<FormaTexto, "renglones"> = ORACION): string {
  const p = partirEnItems(texto, forma);
  if (!p) return texto;
  return [p.intro, ...p.items.map((i) => (leerSubtitulo(i) ? i : `● ${i}`))].filter(Boolean).join("\n");
}

/**
 * Un subtítulo dentro de una lista — 17.12, Planificación: "en las metas,
 * Proyección es un título, pero al estar entre ítems se pone el puntito. Lo
 * mismo con Aclaración metodológica. Los subtítulos van con negrita sin ítem."
 *
 * Es subtítulo un renglón corto que termina en dos puntos ("Proyección:",
 * "Aclaración metodológica sobre las metas:", "Enero, febrero y marzo:"). Un
 * renglón largo que termina en dos puntos es una oración y sigue siendo ítem.
 * "Proyección…" y "Aclaración…" son subtítulo aunque sigan con texto en el
 * mismo renglón ("Aclaración metodológica: el incremento…"): en negrita la
 * parte hasta los dos puntos, y el resto común.
 *
 * Devuelve la parte en negrita y lo que sigue, o null si es un ítem.
 */
export function leerSubtitulo(renglon: string): { titulo: string; resto: string } | null {
  const t = renglon.trim();
  if (t.endsWith(":") && t.length <= 60) return { titulo: t, resto: "" };
  const m = t.match(/^((?:proyecci[oó]n|aclaraci[oó]n)[^:]{0,40}:)\s*([\s\S]*)$/iu);
  if (m) return { titulo: m[1], resto: m[2] };
  if (/^(?:proyecci[oó]n(?: de la meta)?|aclaraci[oó]n metodol[oó]gica)$/iu.test(t)) return { titulo: t, resto: "" };
  return null;
}

/**
 * Palabras que, al empezar un campo, son un nombre y no se pasan a minúscula
 * aunque la siguiente palabra vaya en minúscula o sea un número ("Tucumán es…",
 * "Dirección de Salud…", "Parque 9 de Julio"). Los nombres de dos o más
 * palabras con mayúscula ("Casa Azul", "Plan Rector") ya se reconocen solos, y
 * las siglas también.
 */
const NOMBRES = new Set([
  "tucumán", "tucuman", "argentina", "municipalidad", "intendencia", "intendenta",
  "concejo", "consejo", "provincia", "nación", "nacion", "dirección", "direccion",
  "secretaría", "subsecretaría", "subsecretaria", "departamento", "coordinación",
  "parque", "plaza", "paseo", "museo", "teatro", "mercado", "cementerio", "hospital",
  "complejo", "centro", "casa", "ruta", "avenida", "calle", "barrio",
]);

/**
 * Palabras que van en minúscula al empezar aunque las siga un nombre: "el
 * Museo de la Ciudad", "durante 2027", "a definir".
 */
const SIEMPRE_MINUSCULA = new Set([
  "el", "la", "los", "las", "lo", "un", "una", "unos", "unas", "en", "de", "del", "al",
  "a", "con", "por", "para", "durante", "desde", "hasta", "entre", "según", "sin",
  "sobre", "y", "o", "e", "u", "se", "su", "sus", "este", "esta", "estos", "estas",
]);

const MESES = /(?<!\p{L})(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?!\p{L})/giu;
const EMPIEZA_CON_MES = /^[\s"'«“(¿¡]*(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?!\p{L})/iu;

/**
 * Los meses en minúscula dentro de una oración y con mayúscula cuando la abren:
 * al empezar el texto, un renglón o después de un punto ("Enero-marzo: …",
 * "… durante enero y julio"). 17.12, Planificación.
 *
 * Un mes detrás de "número de" queda como se escribió: puede ser un nombre,
 * como "Parque 9 de Julio" o la calle "24 de Septiembre".
 */
function mesesEnMinuscula(t: string): string {
  return t.replace(MESES, (mes: string, _g: string, pos: number, todo: string) => {
    const antes = todo.slice(Math.max(0, pos - 12), pos);
    if (/\d\s+de\s+$/iu.test(antes)) return mes;
    const abre = pos === 0 || /(?:^|[\n.!?])[\s"'«“(¿¡●•▪◦‣*–—-]*$/u.test(antes);
    return abre ? mes.charAt(0).toUpperCase() + mes.slice(1).toLowerCase() : mes.toLowerCase();
  });
}

const SIGNOS_DE_APERTURA = /^([\s"'«“(¿¡]*)/;

function mayusculaAlEmpezar(t: string): string {
  return t.replace(/^([\s"'«“(¿¡]*)(\p{Ll})/u, (_, s: string, l: string) => s + l.toUpperCase());
}

/**
 * Minúscula al empezar, salvo que sea un nombre — 16.12.
 *
 * Solo baja la primera letra de una palabra con mayúscula solo en la primera
 * letra ("Lograr", "Enero", "El"). Una sigla ("BAM", "SECRETARÍA") o algo que ya
 * viene en minúscula no cambian. La palabra se baja si:
 *   - es un artículo, una preposición y similares (SIEMPRE_MINUSCULA), o un
 *     verbo en infinitivo ("Realizar 4 talleres", "Incorporar Spotify");
 *   - o no está en NOMBRES y no la sigue otra palabra con mayúscula ("Casa
 *     Azul", "Encuentro Municipal" quedan como están).
 */
function minusculaAlEmpezar(t: string): string {
  const signos = t.match(SIGNOS_DE_APERTURA)?.[1] ?? "";
  const resto = t.slice(signos.length);
  const m = resto.match(/^(\p{Lu}\p{Ll}*)(?=$|[\s,.;:)\-–—/])(\s+(\S))?/u);
  if (!m) return t;
  const [, palabra, , siguiente] = m;
  const baja = palabra.toLowerCase();
  const bajar = () => signos + palabra.charAt(0).toLowerCase() + resto.slice(1);
  if (SIEMPRE_MINUSCULA.has(baja)) return bajar();
  if (palabra.length < 2 || NOMBRES.has(baja)) return t;
  if (baja.length > 3 && /(ar|er|ir)$/.test(baja)) return bajar();
  if (siguiente && /\p{Lu}/u.test(siguiente)) return t;
  return bajar();
}

/**
 * Un renglón de la lista tal como se lee. Un ítem va con viñeta y sin negrita;
 * un subtítulo, sin viñeta y con `negrita` (y `texto` si sigue algo).
 */
export interface Renglon {
  negrita: string;
  texto: string;
  vineta: boolean;
}

/**
 * El texto como se lee: partido en ítems y con las mayúsculas de su campo.
 * Es lo que usan la pantalla, la impresión y el Word, así salen iguales.
 *
 * La introducción (o el texto entero, si no es una lista) sigue la regla del
 * campo. Cada ítem y cada subtítulo arrancan con mayúscula. Los meses, en
 * minúscula salvo al empezar (17.12).
 *
 * No toca lo guardado. Solo cambia cómo se lee.
 */
export function textoParaLeer(
  texto: string | null | undefined,
  forma: FormaTexto = ORACION
): { intro: string; items: Renglon[] } {
  const limpio = texto?.trim() ?? "";
  if (!limpio) return { intro: "", items: [] };
  const meses = forma.meses ? mesesEnMinuscula : (t: string) => t;
  const regla = forma.mayuscula === "si" ? mayusculaAlEmpezar : minusculaAlEmpezar;
  const empezar = (t: string) => {
    const m = meses(t);
    return EMPIEZA_CON_MES.test(m) ? mayusculaAlEmpezar(m) : regla(m);
  };
  const deLista = (t: string) => mayusculaAlEmpezar(meses(t));
  const renglon = (i: string): Renglon => {
    const sub = leerSubtitulo(i);
    if (!sub) return { negrita: "", texto: deLista(i), vineta: true };
    return { negrita: deLista(sub.titulo), texto: sub.resto ? meses(sub.resto) : "", vineta: false };
  };
  const p = partirEnItems(limpio, forma);
  if (!p) return { intro: empezar(limpio), items: [] };
  // Una introducción corta con dos puntos es un subtítulo más ("Proyección:").
  if (p.intro && leerSubtitulo(p.intro)) return { intro: "", items: [p.intro, ...p.items].map(renglon) };
  return { intro: p.intro ? empezar(p.intro) : "", items: p.items.map(renglon) };
}
