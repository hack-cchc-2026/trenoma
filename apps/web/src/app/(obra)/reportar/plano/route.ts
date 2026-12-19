import { API } from "@trenoma/contracts";
import { errorApi, sesionApi } from "@/lib/chat/sesion-api";
import { ErrorPlano } from "@/lib/plano/api";
import { planoParaMarcar } from "@/lib/plano/servidor";

/** 3.31 · El plano de la obra, para marcar la zona de un reporte. Se pide al abrir el mapa, no con la pantalla. */
export async function GET(request: Request) {
  const token = await sesionApi(API.chat.roles);
  if (token instanceof Response) return token;
  const obra = new URL(request.url).searchParams.get("obra");
  if (!obra) return errorApi(400, "entrada_invalida", "Falta la obra.");
  try {
    return Response.json(await planoParaMarcar(obra), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErrorPlano) return errorApi(e.codigo === "no_existe" ? 404 : 502, e.codigo === "no_existe" ? "no_existe" : "interno", e.message);
    console.error("[plano] no se pudo traer para marcar la zona:", e);
    return errorApi(500, "interno", "No se pudo traer el plano. Vuelve a intentar.");
  }
}
