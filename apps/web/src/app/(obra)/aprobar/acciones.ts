"use server";

import { API, EntradaDecision } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { ErrorDecision, resumenDecision } from "@/lib/hallazgos/decidir";
import { decidirHallazgo } from "@/lib/hallazgos/servidor";
import { obtenerSesion } from "@/lib/sesion";

export interface Resultado {
  ok: boolean;
  mensaje: string;
}

/** Se llama desde el navegador: aquí se revisan de nuevo la sesión, el rol y la entrada. */
export async function decidir(hallazgoId: unknown, entrada: unknown): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar para decidir." };
  if (!API.decidir.roles.includes(token.rol)) {
    return { ok: false, mensaje: "Solo la jefa de obra puede decidir sobre un hallazgo." };
  }
  const decision = EntradaDecision.safeParse(entrada);
  if (typeof hallazgoId !== "string" || !hallazgoId || !decision.success) {
    return { ok: false, mensaje: "Faltan datos para guardar la decisión. Revisa el formulario." };
  }
  try {
    return { ok: true, mensaje: resumenDecision(await decidirHallazgo(token, hallazgoId, decision.data)) };
  } catch (e) {
    if (e instanceof ErrorDecision) return { ok: false, mensaje: e.message };
    console.error("[aprobar] no se pudo guardar la decisión:", e);
    return { ok: false, mensaje: "No se pudo guardar la decisión. Vuelve a intentar." };
  } finally {
    // También si falló: puede que otra persona ya la haya tomado.
    revalidatePath("/aprobar", "layout");
    revalidatePath("/reportar");
    revalidatePath("/plano");
  }
}
