"use server";

import type { CredencialNueva, Token } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { obraActual } from "@/lib/obra";
import { EDITAN_PLANTILLA, EntradaCuadrilla, EntradaTrabajador } from "@/lib/plantilla/reglas";
import {
  anularCredencial,
  borrarCuadrilla,
  borrarTrabajador,
  crearCredencial,
  crearCuadrilla,
  crearTrabajador,
  editarCuadrilla,
  editarTrabajador,
  ErrorPlantilla,
} from "@/lib/plantilla/servidor";
import { obtenerSesion } from "@/lib/sesion";

export type Resultado = { ok: boolean; mensaje: string };
export type ResultadoCredencial = Resultado & { credencial?: CredencialNueva };

/** Sesión, rol y obra se revisan de nuevo aquí: la acción se llama desde el navegador. La base también lo revisa (RLS). */
async function editor(obraId: unknown): Promise<{ token: Token; obra: string } | { error: string }> {
  const token = await obtenerSesion();
  if (!token) return { error: "Tu sesión venció. Vuelve a entrar." };
  if (!EDITAN_PLANTILLA.includes(token.rol)) return { error: "Solo la jefa de obra u oficina técnica cambian la plantilla." };
  const obra = typeof obraId === "string" ? await obraActual(obraId) : null;
  if (!obra || obra.id !== obraId) return { error: "Esa construcción ya no está. Recarga la pantalla." };
  return { token, obra: obra.id };
}

const primerError = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Revisa los datos.";

async function correr(obraId: unknown, hacer: (token: Token, obra: string) => Promise<string>): Promise<Resultado> {
  const sesion = await editor(obraId);
  if ("error" in sesion) return { ok: false, mensaje: sesion.error };
  try {
    const mensaje = await hacer(sesion.token, sesion.obra);
    revalidatePath("/db/trabajadores");
    return { ok: true, mensaje };
  } catch (e) {
    if (e instanceof ErrorPlantilla) return { ok: false, mensaje: e.message };
    console.error("[plantilla] error inesperado:", e);
    return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentar." };
  }
}

export async function nuevaCuadrilla(obraId: string, datos: unknown): Promise<Resultado> {
  const entrada = EntradaCuadrilla.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  return correr(obraId, async (t, o) => `Creaste ${(await crearCuadrilla(t, o, entrada.data)).nombre}.`);
}

export async function guardarCuadrilla(obraId: string, id: string, datos: unknown): Promise<Resultado> {
  const entrada = EntradaCuadrilla.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  return correr(obraId, async (t, o) => {
    await editarCuadrilla(t, o, id, entrada.data);
    return `Guardaste ${entrada.data.nombre}.`;
  });
}

export async function quitarCuadrilla(obraId: string, id: string): Promise<Resultado> {
  return correr(obraId, async (t, o) => {
    await borrarCuadrilla(t, o, id);
    return "Borraste la cuadrilla.";
  });
}

export async function nuevoTrabajador(obraId: string, datos: unknown): Promise<Resultado> {
  const entrada = EntradaTrabajador.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  return correr(obraId, async (t, o) => `Agregaste a ${(await crearTrabajador(t, o, entrada.data)).nombre}.`);
}

export async function guardarTrabajador(obraId: string, id: string, datos: unknown): Promise<Resultado> {
  const entrada = EntradaTrabajador.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  return correr(obraId, async (t, o) => {
    await editarTrabajador(t, o, id, entrada.data);
    return `Guardaste a ${entrada.data.nombre}.`;
  });
}

export async function quitarTrabajador(obraId: string, id: string): Promise<Resultado> {
  return correr(obraId, async (t, o) => {
    await borrarTrabajador(t, o, id);
    return "Borraste al trabajador.";
  });
}

/** El código se devuelve una sola vez, a quien lo creó: después no hay cómo leerlo. */
export async function nuevaCredencial(obraId: string, id: string): Promise<ResultadoCredencial> {
  let credencial: CredencialNueva | undefined;
  const r = await correr(obraId, async (t, o) => {
    credencial = await crearCredencial(t, o, id);
    return "Código creado.";
  });
  return r.ok ? { ...r, credencial } : r;
}

export async function quitarCredencial(obraId: string, id: string): Promise<Resultado> {
  return correr(obraId, async (t, o) => {
    await anularCredencial(t, o, id);
    return "Credencial anulada. Su celular ya no sirve para marcar.";
  });
}
