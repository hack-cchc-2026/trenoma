/**
 * Mensajes del chat de terreno. Se comparten entre la pantalla y el servidor, sin React ni Next.
 */
import type { Hallazgo, ZonaMarcada } from "@trenoma/contracts";
import type { FileUIPart, UIMessage } from "ai";

/** Metadatos del mensaje del capataz. */
export interface MetaMensaje {
  /** El id de la foto subida, para que el agente cree el hallazgo con ella. */
  foto_id?: string;
  /** 3.31 · Recinto que marcó en el plano. */
  zona?: ZonaMarcada;
  /** 3.31 · Respondió tocando el mapa que pidió el agente: el texto lo puso la app. */
  solo_zona?: boolean;
}

/** Partes de datos que puede mandar el agente además del texto. */
export type DatosChat = {
  /** Hallazgo que propuso el agente. Se muestra como propuesta hasta que la jefa de obra lo aprueba. */
  hallazgo: Hallazgo;
  /** Aviso del servidor, por ejemplo que el agente no está conectado y la respuesta es de ejemplo. */
  aviso: string;
};

export type MensajeObra = UIMessage<MetaMensaje, DatosChat>;

/** Texto del mensaje, uniendo sus partes de texto. */
export function textoDe(mensaje: Pick<UIMessage, "parts">): string {
  return mensaje.parts
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("")
    .trim();
}

/** Primera imagen adjunta, si hay. */
export function fotoDe(mensaje: Pick<UIMessage, "parts">): FileUIPart | null {
  for (const p of mensaje.parts) {
    if (p.type === "file" && p.mediaType.startsWith("image")) return p;
  }
  return null;
}

/** El último mensaje del capataz. */
export function ultimoDelUsuario<M extends Pick<UIMessage, "role" | "parts">>(mensajes: readonly M[]): M | null {
  for (let i = mensajes.length - 1; i >= 0; i--) {
    if (mensajes[i]!.role === "user") return mensajes[i]!;
  }
  return null;
}

/**
 * URL de la foto que mandó el capataz antes de la respuesta `i`. El agente real devuelve el hallazgo con
 * `foto_url: null`, y sin esto la tarjeta diría «Sin foto» justo al lado de la foto recién enviada.
 * Si la persona respondió tocando el mapa (3.31), la foto va en su mensaje de antes.
 */
export function fotoAntesDe(mensajes: readonly Pick<UIMessage<MetaMensaje>, "role" | "parts" | "metadata">[], i: number): string | undefined {
  for (let j = i - 1; j >= 0; j--) {
    if (mensajes[j]!.role === "user" && !mensajes[j]!.metadata?.solo_zona) return fotoDe(mensajes[j]!)?.url;
  }
  return undefined;
}
