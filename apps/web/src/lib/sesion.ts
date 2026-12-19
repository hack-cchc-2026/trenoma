import "server-only";
import { Rol, type Token } from "@trenoma/contracts";
import { obra, usuarios } from "@trenoma/contracts/ejemplos";
import { crearAutorizador, ErrorSesion } from "@trenoma/login";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { configSupabase, modoEjemplo } from "./entorno";
import { INICIO, SECCIONES, type RutaSeccion } from "./secciones";
import { obraActual, obrasDeSesion } from "./obra";
import { crearSupabase } from "./supabase";

export const COOKIE_EJEMPLO = "modo_ejemplo_rol";

let autorizar: ReturnType<typeof crearAutorizador> | undefined;

/** Verifica un token de Supabase. Lanza ErrorSesion si no sirve. */
export function verificar(jwt: string | undefined): Promise<Token> {
  autorizar ??= crearAutorizador(configSupabase()!.url);
  return autorizar(jwt && `Bearer ${jwt}`, Rol.options);
}

/** Usuario que está usando la app, o null si no ha entrado. */
export const obtenerSesion = cache(async (): Promise<Token | null> => {
  await connection(); // Se revisa en cada visita: sin esto, Next la fija al compilar.
  if (modoEjemplo()) {
    const rol = Rol.safeParse((await cookies()).get(COOKIE_EJEMPLO)?.value);
    return rol.success ? usuarios[rol.data] : null;
  }
  if (!configSupabase()) return null;
  const supabase = await crearSupabase();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  try {
    return await verificar(data.session.access_token);
  } catch (e) {
    if (e instanceof ErrorSesion) return null;
    throw e;
  }
});

/** Protege una pantalla: sin sesión manda a /login; con otro rol, a su inicio. */
export async function exigirSeccion(ruta: RutaSeccion): Promise<Token> {
  const token = await obtenerSesion();
  if (!token) redirect("/login");
  const seccion = SECCIONES.find((s) => s.ruta === ruta)!;
  if (!seccion.roles.includes(token.rol)) redirect(INICIO[token.rol]);
  return token;
}

/** Nombres para el encabezado: empresa y obra de la sesión (con Supabase, leídas con su token). */
export async function nombresDe(token: Token, obraId?: string): Promise<{ empresa: string; obra: string }> {
  // Nombre corto: a 390 px el completo no deja ver el rol.
  const actual = await obraActual(obraId);
  if (modoEjemplo()) return { empresa: "Andes Sur", obra: actual?.nombre ?? obra.nombre };
  const { empresa, fallo } = await obrasDeSesion();
  return { empresa: corto(empresa ?? token.empresa_id), obra: actual?.nombre ?? (fallo ? "No se pudo leer la obra" : "Sin construcciones") };
}

/** "Constructora Andes Sur (ficticia)" → "Andes Sur": a 390 px el nombre completo tapa el rol. */
function corto(empresa: string): string {
  return empresa.replace(/\s*\(.*\)\s*$/, "").replace(/^Constructora\s+/i, "");
}
