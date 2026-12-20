"use server";

import { API, Plano } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { planosEjemplo } from "@/ejemplos/planos";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { ErrorPlano, guardarPlano } from "@/lib/plano/api";
import { cargarRecintos } from "@/lib/plano/recintos";
import { planosEditadosEjemplo } from "@/lib/plano/servidor";
import { obtenerSesion } from "@/lib/sesion";

/** 3.23 · Guarda el plano editado. Solo jefa de obra y oficina técnica; PLANO lo vuelve a revisar con el token. */
export async function guardarPlanoEditado(crudo: unknown, ejemplo?: string): Promise<{ plano: Plano } | { error: string }> {
  const token = await obtenerSesion();
  if (!token || !API.guardarPlano.roles.includes(token.rol)) return { error: "Solo la jefa de obra y oficina técnica editan el plano." };
  const entrada = Plano.safeParse(crudo);
  if (!entrada.success) return { error: "El plano tiene algo que no se puede guardar. Revisa los recintos." };

  if (modoEjemplo()) {
    const elegido = planosEjemplo.find((p) => p.id === ejemplo) ?? planosEjemplo[0]!;
    const plano = { ...entrada.data, validado: false, creado_en: new Date().toISOString() };
    planosEditadosEjemplo().set(elegido.id, plano);
    revalidatePath("/plano");
    return { plano };
  }
  const base = process.env.PLANO_URL;
  const jwt = await jwtSesion();
  if (!base || !jwt) return { error: "El servicio de planos no está conectado en este sitio." };
  const obra = await obraActual(entrada.data.obra_id);
  if (!obra || obra.id !== entrada.data.obra_id) return { error: "No encontramos esa construcción en tu empresa." };
  try {
    const plano = await guardarPlano({ plano: entrada.data, token: jwt, base });
    await cargarRecintos(plano);
    revalidatePath("/plano");
    return { plano };
  } catch (e) {
    return { error: e instanceof ErrorPlano ? e.message : "No se pudo guardar el plano. Vuelve a intentar." };
  }
}
