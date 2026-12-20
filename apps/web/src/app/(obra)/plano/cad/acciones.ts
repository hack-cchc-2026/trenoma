"use server";

import { API, type DestinoCapaCad } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { borrarDibujoCad, ErrorCadWeb, pasarCadAPlano } from "@/lib/cad/api";
import { puedeSubirCad } from "@/lib/cad/servidor";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { obraActual } from "@/lib/obra";
import { cargarRecintos } from "@/lib/plano/recintos";
import { obtenerSesion } from "@/lib/sesion";

/** Borra un plano CAD de la obra. Solo jefa de obra y oficina técnica; PLANO vuelve a revisarlo con el token. */
export async function borrarPlanoCad(obraId: string, id: string): Promise<{ error: string } | { ok: true }> {
  const token = await obtenerSesion();
  if (!token || !puedeSubirCad(token.rol)) return { error: "Tu rol no puede borrar planos CAD." };
  const base = process.env.PLANO_URL;
  const jwt = await jwtSesion();
  if (!base || !jwt) return { error: "El servicio de planos no está conectado en este sitio." };
  const obra = await obraActual(obraId);
  if (!obra || obra.id !== obraId) return { error: "No encontramos esa construcción en tu empresa." };
  try {
    await borrarDibujoCad({ obraId, token: jwt, base, id });
  } catch (e) {
    return { error: e instanceof ErrorCadWeb ? e.message : "No se pudo borrar el plano. Vuelve a intentar." };
  }
  revalidatePath("/plano/cad");
  return { ok: true };
}

/** 3.23 · Pasa un plano CAD de la obra al plano (o a uno de sus pisos), con el destino elegido para cada capa. */
export async function pasarPlanoCad(
  obraId: string,
  id: string,
  opciones: { nivel: number; altura: number; reemplazar: boolean; separar_plantas: boolean; capas: Record<string, DestinoCapaCad>; escala?: number },
): Promise<{ error: string } | { ok: true; avisos: string[]; recintos: number; elementos: number; pisos: number[] }> {
  const token = await obtenerSesion();
  if (!token || !API.planoDesdeCad.roles.includes(token.rol)) return { error: "Solo la jefa de obra y oficina técnica pasan planos CAD al plano." };
  const base = process.env.PLANO_URL;
  const jwt = await jwtSesion();
  if (!base || !jwt) return { error: "El servicio de planos no está conectado en este sitio." };
  const obra = await obraActual(obraId);
  if (!obra || obra.id !== obraId) return { error: "No encontramos esa construcción en tu empresa." };
  try {
    const r = await pasarCadAPlano({ token: jwt, base, id, entrada: { obra_id: obraId, ...opciones } });
    await cargarRecintos(r.plano);
    revalidatePath("/plano");
    const pisos = r.pisos.length ? r.pisos : [opciones.nivel];
    return {
      ok: true,
      avisos: r.avisos,
      pisos,
      recintos: r.plano.recintos.filter((x) => pisos.includes(x.nivel)).length,
      elementos: r.capas.filter((c) => c.destino !== "recintos" && c.destino !== "omitir").reduce((n, c) => n + c.elementos, 0),
    };
  } catch (e) {
    return { error: e instanceof ErrorCadWeb ? e.message : "No se pudo pasar el plano. Vuelve a intentar." };
  }
}
