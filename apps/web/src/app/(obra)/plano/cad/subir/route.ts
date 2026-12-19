import { API, LIMITE_CAD_BYTES } from "@trenoma/contracts";
import { ErrorCadWeb, revisarArchivoCad, subirDibujoCad } from "@/lib/cad/api";
import { errorApi, jwtSesion } from "@/lib/chat/sesion-api";
import { obraActual } from "@/lib/obra";
import { obtenerSesion } from "@/lib/sesion";

/**
 * Subida de un plano CAD (contrato `API.subirDibujoCad`): multipart con `archivo` (.dwg o .dxf) y `obra_id`.
 * Revisa la sesión y que la obra sea de la persona, y reenvía el archivo a PLANO con su token.
 * Responde `ResumenDibujoCad`.
 */
export async function POST(request: Request) {
  const token = await obtenerSesion();
  if (!token) return errorApi(401, "sin_sesion", "Tu sesión venció. Vuelve a entrar.");
  if (!API.subirDibujoCad.roles.includes(token.rol)) return errorApi(403, "sin_permiso", "Solo la jefa de obra y la oficina técnica suben planos CAD.");

  const base = process.env.PLANO_URL;
  const jwt = await jwtSesion();
  if (!base || !jwt) return errorApi(409, "estado_invalido", "El servicio de planos no está conectado en este sitio.");

  const datos = await request.formData().catch(() => null);
  const archivo = datos?.get("archivo");
  const pedida = datos?.get("obra_id");
  if (!(archivo instanceof File)) return errorApi(400, "entrada_invalida", "Elige un plano .dwg o .dxf.");
  const problema = revisarArchivoCad(archivo, LIMITE_CAD_BYTES);
  if (problema) return errorApi(400, "entrada_invalida", problema);
  // Solo una obra de la persona (con su sesión, la base no le muestra las de otra empresa).
  const obra = typeof pedida === "string" && pedida ? await obraActual(pedida) : null;
  if (!obra || obra.id !== pedida) return errorApi(404, "no_existe", "No encontramos esa construcción en tu empresa.");

  try {
    return Response.json(await subirDibujoCad({ obraId: obra.id, token: jwt, base, archivo }));
  } catch (e) {
    if (e instanceof ErrorCadWeb) return errorApi(e.status >= 400 && e.status < 600 ? e.status : 502, e.codigo === "red" || e.codigo === "respuesta_invalida" || e.codigo === "tiempo" ? "interno" : e.codigo, e.message);
    throw e;
  }
}
