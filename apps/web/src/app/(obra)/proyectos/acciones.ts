"use server";

import { EntradaConstruccion, EntradaProyecto, gestionanProyectos, type Token } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_OBRA, obrasDeSesion } from "@/lib/obra";
import { crearConstruccion, crearProyecto, ErrorProyecto } from "@/lib/proyectos/servidor";
import { INICIO } from "@/lib/secciones";
import { obtenerSesion } from "@/lib/sesion";

export type Resultado = { ok: boolean; mensaje: string };

/** Sesión y rol se revisan de nuevo aquí: la acción se llama desde el navegador. La base también lo revisa (RLS). */
async function gestor(): Promise<{ token: Token } | { error: string }> {
  const token = await obtenerSesion();
  if (!token) return { error: "Tu sesión venció. Vuelve a entrar." };
  if (!gestionanProyectos.includes(token.rol)) return { error: "Solo la jefa de obra o el administrador de contrato crean proyectos." };
  return { token };
}

const falla = (e: unknown): Resultado => {
  if (e instanceof ErrorProyecto) return { ok: false, mensaje: e.message };
  console.error("[proyectos] error inesperado:", e);
  return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentar." };
};

export async function nuevoProyecto(datos: unknown): Promise<Resultado> {
  const sesion = await gestor();
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  const entrada = EntradaProyecto.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: "Escribe el nombre del proyecto (hasta 80 letras)." };
  try {
    const p = await crearProyecto(sesion.token, entrada.data);
    revalidatePath("/proyectos");
    return { ok: true, mensaje: `Creaste el proyecto ${p.nombre}. Ahora agrégale sus construcciones.` };
  } catch (e) {
    return falla(e);
  }
}

export async function nuevaConstruccion(datos: unknown): Promise<Resultado> {
  const sesion = await gestor();
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  const entrada = EntradaConstruccion.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: "Escribe el nombre de la construcción (hasta 80 letras)." };
  try {
    const o = await crearConstruccion(sesion.token, entrada.data);
    revalidatePath("/proyectos");
    return { ok: true, mensaje: `Agregaste ${o.nombre}.` };
  } catch (e) {
    return falla(e);
  }
}

/** Elige la construcción con la que se trabaja en todas las pantallas y lleva al inicio del rol. */
export async function entrar(obraId: string): Promise<void> {
  const token = await obtenerSesion();
  if (!token) redirect("/login");
  const { obras } = await obrasDeSesion();
  if (!obras.some((o) => o.id === obraId)) redirect("/proyectos");
  (await cookies()).set(COOKIE_OBRA, obraId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90 });
  redirect(INICIO[token.rol]);
}
