import { mkdir, rm } from "node:fs/promises";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  isJidBroadcast,
  isJidGroup,
  isLidUser,
  isPnUser,
  jidDecode,
  normalizeMessageContent,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import { pino } from "pino";
import type { Entrante } from "./puente.ts";
import { matrizQR } from "./qr.ts";
import type { Foto } from "./supabase.ts";

const TIPOS_FOTO = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Lo que el puente necesita de un mensaje de Baileys. Separado para poder probarlo sin WhatsApp. */
export async function leerMensaje(
  msg: WAMessage,
  descargar: (msg: WAMessage) => Promise<Buffer>,
): Promise<Omit<Entrante, "telefono"> | null> {
  const contenido = normalizeMessageContent(msg.message);
  if (!contenido) return null;
  const imagen = contenido.imageMessage ?? (contenido.documentMessage?.mimetype?.startsWith("image/") ? contenido.documentMessage : null);
  const texto = contenido.conversation ?? contenido.extendedTextMessage?.text ?? imagen?.caption ?? "";

  let foto: Foto | null = null;
  if (imagen) {
    const tipo = (imagen.mimetype ?? "image/jpeg").split(";")[0]!;
    if (TIPOS_FOTO.has(tipo)) foto = { mediaType: tipo as Foto["mediaType"], datos: await descargar(msg) };
  }
  const otro =
    !foto && !texto
      ? contenido.audioMessage
        ? "audio"
        : contenido.videoMessage
          ? "video"
          : contenido.stickerMessage
            ? "sticker"
            : contenido.documentMessage
              ? "documento"
              : null
      : null;
  if (!foto && !texto && !otro) return null; // reacciones, encuestas, avisos del sistema…
  return { texto, foto, otro };
}

/** Por qué terminó una conexión: no se escaneó el QR a tiempo, la desvincularon, u otro proceso la tomó. */
export type Fin = "vencido" | "desvinculado" | "reemplazado";

export interface OpcionesConexion {
  /** Carpeta donde Baileys guarda la sesión vinculada de esta empresa (las credenciales del QR). Fuera de git. */
  carpeta: string;
  alRecibir: (entrante: Entrante) => Promise<void>;
  /** Quedó conectada con ese número. */
  alConectar: (numero: string | null) => void;
  /** Terminó por su cuenta y no va a reconectar. No se llama al cerrarla o desvincularla desde aquí. */
  alTerminar: (fin: Fin) => void;
  /** Tiempo para escanear el QR antes de dejar de mostrarlo. */
  limiteMs?: number;
  log?: (texto: string) => void;
}

export interface Conexion {
  estado(): { estado: "vinculando" | "conectado" | "reconectando"; numero: string | null; qr: string[] | null };
  /** Con `imagen`, sale la imagen con el texto de pie. */
  enviar(telefono: string, texto: string, imagen?: Buffer): Promise<void>;
  escribiendo(telefono: string, activo: boolean): Promise<void>;
  /** Si ese número tiene WhatsApp. Ante la duda, sí: se intenta igual. */
  existe(telefono: string): Promise<boolean>;
  /** Corta la conexión y deja guardada la sesión, para volver a abrirla sin QR. */
  cerrar(): Promise<void>;
  /** Cierra la sesión en WhatsApp y borra las credenciales. */
  desvincular(): Promise<void>;
}

export const LIMITE_QR_MS = 3 * 60 * 1000;

/**
 * Conecta el número de una empresa con Baileys (vinculado por QR, como WhatsApp Web) y entrega cada mensaje
 * privado que llega. Ignora grupos, estados, difusiones, mensajes propios y los que llegaron antes de partir.
 */
