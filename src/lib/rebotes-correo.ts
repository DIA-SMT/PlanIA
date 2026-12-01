import { promises as dns } from "node:dns";
import { ImapFlow } from "imapflow";
import { casillaSmtp } from "./correo";

/**
 * Rebotes del correo — 01.12.
 *
 * Gmail acepta el mensaje aunque la dirección no exista y recién después manda
 * un aviso ("Delivery Status Notification (Failure)") a la casilla que envió.
 * El 01.12 rebotaron así tres informes y solo se supo porque alguien miró esa
 * casilla. Acá se leen esos avisos por IMAP, con la misma casilla y la misma
 * contraseña de aplicación que el SMTP, sin marcarlos como leídos ni tocarlos.
 *
 * Cada aviso trae el Message-ID del correo que rebotó (en su parte
 * text/rfc822-headers): con eso se sabe de qué envío es, porque a esa casilla
 * le rebotan también otros correos (avisos, altas de usuario...).
 */

export interface Rebote {
  /** A quién no le llegó, en minúsculas. */
  destinatario: string;
  /** El código de estado del aviso: 5.1.1, 5.2.2... */
  codigo: string | null;
  /** Lo que dijo el servidor del destinatario, resumido. */
  diagnostico: string | null;
  /** El Message-ID del correo que rebotó, sin <>. */
  messageIdOriginal: string | null;
  fecha: Date;
}

const sinAngulos = (s: string) => s.trim().replace(/^<|>$/g, "").toLowerCase();

/** Lee un aviso de rebote (el mensaje entero, tal como llega). */
export function leerRebote(fuente: string, fecha: Date): Rebote[] {
  // Las líneas de encabezado largas vienen partidas: se vuelven a juntar.
  const texto = fuente.replace(/\r?\n[ \t]+/g, " ");
  const finEncabezado = texto.search(/\r?\n\r?\n/);
  const encabezado = finEncabezado >= 0 ? texto.slice(0, finEncabezado) : texto;
  const cuerpo = finEncabezado >= 0 ? texto.slice(finEncabezado) : "";

  const destinatarios = new Set<string>();
  for (const m of encabezado.matchAll(/^X-Failed-Recipients:\s*(.+)$/gim)) {
    for (const d of m[1].split(",")) if (d.includes("@")) destinatarios.add(sinAngulos(d));
  }
  for (const m of cuerpo.matchAll(/^Final-Recipient:\s*rfc822;\s*(\S+)/gim)) {
    destinatarios.add(sinAngulos(m[1]));
  }
  if (destinatarios.size === 0) return [];

  // El estado definitivo. Los 4.x son demoras: Gmail sigue intentando y, si al
  // final no puede, manda otro aviso con un 5.x. Esos no cuentan como rebote.
  const codigo = cuerpo.match(/^Status:\s*(\d\.\d{1,3}\.\d{1,3})/im)?.[1] ?? null;
  if (codigo && codigo.startsWith("4")) return [];
  if (!codigo && /\(Delay\)/i.test(encabezado)) return [];

  const diagCrudo = cuerpo.match(/^Diagnostic-Code:\s*(?:smtp;\s*)?(.+)$/im)?.[1] ?? null;
  const diagnostico = diagCrudo
    ? diagCrudo
        // "550-5.1.1 The email ... 550-5.1.1 double-checking ..." → una sola vez
        .replace(/\s\d{3}[- ]\d\.\d{1,3}\.\d{1,3}\s/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300)
    : null;

  // El primer Message-ID del cuerpo es el del correo original: el del aviso
  // está en el encabezado de arriba.
  const mid = cuerpo.match(/^Message-ID:\s*(\S+)/im)?.[1];

  return [...destinatarios].map((destinatario) => ({
    destinatario,
    codigo,
    diagnostico,
    messageIdOriginal: mid ? sinAngulos(mid) : null,
    fecha,
  }));
}

