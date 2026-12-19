"use server";

import { API, type Rol, type Token } from "@trenoma/contracts";
import { revalidatePath } from "next/cache";
import { cambiarAutonomia, decidirEncargo, marcarAsistencia } from "@/lib/agente/servidor";
import { ErrorRegistro } from "@/lib/registro/api";
import { obtenerSesion } from "@/lib/sesion";

export interface Resultado {
  ok: boolean;
  mensaje: string;
}

const FALTAN: Resultado = { ok: false, mensaje: "Faltan datos. Recarga y vuelve a intentar." };

/** Se llaman desde el navegador: aquí se revisan de nuevo la sesión, el rol y la entrada. */
async function hacer(roles: readonly Rol[], listo: string, accion: (token: Token) => Promise<unknown>): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar." };
  if (!roles.includes(token.rol)) return { ok: false, mensaje: "Tu rol no puede hacer eso. Pídeselo a la jefa de obra." };
  try {
    await accion(token);
    return { ok: true, mensaje: listo };
  } catch (e) {
    if (e instanceof ErrorRegistro) return { ok: false, mensaje: e.message };
    console.error("[agente] falló la acción:", e);
    return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentar." };
  } finally {
    revalidatePath("/reportar");
    // Lo mismo se decide en Aprobar, y cambia el hallazgo en el plano.
    revalidatePath("/aprobar", "layout");
    revalidatePath("/plano");
  }
}

const QUEDO = {
  apagado: "Listo. El agente solo propone cuando le escriben.",
  aprobacion: "Listo. El agente elige a quién, y nada parte sin tu aprobación.",
  por_color: "Listo. El agente asigna solo lo amarillo y verde. Lo rojo te lo pregunta.",
} as const;

const texto = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;
const obraValida = (v: unknown): v is string | null => v === null || texto(v);

export async function autonomia(obra: unknown, nueva: unknown): Promise<Resultado> {
  const r = API.cambiarAutonomia.entrada.safeParse({ obra_id: obra ?? "ejemplo", autonomia: nueva });
  if (!r.success || !obraValida(obra)) return FALTAN;
  return hacer(API.cambiarAutonomia.roles, QUEDO[r.data.autonomia], (t) => cambiarAutonomia(t, obra, r.data.autonomia));
}

export async function asistencia(obra: unknown, trabajador: unknown, presente: unknown): Promise<Resultado> {
  if (!obraValida(obra) || !texto(trabajador) || typeof presente !== "boolean") return FALTAN;
  return hacer(API.marcarAsistencia.roles, presente ? "Marcaste la llegada." : "Marcaste la salida.", (t) => marcarAsistencia(t, obra, trabajador, presente));
}

const HECHO = {
  aprobar: "Aprobado. El agente ya le avisa.",
  deshacer: "Quedó en tus manos. Lo asignas en Aprobar.",
  cerrar: "Trabajo cerrado.",
  devolver: "El agente le avisa que todavía falta.",
  responder: "Quedó registrado lo que te dijo.",
} as const;

export async function encargo(id: unknown, entrada: unknown): Promise<Resultado> {
  const r = API.decidirEncargo.entrada.safeParse(entrada);
  if (!r.success || !texto(id)) return FALTAN;
  return hacer(API.decidirEncargo.roles, HECHO[r.data.accion], (t) => decidirEncargo(t, id, r.data));
}
