"use server";

import { API, EntradaConfigIA, type ConfigIA, type PruebaIA, type Token } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { ErrorIA } from "@/lib/ia/api";
import { guardarIA, probarIA, restaurarIA } from "@/lib/ia/servidor";
import { obtenerSesion } from "@/lib/sesion";

export type Resultado = { ok: true; mensaje: string; config: ConfigIA } | { ok: false; mensaje: string };

/** Sesión y rol se revisan de nuevo aquí: la acción se llama desde el navegador. */
async function jefa(): Promise<{ token: Token } | { error: string }> {
  const token = await obtenerSesion();
  if (!token) return { error: "Tu sesión venció. Vuelve a entrar." };
  if (!API.guardarConfigIA.roles.includes(token.rol)) return { error: "Solo la jefa de obra puede cambiar el modelo de IA." };
  return { token };
}

const falla = (e: unknown, que: string): { ok: false; mensaje: string } => {
  if (e instanceof ErrorIA) return { ok: false, mensaje: e.message };
  console.error(`[ajustes] no se pudo ${que}:`, e);
  return { ok: false, mensaje: `No se pudo ${que}. Vuelve a intentar.` };
};

export async function guardar(datos: unknown): Promise<Resultado> {
  const sesion = await jefa();
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  const entrada = EntradaConfigIA.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: entrada.error.issues[0]?.message ?? "Revisa los datos del modelo." };
  try {
    const config = await guardarIA(sesion.token, entrada.data);
    return { ok: true, mensaje: "Guardaste el modelo: el agente lo usa desde el próximo reporte.", config };
  } catch (e) {
    return falla(e, "guardar el modelo");
  } finally {
    revalidatePath("/ajustes");
  }
}

export async function restaurar(): Promise<Resultado> {
  const sesion = await jefa();
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  try {
    const config = await restaurarIA(sesion.token);
    return { ok: true, mensaje: "Volviste al modelo por defecto del servidor.", config };
  } catch (e) {
    return falla(e, "volver al modelo por defecto");
  } finally {
    revalidatePath("/ajustes");
  }
}

export async function probar(datos: unknown): Promise<PruebaIA | { ok: false; mensaje: string }> {
  const sesion = await jefa();
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  const entrada = EntradaConfigIA.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: entrada.error.issues[0]?.message ?? "Revisa los datos del modelo." };
  try {
    return await probarIA(entrada.data);
  } catch (e) {
    return falla(e, "probar la conexión");
  }
}
