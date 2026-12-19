/**
 * Lo que hace el celular antes de mandar el reporte: achicar la foto y subirla.
 * Solo corre en el navegador.
 */
import { ErrorApi, FotoSubida } from "@trenoma/contracts";
import { medidasReducidas, MENSAJE_FOTO, revisarFoto } from "./foto-reglas.ts";

export const RUTA_CHAT = "/reportar/chat";
export const RUTA_SUBIR_FOTO = "/reportar/foto";

/**
 * Achica la foto a 1600 px de lado mayor en JPEG, respetando la orientación de la cámara.
 * Si el navegador no puede leerla (por ejemplo HEIC fuera de Safari), sube la original.
 */
export async function reducirFoto(foto: File): Promise<File> {
  try {
    const imagen = await createImageBitmap(foto, { imageOrientation: "from-image" });
    const { ancho, alto } = medidasReducidas(imagen.width, imagen.height);
    if (ancho === imagen.width && foto.type === "image/jpeg" && foto.size < 1_500_000) {
      imagen.close();
      return foto;
    }
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    lienzo.getContext("2d")!.drawImage(imagen, 0, 0, ancho, alto);
    imagen.close();
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.82));
    if (!blob) return foto;
    const nombre = foto.name.replace(/\.[^.]+$/, "") || "foto";
    return new File([blob], `${nombre}.jpg`, { type: "image/jpeg" });
  } catch {
    return foto;
  }
}

export class ErrorSubida extends Error {
  override name = "ErrorSubida";
}

const SIN_SENAL = "No se pudo subir la foto. Revisa la señal y vuelve a intentar.";

/** Sube la foto (contrato `API.subirFoto`) y devuelve su id y URL. */
export async function subirFoto(foto: File, obraId: string, signal?: AbortSignal): Promise<FotoSubida> {
  const problema = revisarFoto(foto);
  if (problema) throw new ErrorSubida(MENSAJE_FOTO[problema]);
  const datos = new FormData();
  datos.set("foto", foto);
  datos.set("obra_id", obraId);
  let res: Response;
  try {
    res = await fetch(RUTA_SUBIR_FOTO, { method: "POST", body: datos, signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ErrorSubida(SIN_SENAL);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    throw new ErrorSubida(error.success ? error.data.error.mensaje : SIN_SENAL);
  }
  const subida = FotoSubida.safeParse(cuerpo);
  if (!subida.success) throw new ErrorSubida(SIN_SENAL);
  return subida.data;
}

/** Código del error de useChat (`agente_en_pausa`, `sin_sesion`…), o null si no vino del servicio. */
export function codigoDeError(error: Error): string | null {
  try {
    const cuerpo = ErrorApi.safeParse(JSON.parse(error.message));
    if (cuerpo.success) return cuerpo.data.error.codigo;
  } catch {
    // No era JSON.
  }
  return null;
}

/** Mensaje para la persona a partir del error de useChat (el cuerpo de la respuesta viene en `message`). */
export function mensajeDeError(error: Error): string {
  try {
    const cuerpo = ErrorApi.safeParse(JSON.parse(error.message));
    if (cuerpo.success) return cuerpo.data.error.mensaje;
  } catch {
    // No era JSON.
  }
  return "No pude responder. Revisa la señal y vuelve a intentar.";
}
