import type { ModelMessage } from "ai";
import { z } from "zod";
import { ErrorAgente } from "./errores.ts";

const MAX_MENSAJES = 20;

const Mensaje = z.object({
  role: z.string(),
  parts: z.array(z.looseObject({ type: z.string() })),
  /** Ruta en Storage de la foto del mensaje, que ya subió la app. */
  metadata: z.object({ foto_id: z.string().optional().catch(undefined) }).optional().catch(undefined),
});
const Texto = z.object({ text: z.string().max(4000) });
/** Solo fotos incluidas en el mensaje: con un enlace, el servicio saldría a descargar lo que diga el usuario. */
const FotoAdjunta = z.object({
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  url: z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
});

export interface Conversacion {
  mensajes: ModelMessage[];
  /** Lo que escribió la persona en cada mensaje. */
  frases: string[];
  /** La ruta de cada foto, o null si no viene, en el orden en que las ve el modelo. */
  fotos: (string | null)[];
}

/**
 * Convierte los mensajes del chat en los del modelo. El cliente los puede alterar, así que pasa solo
 * lo que dijo la persona y el texto del agente: ni mensajes de sistema ni resultados de herramientas.
 */
export function leerMensajes(entrada: unknown[]): Conversacion {
  const mensajes: ModelMessage[] = [];
  const frases: string[] = [];
  const fotos: (string | null)[] = [];

  for (const crudo of entrada.slice(-MAX_MENSAJES)) {
    const { role, parts, metadata } = leer(Mensaje, crudo, "El mensaje no tiene el formato del chat");
    const textos = parts
      .filter((p) => p.type === "text")
      .map((p) => leer(Texto, p, "El mensaje es muy largo. Usa hasta 4.000 caracteres").text.trim())
      .filter(Boolean);

    if (role === "assistant" && textos.length > 0) {
      mensajes.push({ role, content: textos.join("\n") });
    }
    if (role === "user") {
      const nuevas = parts
        .filter((p) => p.type === "file")
        .map((p) => leer(FotoAdjunta, p, "La foto debe ser JPG, PNG o WebP e ir dentro del mensaje"));
      if (textos.length + nuevas.length === 0) continue;
      frases.push(textos.join("\n"));
      mensajes.push({
        role,
        content: [
          ...nuevas.flatMap(({ mediaType, url }, i) => [
            { type: "text" as const, text: `Foto ${fotos.push(i === 0 ? (metadata?.foto_id ?? null) : null)}:` },
            { type: "file" as const, mediaType, data: url.slice(url.indexOf(",") + 1) },
          ]),
          ...textos.map((text) => ({ type: "text" as const, text })),
        ],
      });
    }
  }

  if (mensajes.at(-1)?.role !== "user") throw new ErrorAgente("entrada_invalida", "Falta una foto o una frase");
  return { mensajes, frases, fotos };
}

function leer<T>(esquema: z.ZodType<T>, valor: unknown, mensaje: string): T {
  const r = esquema.safeParse(valor);
  if (!r.success) throw new ErrorAgente("entrada_invalida", mensaje);
  return r.data;
}