export function conectarWhatsApp(opciones: OpcionesConexion): Conexion {
  const { carpeta, alRecibir, alConectar, alTerminar, log = console.log } = opciones;
  const logger = pino({ level: process.env.WHATSAPP_LOG ?? "warn" });
  const inicio = Math.floor(Date.now() / 1000) - 30;
  /** Teléfono → chat al que se responde (WhatsApp ahora identifica los chats por LID). */
  const chats = new Map<string, string>();
  const vistos = new Set<string>();
  let sock: WASocket | null = null;
  let intentos = 0;
  let conectado = false;
  /** Ya escanearon el QR alguna vez: hay credenciales y se puede reconectar sin él. */
  let vinculada = false;
  let qr: string[] | null = null;
  let detenida = false;
  let borrada = false;
  let reintento: NodeJS.Timeout | null = null;

  const limite = setTimeout(() => {
    if (!vinculada) void terminar("vencido");
  }, opciones.limiteMs ?? LIMITE_QR_MS);

  const numero = () => (conectado ? (jidDecode(sock?.user?.id)?.user ?? null) : null);

  function detener() {
    detenida = true;
    conectado = false;
    qr = null;
    clearTimeout(limite);
    if (reintento) clearTimeout(reintento);
  }

  async function borrar() {
    borrada = true;
    await rm(carpeta, { recursive: true, force: true }).catch((e) => log(`No pude borrar la sesión: ${e}`));
  }

  async function terminar(fin: Fin) {
    if (detenida) return;
    detener();
    await sock?.end(undefined);
    // Si otro proceso tomó la misma sesión, las credenciales siguen sirviendo.
    if (fin !== "reemplazado") await borrar();
    alTerminar(fin);
  }

  async function telefonoDe(actual: WASocket, msg: WAMessage): Promise<string | null> {
    const { remoteJid, remoteJidAlt } = msg.key;
    for (const jid of [remoteJid, remoteJidAlt]) {
      if (jid && isPnUser(jid)) return jidDecode(jid)?.user ?? null;
    }
    if (remoteJid && isLidUser(remoteJid)) {
      const pn = await actual.signalRepository.lidMapping.getPNForLID(remoteJid).catch(() => null);
      if (pn) return jidDecode(pn)?.user ?? null;
    }
    return null;
  }

  function reintentar(motivo: string) {
    if (detenida) return;
    const espera = Math.min(30_000, 1000 * 2 ** intentos++);
    log(`${motivo}. Reconecto en ${espera / 1000} s`);
    reintento = setTimeout(abrir, espera);
  }

  function abrir() {
    conectar().catch((e) => reintentar(`No pude conectar: ${(e as Error).message}`));
  }

  async function conectar() {
    await mkdir(carpeta, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(carpeta);
    if (detenida) return;
    vinculada = Boolean(state.creds.me?.id);
    const actual = makeWASocket({
      auth: state,
      logger,
      browser: Browsers.ubuntu("MODUAR"),
      markOnlineOnConnect: false,
      // Se deja la sincronización inicial por defecto: Baileys la necesita para saber el teléfono de cada LID.
      // Esos mensajes llegan como "append", no como "notify", así que el puente no los responde.
    });
    sock = actual;

    actual.ev.on("creds.update", () => {
      if (state.creds.me?.id) vinculada = true;
      if (!borrada) void saveCreds().catch((e) => log(`No pude guardar la sesión: ${e}`));
    });

    actual.ev.on("connection.update", ({ connection, lastDisconnect, qr: texto }) => {
      if (detenida || sock !== actual) return;
      if (texto) qr = matrizQR(texto);
      if (connection === "open") {
        intentos = 0;
        conectado = true;
        vinculada = true;
        qr = null;
        clearTimeout(limite);
        alConectar(numero());
      }
      if (connection === "close") {
        conectado = false;
        qr = null;
        const codigo = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        // Desvincularon el número desde el celular: las credenciales ya no sirven.
        if (codigo === DisconnectReason.loggedOut) return void terminar("desvinculado");
        if (codigo === DisconnectReason.connectionReplaced) return void terminar("reemplazado");
        reintentar(`WhatsApp desconectado (${codigo ?? "sin código"})`);
      }
    });

    actual.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        const jid = msg.key.remoteJid;
        if (!jid || msg.key.fromMe || isJidGroup(jid) || isJidBroadcast(jid) || jid.endsWith("@newsletter")) continue;
        if (Number(msg.messageTimestamp ?? 0) < inicio) continue;
        // Un reintento de descifrado puede entregar el mismo mensaje dos veces: un solo turno.
        if (msg.key.id) {
          if (vistos.has(msg.key.id)) continue;
          vistos.add(msg.key.id);
          if (vistos.size > 2000) vistos.delete(vistos.values().next().value!);
        }
        try {
          const telefono = await telefonoDe(actual, msg);
          if (!telefono) continue;
          const datos = await leerMensaje(msg, (m) =>
            downloadMediaMessage(m, "buffer", {}, { logger, reuploadRequest: actual.updateMediaMessage }),
          );
          if (!datos) continue;
          chats.set(telefono, jid);
          await actual.readMessages([msg.key]).catch(() => {});
          await alRecibir({ telefono, ...datos });
        } catch (e) {
          logger.error({ err: e }, "no se pudo leer un mensaje");
        }
      }
    });
  }

  abrir();

  const destino = (telefono: string) => chats.get(telefono) ?? `${telefono}@s.whatsapp.net`;
  const abierto = () => {
    if (!sock || !conectado) throw new Error("WhatsApp no está conectado");
    return sock;
  };
  return {
    estado: () => ({ estado: conectado ? "conectado" : vinculada ? "reconectando" : "vinculando", numero: numero(), qr }),
    async enviar(telefono, texto, imagen) {
      if (!imagen) {
        await abierto().sendMessage(destino(telefono), { text: texto });
        return;
      }
      // Un pie muy largo se corta: el texto va antes, aparte.
      if (texto.length > 1024) await abierto().sendMessage(destino(telefono), { text: texto });
      await abierto().sendMessage(destino(telefono), { image: imagen, ...(texto.length <= 1024 && { caption: texto }) });
    },
    async escribiendo(telefono, activo) {
      await abierto().sendPresenceUpdate(activo ? "composing" : "paused", destino(telefono));
    },
    async existe(telefono) {
      if (chats.has(telefono)) return true;
      const r = await abierto().onWhatsApp(telefono).catch(() => undefined);
      // Responde una lista vacía cuando el número no tiene cuenta.
      return r === undefined || r.some((x) => x.exists);
    },
    async cerrar() {
      detener();
      await sock?.end(undefined);
    },
    async desvincular() {
      const enLinea = conectado;
      detener();
      // Sin conexión no se puede avisar a WhatsApp: el dispositivo queda en la lista del celular hasta que lo borren ahí.
      if (enLinea) await sock?.logout().catch((e) => log(`WhatsApp no confirmó la desvinculación: ${e}`));
      await sock?.end(undefined);
      await borrar();
    },
  };
}
