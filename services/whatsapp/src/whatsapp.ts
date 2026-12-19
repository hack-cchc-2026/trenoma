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
import qrcode from "qrcode-terminal";
import type { Entrante } from "./puente.ts";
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

export interface OpcionesWhatsApp {
  /** Carpeta donde Baileys guarda la sesión vinculada (las credenciales del QR). Fuera de git. */
  carpeta: string;
  alRecibir: (entrante: Entrante) => Promise<void>;
  log?: (texto: string) => void;
}

/**
 * Conecta un número con Baileys (vinculado por QR, como WhatsApp Web) y entrega cada mensaje privado
 * que llega. Ignora grupos, estados, difusiones, mensajes propios y los que llegaron antes de partir.
 */
export async function conectarWhatsApp({ carpeta, alRecibir, log = console.log }: OpcionesWhatsApp) {
  await mkdir(carpeta, { recursive: true });
  const logger = pino({ level: process.env.WHATSAPP_LOG ?? "warn" });
  const inicio = Math.floor(Date.now() / 1000) - 30;
  /** Teléfono → chat al que se responde (WhatsApp ahora identifica los chats por LID). */
  const chats = new Map<string, string>();
  let sock: WASocket;
  let intentos = 0;
  let conectado = false;

  async function telefonoDe(msg: WAMessage): Promise<string | null> {
    const { remoteJid, remoteJidAlt } = msg.key;
    for (const jid of [remoteJid, remoteJidAlt]) {
      if (jid && isPnUser(jid)) return jidDecode(jid)?.user ?? null;
    }
    if (remoteJid && isLidUser(remoteJid)) {
      const pn = await sock.signalRepository.lidMapping.getPNForLID(remoteJid).catch(() => null);
      if (pn) return jidDecode(pn)?.user ?? null;
    }
    return null;
  }

  async function abrir() {
    const { state, saveCreds } = await useMultiFileAuthState(carpeta);
    sock = makeWASocket({
      auth: state,
      logger,
      browser: Browsers.ubuntu("MODUAR"),
      markOnlineOnConnect: false,
      // Se deja la sincronización inicial por defecto: Baileys la necesita para saber el teléfono de cada LID.
      // Esos mensajes llegan como "append", no como "notify", así que el puente no los responde.
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        log("Escanea este QR desde WhatsApp → Dispositivos vinculados → Vincular un dispositivo:");
        qrcode.generate(qr, { small: true });
      }
      if (connection === "open") {
        intentos = 0;
        conectado = true;
        log(`WhatsApp conectado como ${jidDecode(sock.user?.id)?.user ?? "?"}`);
      }
      if (connection === "close") {
        conectado = false;
        const codigo = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (codigo === DisconnectReason.loggedOut) {
          // Las credenciales ya no sirven: se borran y se muestra un QR nuevo para vincular de nuevo.
          log("WhatsApp cerró la sesión de este dispositivo. Vincula de nuevo con el QR que viene.");
          setTimeout(
            () =>
              void rm(carpeta, { recursive: true, force: true })
                .then(() => mkdir(carpeta, { recursive: true }))
                .then(abrir)
                .catch((e) => log(`No pude reiniciar la sesión: ${e}`)),
            2000,
          );
          return;
        }
        if (codigo === DisconnectReason.connectionReplaced) {
          log("Otro proceso abrió la misma sesión de WhatsApp. Este se detiene.");
          process.exit(1);
        }
        const espera = Math.min(30_000, 1000 * 2 ** intentos++);
        log(`WhatsApp desconectado (${codigo ?? "sin código"}). Reconecto en ${espera / 1000} s`);
        setTimeout(() => void abrir().catch((e) => log(`No pude reconectar: ${e}`)), espera);
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        const jid = msg.key.remoteJid;
        if (!jid || msg.key.fromMe || isJidGroup(jid) || isJidBroadcast(jid) || jid.endsWith("@newsletter")) continue;
        if (Number(msg.messageTimestamp ?? 0) < inicio) continue;
        try {
          const telefono = await telefonoDe(msg);
          if (!telefono) continue;
          const datos = await leerMensaje(msg, (m) =>
            downloadMediaMessage(m, "buffer", {}, { logger, reuploadRequest: sock.updateMediaMessage }),
          );
          if (!datos) continue;
          chats.set(telefono, jid);
          await sock.readMessages([msg.key]).catch(() => {});
          await alRecibir({ telefono, ...datos });
        } catch (e) {
          logger.error({ err: e }, "no se pudo leer un mensaje");
        }
      }
    });
  }

  await abrir();

  const destino = (telefono: string) => chats.get(telefono) ?? `${telefono}@s.whatsapp.net`;
  return {
    /** Si está vinculado y el número del agente (el del chip). */
    vinculo: () => ({ conectado, numero: conectado ? (jidDecode(sock.user?.id)?.user ?? null) : null }),
    async enviar(telefono: string, texto: string) {
      await sock.sendMessage(destino(telefono), { text: texto });
    },
    async escribiendo(telefono: string, activo: boolean) {
      await sock.sendPresenceUpdate(activo ? "composing" : "paused", destino(telefono));
    },
    async cerrar() {
      await sock.end(undefined);
    },
  };
}
