import "server-only";
import type { Rol, Token } from "@trenoma/contracts";
import { modoEjemplo } from "@/lib/entorno";
import { crearSupabase } from "@/lib/supabase";
import type { EquipoPlantilla } from "@/lib/plantilla/reglas";
import { equipoEjemplo } from "./memoria";
import { explicarBase, type EntradaAcceso, type EntradaInvitacion, type Pendiente, type Persona } from "./reglas";

export class ErrorCuenta extends Error {}

/** Cookie con el código de la invitación, para no perderlo mientras la persona confirma su correo. */
export const COOKIE_INVITACION = "invitacion";

function fallar(mensaje: string | undefined): never {
  const conocido = explicarBase(mensaje);
  if (!conocido) console.error("[cuentas]", mensaje);
  throw new ErrorCuenta(conocido ?? "No se pudo guardar. Revisa la señal y vuelve a intentar.");
}

/** Llama a una función de 0008 con la sesión de la persona. */
async function pedir(funcion: string, datos: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await (await crearSupabase()).rpc(funcion, datos);
  if (error) fallar(error.message);
  return data;
}

export async function administraCuentas(token: Token): Promise<boolean> {
  if (modoEjemplo()) return equipoEjemplo().administra(token.sub);
  const { data, error } = await (await crearSupabase()).from("usuario").select("administra,activo").eq("id", token.sub).maybeSingle();
  if (error) console.error("[cuentas] no se pudo ver si administra:", error.message);
  return data?.administra === true && data.activo === true;
}

/** La cuenta abierta ya es de una empresa, pero su token no la trae: le quitaron el acceso, o se lo acaban de devolver. */
export async function sinAcceso(id: string): Promise<boolean> {
  const { data } = await (await crearSupabase()).from("usuario").select("id").eq("id", id).maybeSingle();
  return data !== null;
}

export interface Equipo {
  personas: Persona[];
  pendientes: Pendiente[];
  error?: string;
}

export async function equipoDePantalla(): Promise<Equipo> {
  if (modoEjemplo()) return { personas: [...equipoEjemplo().personas], pendientes: [...equipoEjemplo().pendientes] };
  const supabase = await crearSupabase();
  const [personas, pendientes] = await Promise.all([
    supabase.from("usuario").select("id,nombre,email,rol,administra,activo").order("nombre"),
    supabase
      .from("invitacion")
      .select("id,para,rol,administra,vence_en")
      .is("usada_en", null)
      .gt("vence_en", new Date().toISOString())
      .order("creado_en", { ascending: false }),
  ]);
  const error = personas.error ?? pendientes.error;
  if (error) {
    console.error("[cuentas] no se pudo leer el equipo:", error.message);
    return { personas: [], pendientes: [], error: "No se pudo cargar tu equipo. Revisa la señal y vuelve a intentar." };
  }
  return { personas: personas.data as Persona[], pendientes: pendientes.data as Pendiente[] };
}

/** Quiénes tienen cuenta activa en la empresa, con su rol. Lo ve toda la empresa, así que va sin correos. */
export async function equipoActivo(): Promise<EquipoPlantilla> {
  if (modoEjemplo()) return { personas: equipoEjemplo().personas.filter((p) => p.activo).map(({ id, nombre, rol }) => ({ id, nombre, rol })) };
  const { data, error } = await (await crearSupabase()).from("usuario").select("id,nombre,rol").eq("activo", true);
  if (error) {
    console.error("[cuentas] no se pudo leer el equipo activo:", error.message);
    return { personas: [], error: "No se pudo cargar el equipo. Revisa la señal y vuelve a intentar." };
  }
  return { personas: data as EquipoPlantilla["personas"] };
}

/** Devuelve el código del enlace. Es la única vez que se puede ver. */
export async function crearInvitacion({ para, rol, administra }: EntradaInvitacion): Promise<string> {
  if (modoEjemplo()) return equipoEjemplo().invitar({ para, rol, administra });
  return String(await pedir("crear_invitacion", { p_para: para, p_rol: rol, p_administra: administra }));
}

export async function anularInvitacion(id: string): Promise<void> {
  if (modoEjemplo()) {
    const error = equipoEjemplo().anular(id);
    if (error) fallar(error);
    return;
  }
  await pedir("anular_invitacion", { p_id: id });
}

export async function cambiarAcceso(entrada: EntradaAcceso): Promise<void> {
  if (modoEjemplo()) {
    const error = equipoEjemplo().cambiar(entrada);
    if (error) fallar(error);
    return;
  }
  await pedir("cambiar_usuario", { p_id: entrada.id, p_rol: entrada.rol, p_administra: entrada.administra, p_activo: entrada.activo });
}

export interface Invitacion {
  empresa: string;
  para: string;
  rol: Rol;
  administra: boolean;
}

/** A qué empresa y con qué rol invita el código, o null si ya no sirve. */
export async function verInvitacion(codigo: string): Promise<Invitacion | null> {
  const datos = (await pedir("ver_invitacion", { p_codigo: codigo })) as Invitacion[];
  return datos[0] ?? null;
}

/** Deja a quien acaba de crear su cuenta en la empresa que lo invitó, o en una nueva que administra. */
export async function unirse(nombre: string, donde: { codigo: string } | { empresa: string; ejemplo: boolean }): Promise<void> {
  if ("codigo" in donde) await pedir("aceptar_invitacion", { p_codigo: donde.codigo, p_nombre: nombre });
  else await pedir("crear_empresa", { p_empresa: donde.empresa, p_nombre: nombre, p_con_ejemplo: donde.ejemplo });
}
