/**
 * El agente solo acepta la foto dentro del mensaje, como `data:` en JPG, PNG o WebP (no descarga enlaces).
 * La app guarda la foto aparte y el mensaje trae su URL; antes de reenviar, se cambia cada URL por su contenido.
 * Sin dependencias de Next, para probarlo solo.
 */

/** Tipos que acepta el agente (services/agente/src/mensajes.ts). */
export const TIPOS_AGENTE = ["image/jpeg", "image/png", "image/webp"] as const;

/** Tope del agente para la foto. */
export const MAX_BYTES_AGENTE = 7 * 1024 * 1024;

export interface FotoLeida {
  tipo: string;
  datos: ArrayBuffer;
}

/** Lee una foto guardada por la app a partir de su URL. null si no es de la app o ya no está. */
export type LeerFoto = (url: string) => Promise<FotoLeida | null>;

export function dataUrl({ tipo, datos }: FotoLeida): string | null {
  if (!(TIPOS_AGENTE as readonly string[]).includes(tipo) || datos.byteLength > MAX_BYTES_AGENTE) return null;
  return `data:${tipo};base64,${Buffer.from(datos).toString("base64")}`;
}

type Parte = { type?: unknown; url?: unknown; mediaType?: unknown };

/**
 * Cambia las fotos de los mensajes por `data:`. Las que no se pueden leer o el agente no acepta
 * (HEIC, muy pesadas, de otro sitio) se quitan del mensaje; la frase sigue.
 */
export async function fotosParaAgente(mensajes: unknown[], leer: LeerFoto): Promise<unknown[]> {
  return Promise.all(
    mensajes.map(async (m) => {
      if (!m || typeof m !== "object" || !Array.isArray((m as { parts?: unknown }).parts)) return m;
      const partes = await Promise.all(
        ((m as { parts: Parte[] }).parts).map(async (p) => {
          if (!p || p.type !== "file" || typeof p.url !== "string") return p;
          if (p.url.startsWith("data:")) return p;
          const foto = await leer(p.url).catch(() => null);
          const url = foto && dataUrl(foto);
          return url ? { ...p, url, mediaType: foto.tipo } : null;
        }),
      );
      return { ...m, parts: partes.filter((p) => p !== null) };
    }),
  );
}
