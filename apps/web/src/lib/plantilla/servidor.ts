import "server-only";
import type { CredencialNueva, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { randomUUID } from "node:crypto";
import { SIN_AGENTE, urlAgente } from "@/lib/chat/agente";
import { fechaChile } from "@/lib/chat/ejemplo";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { vistaEjemplo } from "@/lib/agente/ejemplo";
import { modoEjemplo } from "@/lib/entorno";
import { ErrorRegistro } from "@/lib/registro/api";
import { crearSupabase } from "@/lib/supabase";
import { pedirAnular, pedirCredencial, type CredencialFila } from "./credencial";
import { memoriaPlantilla } from "./memoria";
import { ROLES_VEN_TODO } from "@/lib/archivos/reglas";
import {
  armarPlantilla,
  asistenciaDeHoy,
  EDITAN_PLANTILLA,
  explicarErrorPlantilla,
  type CuadrillaFila,
  type EntradaCuadrilla,
  type EntradaTrabajador,
  type Plantilla,
  type TrabajadorFila,
} from "./reglas";

export type { CuadrillaVista, Plantilla, TrabajadorFila } from "./reglas";

export class ErrorPlantilla extends Error {}

function fallar(error: { code?: string; message: string }, que: "trabajador" | "cuadrilla"): never {
  const conocido = explicarErrorPlantilla(error.code, que);
  if (!conocido) console.error("[plantilla] no se pudo guardar:", error.message);
  throw new ErrorPlantilla(conocido ?? "No se pudo guardar. Revisa la señal y vuelve a intentar.");
}

const NO_ESTA = (que: "trabajador" | "cuadrilla") =>
  new ErrorPlantilla(que === "trabajador" ? "Ese trabajador ya no está en la obra. Recarga la pantalla." : "Esa cuadrilla ya no está en la obra. Recarga la pantalla.");

/** RUT y celular son datos personales: solo los ven quienes editan la plantilla y quienes ven todos los archivos. */
const VEN_FICHA: readonly Token["rol"][] = [...new Set([...EDITAN_PLANTILLA, ...ROLES_VEN_TODO])];

function sinDatosPersonales(p: Plantilla): Plantilla {
  return { ...p, cuadrillas: p.cuadrillas.map((c) => ({ ...c, trabajadores: c.trabajadores.map((t) => ({ ...t, rut: null, telefono: null })) })) };
}

/** Cuadrillas de la obra con sus trabajadores. Con Supabase se lee con la sesión: RLS deja solo su empresa. */
export async function plantillaDeObra(token: Token, obraId: string): Promise<Plantilla> {
  const plantilla = await leerPlantilla(token, obraId);
  return VEN_FICHA.includes(token.rol) ? plantilla : sinDatosPersonales(plantilla);
}

async function leerPlantilla(token: Token, obraId: string): Promise<Plantilla> {
  if (modoEjemplo()) {
    const cuadrillas = memoriaPlantilla.cuadrillas.filter((c) => c.empresa_id === token.empresa_id && c.obra_id === obraId);
    const ids = new Set(cuadrillas.map((c) => c.id));
    const llegadas = new Map(vistaEjemplo().personas.map((p) => [p.trabajador.id, p.llego_en]));
    const suyos = memoriaPlantilla.trabajadores.filter((t) => t.empresa_id === token.empresa_id && ids.has(t.cuadrilla_id));
    return armarPlantilla(cuadrillas, suyos.map((t) => ({ ...t, hoy: llegadas.get(t.id) ? { entrada: llegadas.get(t.id)!, salida: null } : null })));
  }
  try {
    const supabase = await crearSupabase();
    const cuadrillas = await supabase.from("cuadrilla").select("id,nombre,especialidad").eq("obra_id", obraId);
    if (cuadrillas.error) throw new Error(cuadrillas.error.message);
    const ids = (cuadrillas.data ?? []).map((c) => c.id as string);
    const trabajadores = ids.length
      ? await supabase.from("trabajador").select("id,nombre,cuadrilla_id,disponible,rut,cargo,telefono,fecha_ingreso").in("cuadrilla_id", ids)
      : { data: [], error: null };
    if (trabajadores.error) throw new Error(trabajadores.error.message);
    const filas = (trabajadores.data ?? []) as TrabajadorFila[];
    if (filas.length) {
      // Desde hace 25 horas alcanza para todo el día de hoy; cuál es hoy lo decide `asistenciaDeHoy`, con la hora de Chile.
      const ahora = new Date();
      const { data, error } = await supabase
        .from("asistencia")
        .select("trabajador_id,entrada,salida")
        .in("trabajador_id", filas.map((t) => t.id))
        .gte("entrada", new Date(ahora.getTime() - 25 * 3_600_000).toISOString());
      if (error) console.error("[plantilla] no se pudo leer la asistencia:", error.message);
      const hoy = asistenciaDeHoy(data ?? [], ahora);
      for (const t of filas) t.hoy = hoy.get(t.id) ?? null;
    }
    if (EDITAN_PLANTILLA.includes(token.rol) && filas.length) {
      // Si no se puede leer, la plantilla se muestra igual: solo no se sabe cómo va cada credencial.
      const { data, error } = await supabase.from("credencial").select("trabajador_id,activada_en,codigo_vence").in("trabajador_id", filas.map((t) => t.id));
      if (error) console.error("[plantilla] no se pudieron leer las credenciales:", error.message);
      const suya = new Map(((data ?? []) as (CredencialFila & { trabajador_id: string })[]).map((c) => [c.trabajador_id, c]));
      for (const t of filas) t.credencial = suya.get(t.id) ?? null;
    }
    return armarPlantilla((cuadrillas.data ?? []) as CuadrillaFila[], filas);
  } catch (e) {
    console.error("[plantilla] no se pudo leer:", e);
    return { cuadrillas: [], total: 0, disponibles: 0, error: "No se pudo cargar la plantilla. Revisa la señal y vuelve a intentar." };
  }
}

/** La cuadrilla tiene que ser de la obra que se está viendo (y de la empresa del token). */
async function exigirCuadrilla(token: Token, obraId: string, cuadrillaId: string): Promise<void> {
  if (modoEjemplo()) {
    if (!memoriaPlantilla.cuadrillas.some((c) => c.id === cuadrillaId && c.obra_id === obraId && c.empresa_id === token.empresa_id)) throw NO_ESTA("cuadrilla");
    return;
  }
  const { data, error } = await (await crearSupabase()).from("cuadrilla").select("id").eq("id", cuadrillaId).eq("obra_id", obraId).maybeSingle();
  if (error) fallar(error, "cuadrilla");
  if (!data) throw NO_ESTA("cuadrilla");
}

const mismoNombre = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

export async function crearCuadrilla(token: Token, obraId: string, entrada: EntradaCuadrilla): Promise<CuadrillaFila> {
  if (modoEjemplo()) {
    const deObra = memoriaPlantilla.cuadrillas.filter((c) => c.empresa_id === token.empresa_id && c.obra_id === obraId);
    if (deObra.some((c) => mismoNombre(c.nombre, entrada.nombre))) throw new ErrorPlantilla("Ya hay una cuadrilla con ese nombre.");
    const nueva = { id: `cua-${randomUUID().slice(0, 8)}`, empresa_id: token.empresa_id, obra_id: obraId, ...entrada };
    memoriaPlantilla.cuadrillas.push(nueva);
    return nueva;
  }
  const { data, error } = await (await crearSupabase())
    .from("cuadrilla")
    .insert({ empresa_id: token.empresa_id, obra_id: obraId, ...entrada })
    .select("id,nombre,especialidad")
    .single();
  if (error) fallar(error, "cuadrilla");
  return data as CuadrillaFila;
}

export async function editarCuadrilla(token: Token, obraId: string, id: string, entrada: EntradaCuadrilla): Promise<void> {
  if (modoEjemplo()) {
    const c = memoriaPlantilla.cuadrillas.find((x) => x.id === id && x.obra_id === obraId && x.empresa_id === token.empresa_id);
    if (!c) throw NO_ESTA("cuadrilla");
    Object.assign(c, entrada);
    return;
  }
  const { data, error } = await (await crearSupabase()).from("cuadrilla").update(entrada).eq("id", id).eq("obra_id", obraId).select("id");
  if (error) fallar(error, "cuadrilla");
  // Sin filas: no existe o RLS no dejó (rol sin permiso).
  if (!data?.length) throw NO_ESTA("cuadrilla");
}

/** Solo se borra vacía: los trabajadores se mueven o borran antes. La base además la protege si tiene hallazgos. */
export async function borrarCuadrilla(token: Token, obraId: string, id: string): Promise<void> {
  const conGente = new ErrorPlantilla("La cuadrilla tiene trabajadores. Muévelos o bórralos antes de borrarla.");
  if (modoEjemplo()) {
    const i = memoriaPlantilla.cuadrillas.findIndex((x) => x.id === id && x.obra_id === obraId && x.empresa_id === token.empresa_id);
    if (i < 0) throw NO_ESTA("cuadrilla");
    if (memoriaPlantilla.trabajadores.some((t) => t.cuadrilla_id === id)) throw conGente;
    if (ejemplos.hallazgos.some((h) => [h.asignacion?.cuadrilla.id, h.asignacion_propuesta?.cuadrilla.id].includes(id))) {
      throw new ErrorPlantilla(explicarErrorPlantilla("23503", "cuadrilla")!);
    }
    memoriaPlantilla.cuadrillas.splice(i, 1);
    return;
  }
  const supabase = await crearSupabase();
  const gente = await supabase.from("trabajador").select("id", { count: "exact", head: true }).eq("cuadrilla_id", id);
  if (gente.error) fallar(gente.error, "cuadrilla");
  if ((gente.count ?? 0) > 0) throw conGente;
  const { data, error } = await supabase.from("cuadrilla").delete().eq("id", id).eq("obra_id", obraId).select("id");
  if (error) fallar(error, "cuadrilla");
  if (!data?.length) throw NO_ESTA("cuadrilla");
}

export async function crearTrabajador(token: Token, obraId: string, entrada: EntradaTrabajador): Promise<TrabajadorFila> {
  await exigirCuadrilla(token, obraId, entrada.cuadrilla_id);
  if (modoEjemplo()) {
    const nuevo = { id: `tra-${randomUUID().slice(0, 8)}`, empresa_id: token.empresa_id, ...entrada };
    memoriaPlantilla.trabajadores.push(nuevo);
    return nuevo;
  }
  const { data, error } = await (await crearSupabase())
    .from("trabajador")
    .insert({ empresa_id: token.empresa_id, ...entrada })
    .select("id,nombre,cuadrilla_id,disponible,rut,cargo,telefono,fecha_ingreso")
    .single();
  if (error) fallar(error, "trabajador");
  return data as TrabajadorFila;
}

/** Trabajadores de la obra: los de sus cuadrillas. */
async function idsCuadrillas(token: Token, obraId: string): Promise<string[]> {
  if (modoEjemplo()) return memoriaPlantilla.cuadrillas.filter((c) => c.obra_id === obraId && c.empresa_id === token.empresa_id).map((c) => c.id);
  const { data, error } = await (await crearSupabase()).from("cuadrilla").select("id").eq("obra_id", obraId);
  if (error) fallar(error, "trabajador");
  return (data ?? []).map((c) => c.id as string);
}

const asignadoEnEjemplo = (id: string) =>
  ejemplos.hallazgos.some((h) => [h.asignacion?.trabajador?.id, h.asignacion_propuesta?.trabajador?.id].includes(id));

export async function editarTrabajador(token: Token, obraId: string, id: string, entrada: EntradaTrabajador): Promise<void> {
  await exigirCuadrilla(token, obraId, entrada.cuadrilla_id);
  const cuadrillas = await idsCuadrillas(token, obraId);
  if (modoEjemplo()) {
    const t = memoriaPlantilla.trabajadores.find((x) => x.id === id && x.empresa_id === token.empresa_id && cuadrillas.includes(x.cuadrilla_id));
    if (!t) throw NO_ESTA("trabajador");
    if (t.cuadrilla_id !== entrada.cuadrilla_id && asignadoEnEjemplo(id)) throw new ErrorPlantilla(explicarErrorPlantilla("23503", "trabajador")!);
    Object.assign(t, entrada);
    return;
  }
  const { data, error } = await (await crearSupabase()).from("trabajador").update(entrada).eq("id", id).in("cuadrilla_id", cuadrillas).select("id");
  if (error) fallar(error, "trabajador");
  if (!data?.length) throw NO_ESTA("trabajador");
}

export async function borrarTrabajador(token: Token, obraId: string, id: string): Promise<void> {
  const cuadrillas = await idsCuadrillas(token, obraId);
  if (modoEjemplo()) {
    const i = memoriaPlantilla.trabajadores.findIndex((x) => x.id === id && x.empresa_id === token.empresa_id && cuadrillas.includes(x.cuadrilla_id));
    if (i < 0) throw NO_ESTA("trabajador");
    if (asignadoEnEjemplo(id)) throw new ErrorPlantilla(explicarErrorPlantilla("23503", "trabajador")!);
    memoriaPlantilla.trabajadores.splice(i, 1);
    return;
  }
  const { data, error } = await (await crearSupabase()).from("trabajador").delete().eq("id", id).in("cuadrilla_id", cuadrillas).select("id");
  if (error) fallar(error, "trabajador");
  if (!data?.length) throw NO_ESTA("trabajador");
}

/** El trabajador tiene que ser de la obra que se está viendo. */
async function exigirTrabajador(token: Token, obraId: string, id: string): Promise<TrabajadorFila> {
  const t = (await leerPlantilla(token, obraId)).cuadrillas.flatMap((c) => c.trabajadores).find((x) => x.id === id);
  if (!t) throw NO_ESTA("trabajador");
  return t;
}

async function conAgente<T>(hacer: (sesion: { base: string; token: string }) => Promise<T>): Promise<T> {
  const base = urlAgente();
  if (!base) throw new ErrorPlantilla(SIN_AGENTE);
  const token = await jwtSesion();
  if (!token) throw new ErrorPlantilla("Tu sesión venció. Vuelve a entrar.");
  try {
    return await hacer({ base, token });
  } catch (e) {
    throw e instanceof ErrorRegistro ? new ErrorPlantilla(e.message) : e;
  }
}

/** Código de un solo uso para activar la credencial en la app. Deja sin efecto la que tuviera. */
export async function crearCredencial(token: Token, obraId: string, id: string): Promise<CredencialNueva> {
  const trabajador = await exigirTrabajador(token, obraId, id);
  if (!modoEjemplo()) return conAgente((s) => pedirCredencial(s, id));
  const vence_en = fechaChile(new Date(Date.now() + 48 * 3_600_000));
  memoriaPlantilla.trabajadores.find((t) => t.id === trabajador.id)!.credencial = { activada_en: null, codigo_vence: vence_en };
  return { codigo: "EJEMP-12345", vence_en };
}

export async function anularCredencial(token: Token, obraId: string, id: string): Promise<void> {
  const trabajador = await exigirTrabajador(token, obraId, id);
  if (!modoEjemplo()) return void (await conAgente((s) => pedirAnular(s, id)));
  memoriaPlantilla.trabajadores.find((t) => t.id === trabajador.id)!.credencial = null;
}
