import { API } from "@trenoma/contracts";
import { MENSAJE_FOTO, revisarFoto } from "@/lib/chat/foto-reglas";
import { ErrorFoto, guardarFoto } from "@/lib/chat/fotos";
import { errorApi, sesionApi } from "@/lib/chat/sesion-api";

/**
 * Subida de la foto de terreno (contrato `API.subirFoto`): multipart con el campo `foto` y `obra_id`.
 * Responde `FotoSubida`. Con Supabase la guarda en Storage; en modo de ejemplo, en memoria.
 */
export async function POST(request: Request) {
  const token = await sesionApi(API.subirFoto.roles);
  if (token instanceof Response) return token;

  const datos = await request.formData().catch(() => null);
  const foto = datos?.get("foto");
  const obraId = datos?.get("obra_id");
  if (typeof obraId !== "string" || !obraId.trim()) return errorApi(400, "entrada_invalida", "Falta la obra.");
  const archivo = foto instanceof File ? foto : null;
  const problema = revisarFoto(archivo);
  if (problema) return errorApi(400, "entrada_invalida", MENSAJE_FOTO[problema]);

  try {
    return Response.json(API.subirFoto.salida.parse(await guardarFoto(archivo!, token, obraId.trim())));
  } catch (e) {
    if (e instanceof ErrorFoto) return errorApi(e.status, "interno", e.message);
    throw e;
  }
}
