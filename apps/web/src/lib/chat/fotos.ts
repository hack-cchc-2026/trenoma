import "server-only";
import type { FotoSubida, Token } from "@trenoma/contracts";
import { randomUUID } from "node:crypto";
import { configSupabase } from "@/lib/entorno";
import { crearSupabase } from "@/lib/supabase";
import { EXTENSION, esTipoFoto } from "./foto-reglas.ts";

/** Ruta donde la app sirve las fotos del modo de ejemplo. */
export const RUTA_FOTOS_EJEMPLO = "/reportar/foto";

interface FotoGuardada {
  empresa_id: string;
  tipo: string;
  datos: ArrayBuffer;
}

// Modo de ejemplo: las fotos viven en memoria del servidor y se pierden al reiniciarlo.
// Se guardan en globalThis para que sobrevivan a la recarga en caliente de `next dev`.
const MAX_FOTOS_EJEMPLO = 60;
const memoria = ((globalThis as { __fotosEjemplo?: Map<string, FotoGuardada> }).__fotosEjemplo ??= new Map());

export class ErrorFoto extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ErrorFoto";
  }
}

/** Guarda la foto y devuelve su id y una URL para verla. La foto ya pasó por `revisarFoto`. */
export async function guardarFoto(foto: File, token: Token, obraId: string): Promise<FotoSubida> {
  if (!esTipoFoto(foto.type)) throw new ErrorFoto("Tipo de foto no aceptado.", 400);
  const id = randomUUID();

  if (!configSupabase()) {
    if (memoria.size >= MAX_FOTOS_EJEMPLO) memoria.delete(memoria.keys().next().value!);
    memoria.set(id, { empresa_id: token.empresa_id, tipo: foto.type, datos: await foto.arrayBuffer() });
    return { foto_id: id, foto_url: `${RUTA_FOTOS_EJEMPLO}/${id}` };
  }

  // Supabase Storage, con la sesión del usuario: las reglas del bucket deciden quién escribe.
  // La carpeta parte por empresa_id (del token, nunca del cliente) para que las reglas puedan filtrar.
  const bucket = process.env.FOTOS_BUCKET || "fotos";
  const ruta = `${token.empresa_id}/${obraId}/${id}.${EXTENSION[foto.type]}`;
  const supabase = await crearSupabase();
  const subida = await supabase.storage.from(bucket).upload(ruta, foto, { contentType: foto.type, upsert: false });
  if (subida.error) {
    console.error("[fotos] no se pudo subir a Supabase Storage:", subida.error.message);
    throw new ErrorFoto(`No se pudo guardar la foto en Supabase Storage (bucket "${bucket}").`, 502);
  }
  // URL firmada por 7 días: alcanza para la demo. Cuando DATOS guarde los hallazgos, conviene guardar la ruta y firmar al mostrar.
  const firmada = await supabase.storage.from(bucket).createSignedUrl(ruta, 60 * 60 * 24 * 7);
  if (firmada.error) throw new ErrorFoto("La foto se guardó, pero no se pudo generar su enlace.", 502);
  return { foto_id: ruta, foto_url: firmada.data.signedUrl };
}

/** Foto del modo de ejemplo, solo para la misma empresa. */
export function fotoEjemplo(id: string, token: Token): FotoGuardada | null {
  const foto = memoria.get(id);
  return foto && foto.empresa_id === token.empresa_id ? foto : null;
}
