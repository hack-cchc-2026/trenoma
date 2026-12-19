/**
 * El agente solo acepta la foto dentro del mensaje, como `data:` en JPG, PNG o WebP (no descarga enlaces).
 * La app guarda la foto aparte y el mensaje trae su URL; antes de reenviar, se cambia cada URL por su contenido.
 * Sin dependencias de Next, para probarlo solo.
 */

/** Tipos que acepta el agente (services/agente/src/mensajes.ts). */
export const TIPOS_AGENTE = ["image/jpeg", "image/png", "image/webp"] as const;

/** Tope del agente para la foto. */
export const MAX_BYTES_AGENTE = 7 * 1024 * 1024;

/** Fotos que se mandan por mensaje, partiendo por las últimas. Las anteriores ya quedaron en su hallazgo. */
export const MAX_FOTOS_AGENTE = 4;

/**
 * Tope de todas las fotos juntas, ya en base64. El agente acepta 10 MB por petición (services/agente/src/app.ts):
 * cabe una foto de `MAX_BYTES_AGENTE` y quedan unos 500 KB para los textos.
 */
export const MAX_BASE64_AGENTE = 9.4 * 1024 * 1024;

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
 * El chat manda la conversación entera cada vez: se dejan solo las últimas fotos que caben, o después de
 * varios reportes el agente rechazaría todo.
 */
export async function fotosParaAgente(mensajes: unknown[], leer: LeerFoto): Promise<unknown[]> {
  const esFoto = (p: Parte) => p?.type === "file" && typeof p.url === "string";
  const ultimas = mensajes.flatMap((m) => partesDe(m)?.filter(esFoto) ?? []).slice(-MAX_FOTOS_AGENTE);
  const leidas = await Promise.all(
    ultimas.map(async (p): Promise<Parte | null> => {
      if ((p.url as string).startsWith("data:")) return p;
      const foto = await leer(p.url as string).catch(() => null);
      const url = foto && dataUrl(foto);
      return url ? { ...p, url, mediaType: foto.tipo } : null;
    }),
  );

  const listas = new Map<Parte, Parte>();
  let espacio = MAX_BASE64_AGENTE;
  for (let i = ultimas.length - 1; i >= 0; i--) {
    const lista = leidas[i];
    if (!lista) continue;
    espacio -= (lista.url as string).length;
    if (espacio < 0) break;
    listas.set(ultimas[i]!, lista);
  }

  return mensajes.map((m) => {
    const partes = partesDe(m);
    if (!partes) return m;
    return { ...(m as object), parts: partes.flatMap((p) => (esFoto(p) ? (listas.get(p) ?? []) : [p])) };
  });
}

function partesDe(m: unknown): Parte[] | null {
  const partes = m && typeof m === "object" ? (m as { parts?: unknown }).parts : null;
  return Array.isArray(partes) ? partes : null;
}
