"use server";

import { ROL } from "@trenoma/ui";
import { revalidatePath } from "next/cache";
import { EntradaAcceso, EntradaInvitacion } from "@/lib/cuentas/reglas";
import { administraCuentas, anularInvitacion, cambiarAcceso, crearInvitacion, ErrorCuenta } from "@/lib/cuentas/servidor";
import { obtenerSesion } from "@/lib/sesion";

export type Resultado = { ok: true; mensaje: string; codigo?: string } | { ok: false; mensaje: string };

/** Se llama desde el navegador: la sesión y el permiso se revisan de nuevo aquí, y otra vez en la base. */
async function hacer(accion: () => Promise<Resultado>): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar." };
  if (!(await administraCuentas(token))) return { ok: false, mensaje: "Solo quien administra las cuentas puede hacer esto." };
  try {
    const r = await accion();
    revalidatePath("/equipo");
    return r;
  } catch (e) {
    if (e instanceof ErrorCuenta) return { ok: false, mensaje: e.message };
    console.error("[cuentas] error inesperado:", e);
    return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentar." };
  }
}

export async function invitar(datos: unknown): Promise<Resultado> {
  const entrada = EntradaInvitacion.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: entrada.error.issues[0]!.message };
  return hacer(async () => ({ ok: true, mensaje: `Enlace listo para ${entrada.data.para}.`, codigo: await crearInvitacion(entrada.data) }));
}

export async function anular(id: unknown): Promise<Resultado> {
  if (typeof id !== "string") return { ok: false, mensaje: "Esa invitación no existe." };
  return hacer(async () => {
    await anularInvitacion(id);
    return { ok: true, mensaje: "Invitación anulada. El enlace ya no sirve." };
  });
}

export async function guardarAcceso(datos: unknown): Promise<Resultado> {
  const entrada = EntradaAcceso.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: "Revisa el rol y vuelve a intentar." };
  return hacer(async () => {
    await cambiarAcceso(entrada.data);
    return {
      ok: true,
      mensaje: entrada.data.activo
        ? `Guardado: ${ROL[entrada.data.rol]}. Si está usando la app, tiene que salir y volver a entrar.`
        : "Ya no tiene acceso.",
    };
  });
}