/** El motivo, para que lo entienda quien lo lee y sepa qué hacer. */
export function motivoDeRebote(codigo: string | null, diagnostico: string | null): string {
  const d = (diagnostico ?? "").toLowerCase();
  const c = codigo ?? "";
  if (c === "5.1.1" || /does not exist|no such user|user unknown|mailbox unavailable|recipient rejected/.test(d)) {
    return "La dirección no existe. Revisá que esté bien escrita en el perfil del usuario.";
  }
  if (["5.1.2", "5.1.10", "5.4.4", "5.4.1"].includes(c) || /domain.*(not found|does not exist)|no mx|host not found/.test(d)) {
    return "El dominio no existe o no recibe correo. Revisá lo que va después de la @.";
  }
  if (c === "5.2.2" || /quota|mailbox full|over quota/.test(d)) {
    return "La casilla del destinatario está llena.";
  }
  if (c === "5.2.1" || /disabled|inactive/.test(d)) {
    return "La casilla del destinatario está deshabilitada.";
  }
  if (c.startsWith("5.7")) {
    return "El servidor del destinatario lo rechazó (lo tomó como spam o por una regla de seguridad).";
  }
  return diagnostico ? `Rebotó: ${diagnostico}` : "Rebotó sin dar un motivo.";
}

/** El servidor IMAP de la misma casilla: smtp.gmail.com → imap.gmail.com. */
function hostImap(hostSmtp: string): string {
  const escrito = process.env.IMAP_HOST?.trim();
  if (escrito) return escrito;
  return hostSmtp.replace(/^smtp\./i, "imap.");
}

/**
 * Los avisos de rebote que llegaron a la casilla desde `desde`.
 * null si no hay casilla SMTP (con Resend no se pueden leer así).
 * Tira si no puede entrar: quien llama decide cómo decirlo.
 */
export async function buscarRebotes(desde: Date): Promise<Rebote[] | null> {
  const casilla = casillaSmtp();
  if (!casilla) return null;

  const cliente = new ImapFlow({
    host: hostImap(casilla.host),
    port: Number(process.env.IMAP_PUERTO ?? 993),
    secure: true,
    auth: { user: casilla.usuario, pass: casilla.password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  await cliente.connect();
  const rebotes: Rebote[] = [];
  try {
    // "Todos" en Gmail: así aparecen aunque alguien haya archivado el aviso.
    const cajas = await cliente.list();
    const caja = cajas.find((c) => c.specialUse === "\\All")?.path ?? "INBOX";
    const candado = await cliente.getMailboxLock(caja, { readOnly: true });
    try {
      const uids = await cliente.search(
        { since: desde, or: [{ from: "mailer-daemon" }, { from: "postmaster" }] },
        { uid: true }
      );
      // Los más nuevos primero y con tope: un envío no genera cientos.
      const elegidos = (uids || []).slice(-300);
      if (elegidos.length > 0) {
        for await (const m of cliente.fetch(elegidos, { source: true, internalDate: true }, { uid: true })) {
          if (!m.source) continue;
          const fecha = m.internalDate ? new Date(m.internalDate) : new Date();
          if (fecha < desde) continue;
          rebotes.push(...leerRebote(m.source.toString("utf8"), fecha));
        }
      }
    } finally {
      candado.release();
    }
  } finally {
    await cliente.logout().catch(() => {});
  }
  return rebotes;
}

/**
 * Antes de mandar: ¿el dominio de la dirección recibe correo?
 * Devuelve el motivo si no; null si sí o si no se pudo saber (un problema de
 * DNS del servidor no tiene que frenar el envío).
 */
export async function problemaDelDominio(email: string): Promise<string | null> {
  const dominio = email.split("@")[1]?.trim().toLowerCase();
  if (!dominio) return "El correo cargado no es válido.";
  try {
    const mx = await dns.resolveMx(dominio);
    // "MX nulo" (RFC 7505): el dominio declara que no recibe correo.
    if (mx.length === 0 || mx.every((r) => r.exchange === "" || r.exchange === ".")) {
      return `El dominio ${dominio} no recibe correo. Revisá lo que va después de la @.`;
    }
    return null;
  } catch (e) {
    const codigo = (e as { code?: string }).code;
    if (codigo === "ENOTFOUND") {
      return `El dominio ${dominio} no existe. Revisá lo que va después de la @.`;
    }
    if (codigo === "ENODATA") {
      // Sin MX el correo va a la dirección del dominio, si tiene.
      const tiene = await dns.resolve4(dominio).then((a) => a.length > 0).catch(() => false);
      return tiene ? null : `El dominio ${dominio} no recibe correo. Revisá lo que va después de la @.`;
    }
    return null;
  }
}
