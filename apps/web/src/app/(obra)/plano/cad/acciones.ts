"use server";

import { revalidatePath } from "next/cache";
import { borrarDibujoCad, ErrorCadWeb } from "@/lib/cad/api";
import { puedeSubirCad } from "@/lib/cad/servidor";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { obraActual } from "@/lib/obra";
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
