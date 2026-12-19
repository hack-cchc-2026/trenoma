"use server";

import { API } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { ErrorRegistro } from "@/lib/registro/api";
import { cambiarAgente } from "@/lib/registro/servidor";
import { obtenerSesion } from "@/lib/sesion";

export interface Resultado {
  ok: boolean;
  mensaje: string;
}

/** Se llama desde el navegador: aquí se revisan de nuevo la sesión, el rol y la entrada. */
export async function pausar(activo: unknown, obraId: unknown, motivo: unknown): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar." };
  if (!API.pausarAgente.roles.includes(token.rol)) {
    return { ok: false, mensaje: "Solo la jefa de obra puede pausar o reanudar el agente." };
  }
  if (typeof activo !== "boolean" || (obraId !== null && typeof obraId !== "string") || (motivo !== null && typeof motivo !== "string")) {
    return { ok: false, mensaje: "Faltan datos para cambiar el agente. Recarga y vuelve a intentar." };
  }
  try {
    const quedo = await cambiarAgente(token, activo, obraId ?? undefined, motivo ?? undefined);
    return {
      ok: true,
      mensaje: quedo
        ? "Reanudaste el agente: vuelve a recibir reportes."
        : "Pausaste el agente: no recibe reportes hasta que lo reanudes.",
    };
  } catch (e) {
    if (e instanceof ErrorRegistro) return { ok: false, mensaje: e.message };
    console.error("[registro] no se pudo cambiar el agente:", e);
    return { ok: false, mensaje: "No se pudo cambiar el agente. Vuelve a intentar." };
  } finally {
    revalidatePath("/registro");
  }
}
