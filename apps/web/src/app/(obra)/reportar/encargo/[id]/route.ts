import { API } from "@trenoma/contracts";
import { urlAgente } from "@/lib/chat/agente";
import { jwtSesion } from "@/lib/chat/sesion-api";

/** Foto final de un encargo. El navegador no tiene el token: la pide aquí y se reenvía con su sesión. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, base, jwt] = [await params, urlAgente(), await jwtSesion()];
  if (!base || !jwt) return new Response(null, { status: 404 });
  const res = await fetch(`${base}${API.fotoEncargo.ruta.replace(":id", encodeURIComponent(id))}`, {
    headers: { Authorization: `Bearer ${jwt}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const tipo = res?.headers.get("Content-Type") ?? "";
  if (!res?.ok || !["image/jpeg", "image/png", "image/webp"].includes(tipo)) return new Response(null, { status: 404 });
  return new Response(res.body, { headers: { "Content-Type": tipo, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
