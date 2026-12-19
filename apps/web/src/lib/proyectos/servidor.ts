import "server-only";
import type { EntradaConstruccion, EntradaProyecto, Proyecto, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { randomUUID } from "node:crypto";
import { modoEjemplo } from "@/lib/entorno";
import { obrasDeSesion, type ObraSesion } from "@/lib/obra";
import { crearSupabase } from "@/lib/supabase";
import { ABIERTO, armar, type Cartera } from "./cartera.ts";
import { memoriaProyectos } from "./memoria";

export type { Abiertos, Cartera, ConstruccionVista, ProyectoVista } from "./cartera.ts";

/** Proyectos de la empresa del token, cada uno con sus construcciones y hallazgos abiertos por color. */
export async function carteraDeSesion(token: Token): Promise<Cartera> {
  const { obras, fallo } = await obrasDeSesion();
  if (modoEjemplo()) {
    const hallazgos = ejemplos.hallazgos.filter((h) => h.empresa_id === token.empresa_id && ABIERTO.includes(h.estado as never));
    return armar(memoriaProyectos.proyectos.filter((p) => p.empresa_id === token.empresa_id), obras, hallazgos);
  }
  try {
    const supabase = await crearSupabase();
    const [proyectos, hallazgos] = await Promise.all([
      supabase.from("proyecto").select("id,empresa_id,nombre,ubicacion,descripcion").order("creado_en").order("nombre"),
      supabase.from("hallazgo").select("obra_id,prioridad").in("estado", [...ABIERTO]),
    ]);
    if (proyectos.error) throw new Error(proyectos.error.message);
    if (hallazgos.error) console.error("[proyectos] no se pudieron contar los hallazgos:", hallazgos.error.message);
    const cartera = armar((proyectos.data ?? []) as Proyecto[], obras, (hallazgos.data ?? []) as never);
    return fallo ? { ...cartera, error: "No se pudieron leer las construcciones. Revisa la señal y vuelve a intentar." } : cartera;
  } catch (e) {
    console.error("[proyectos] no se pudieron leer:", e);
    return { proyectos: [], sueltas: [], error: "No se pudieron cargar los proyectos. Revisa la señal y vuelve a intentar." };
  }
}

export class ErrorProyecto extends Error {}

/** Mensaje para la persona según el error de Postgres que devuelve Supabase. */
function explicar(error: { code?: string; message: string }, repetido: string): never {
  if (error.code === "23505") throw new ErrorProyecto(repetido);
  if (error.code === "42501") throw new ErrorProyecto("Tu rol no puede crear proyectos ni construcciones.");
  if (error.code === "23503") throw new ErrorProyecto("Ese proyecto ya no existe. Recarga la pantalla.");
  console.error("[proyectos] no se pudo guardar:", error.message);
  throw new ErrorProyecto("No se pudo guardar. Revisa la señal y vuelve a intentar.");
}

const mismoNombre = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

/** Crea un proyecto en la empresa del token (nunca en otra: la empresa no viene del formulario). */
export async function crearProyecto(token: Token, entrada: EntradaProyecto): Promise<Proyecto> {
  const nuevo = { empresa_id: token.empresa_id, nombre: entrada.nombre, ubicacion: entrada.ubicacion ?? null, descripcion: entrada.descripcion ?? null };
  if (modoEjemplo()) {
    const lista = memoriaProyectos.proyectos;
    if (lista.some((p) => p.empresa_id === token.empresa_id && mismoNombre(p.nombre, nuevo.nombre))) {
      throw new ErrorProyecto("Ya existe un proyecto con ese nombre.");
    }
    const proyecto = { id: `pro-${randomUUID().slice(0, 8)}`, ...nuevo };
    lista.push(proyecto);
    return proyecto;
  }
  const { data, error } = await (await crearSupabase())
    .from("proyecto")
    .insert(nuevo)
    .select("id,empresa_id,nombre,ubicacion,descripcion")
    .single();
  if (error) explicar(error, "Ya existe un proyecto con ese nombre.");
  return data as Proyecto;
}

/** Agrega una construcción a un proyecto de la empresa del token. */
export async function crearConstruccion(token: Token, entrada: EntradaConstruccion): Promise<ObraSesion> {
  if (modoEjemplo()) {
    const proyecto = memoriaProyectos.proyectos.find((p) => p.id === entrada.proyecto_id && p.empresa_id === token.empresa_id);
    if (!proyecto) throw new ErrorProyecto("Ese proyecto ya no existe. Recarga la pantalla.");
    const hermanas = memoriaProyectos.obras.filter((o) => o.proyecto_id === proyecto.id);
    if (hermanas.some((o) => mismoNombre(o.nombre, entrada.nombre))) throw new ErrorProyecto("Ese proyecto ya tiene una construcción con ese nombre.");
    const obra = { id: `obra-${randomUUID().slice(0, 8)}`, nombre: entrada.nombre, proyecto_id: proyecto.id };
    memoriaProyectos.obras.push(obra);
    return obra;
  }
  const { data, error } = await (await crearSupabase())
    .from("obra")
    .insert({ empresa_id: token.empresa_id, nombre: entrada.nombre, proyecto_id: entrada.proyecto_id })
    .select("id,nombre,proyecto_id")
    .single();
  if (error) explicar(error, "Ese proyecto ya tiene una construcción con ese nombre.");
  return data as ObraSesion;
}
