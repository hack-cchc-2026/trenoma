import "server-only";
import type { ErrorApi, Rol, Token } from "@trenoma/contracts";
import { configSupabase } from "@/lib/entorno";
import { obtenerSesion } from "@/lib/sesion";
import { crearSupabase } from "@/lib/supabase";

/** Respuesta de error con la forma `ErrorApi` del contrato. */
export function errorApi(status: number, codigo: ErrorApi["error"]["codigo"], mensaje: string): Response {
  const cuerpo: ErrorApi = { error: { codigo, mensaje } };
  return Response.json(cuerpo, { status });
}

/**
 * Sesión para las rutas de la app (no para pantallas: esas usan exigirSeccion).
 * Devuelve el token, o la respuesta 401/403 lista para devolver.
 */
export async function sesionApi(roles: readonly Rol[]): Promise<Token | Response> {
  const token = await obtenerSesion();
  if (!token) return errorApi(401, "sin_sesion", "Tu sesión venció. Vuelve a entrar.");
  if (!roles.includes(token.rol)) return errorApi(403, "sin_permiso", "Tu rol no puede reportar desde terreno.");
  return token;
}

/** JWT de Supabase de la sesión, para llamar a otros servicios. null en modo de ejemplo. */
export async function jwtSesion(): Promise<string | null> {
  if (!configSupabase()) return null;
  const { data } = await (await crearSupabase()).auth.getSession();
  return data.session?.access_token ?? null;
}
