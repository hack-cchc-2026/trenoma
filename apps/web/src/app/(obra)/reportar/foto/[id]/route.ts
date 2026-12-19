import { API } from "@trenoma/contracts";
import { fotoEjemplo } from "@/lib/chat/fotos";
import { errorApi, sesionApi } from "@/lib/chat/sesion-api";

/** Muestra una foto del modo de ejemplo. Solo la ve alguien de la misma empresa. */
export async function GET(_request: Request, { params }: RouteContext<"/reportar/foto/[id]">) {
  const token = await sesionApi(API.listarHallazgos.roles);
  if (token instanceof Response) return token;
  const foto = fotoEjemplo((await params).id, token);
  if (!foto) return errorApi(404, "no_existe", "La foto ya no está. En modo de ejemplo se borran al reiniciar la app.");
  return new Response(foto.datos, { headers: { "Content-Type": foto.tipo, "Cache-Control": "private, max-age=3600" } });
}
