"use server";

import { EntradaWhatsApp, type EstadoWhatsApp } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { ErrorWhatsApp } from "@/lib/whatsapp/api";
import { guardarNumero } from "@/lib/whatsapp/servidor";
import { obtenerSesion } from "@/lib/sesion";

export type ResultadoWhatsApp = { ok: true; mensaje: string; estado: EstadoWhatsApp } | { ok: false; mensaje: string };

/** Guarda o borra un WhatsApp. La sesión se revisa de nuevo aquí; el permiso sobre otra persona lo decide el puente. */
export async function guardarWhatsApp(datos: unknown): Promise<ResultadoWhatsApp> {
  const token = await obtenerSesion();
  if (!token) return { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar." };
  const entrada = EntradaWhatsApp.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: entrada.error.issues[0]?.message ?? "Revisa el número." };
  try {
    const estado = await guardarNumero(token, { usuario_id: entrada.data.usuario_id, telefono: entrada.data.telefono });
    return { ok: true, mensaje: entrada.data.telefono ? "Guardaste el número." : "Borraste el número.", estado };
  } catch (e) {
    if (e instanceof ErrorWhatsApp) return { ok: false, mensaje: e.message };
    console.error("[ajustes] no se pudo guardar el WhatsApp:", e);
    return { ok: false, mensaje: "No se pudo guardar el número. Vuelve a intentar." };
  } finally {
    revalidatePath("/ajustes");
  }
}
