/**
 * Reglas de la foto de terreno, sin dependencias: las usan la pantalla y el servidor.
 */

/** Tipos que se aceptan. HEIC es el formato por defecto del iPhone. */
export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;

/** Tope por foto, ya achicada en el celular. Una foto sin achicar de un celular nuevo pesa 3 a 8 MB. */
export const MAX_BYTES_FOTO = 10 * 1024 * 1024;

/** Lado mayor al que se achica la foto antes de subirla: suficiente para que el modelo la lea y liviana para 4G. */
export const LADO_MAX_FOTO = 1600;

export const EXTENSION: Record<(typeof TIPOS_FOTO)[number], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export type ProblemaFoto = "sin_foto" | "tipo" | "pesada";

export const MENSAJE_FOTO: Record<ProblemaFoto, string> = {
  sin_foto: "No llegó ninguna foto. Vuelve a elegirla.",
  tipo: "Ese archivo no es una foto. Usa JPG, PNG, WEBP o HEIC.",
  pesada: "La foto pesa más de 10 MB. Sácala de nuevo o elige otra.",
};

export function esTipoFoto(tipo: string): tipo is (typeof TIPOS_FOTO)[number] {
  return (TIPOS_FOTO as readonly string[]).includes(tipo);
}

/** Revisa tipo y peso. null si sirve. */
export function revisarFoto(archivo: { type: string; size: number } | null | undefined): ProblemaFoto | null {
  if (!archivo || archivo.size === 0) return "sin_foto";
  if (!esTipoFoto(archivo.type)) return "tipo";
  if (archivo.size > MAX_BYTES_FOTO) return "pesada";
  return null;
}

/** Medidas para achicar sin deformar. Si ya es chica, queda igual. */
export function medidasReducidas(ancho: number, alto: number, ladoMax = LADO_MAX_FOTO): { ancho: number; alto: number } {
  const mayor = Math.max(ancho, alto);
  if (mayor <= ladoMax) return { ancho, alto };
  const f = ladoMax / mayor;
  return { ancho: Math.round(ancho * f), alto: Math.round(alto * f) };
}
