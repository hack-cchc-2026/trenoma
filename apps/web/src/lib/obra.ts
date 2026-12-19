import "server-only";
import { gestionanProyectos, type Token } from "@trenoma/contracts";
import { cookies } from "next/headers";
import { cache } from "react";
import { modoEjemplo } from "./entorno";
import { explicarFaltaObra, type FaltaObra } from "./falta-obra.ts";
import { memoriaProyectos, type ObraFila } from "./proyectos/memoria";
import { crearSupabase } from "./supabase";

/** Una construcción de un proyecto (fila de `obra`). */
export type ObraSesion = ObraFila;

export interface ObrasDeSesion {
  empresa: string | null;
  obras: ObraSesion[];
  /** No se pudieron leer: una lista vacía no significa que no haya. */
  fallo: boolean;
}

/** Cookie con la construcción que la persona eligió en /proyectos. */
export const COOKIE_OBRA = "obra_actual";

/**
 * Empresa y obras de la persona que entró. Con Supabase se leen con su sesión, así que las reglas RLS
 * de la base dejan solo las de su empresa. En modo de ejemplo, las de memoria.
 * Van de la más antigua a la más nueva: una construcción nueva no le cambia la obra a quien no eligió.
 */
export const obrasDeSesion = cache(async (): Promise<ObrasDeSesion> => {
  if (modoEjemplo()) return { empresa: "Andes Sur", obras: [...memoriaProyectos.obras], fallo: false };
  try {
    const supabase = await crearSupabase();
    const [obras, empresa] = await Promise.all([
      supabase.from("obra").select("id,nombre,proyecto_id").order("creado_en").order("nombre"),
      supabase.from("empresa").select("nombre").limit(1).maybeSingle(),
    ]);
    if (obras.error) console.error("[obra] no se pudieron leer las obras:", obras.error.message);
    return { empresa: empresa.data?.nombre ?? null, obras: (obras.data ?? []) as ObraSesion[], fallo: obras.error !== null };
  } catch (e) {
    console.error("[obra] no se pudieron leer las obras:", e);
    return { empresa: null, obras: [], fallo: true };
  }
});

/**
 * Obra con la que trabaja la pantalla: la de `?obra=` si es de la persona, si no la que eligió en
 * /proyectos, si no la primera de su empresa. null si no tiene ninguna.
 */
export async function obraActual(pedida?: string | string[]): Promise<ObraSesion | null> {
  const { obras } = await obrasDeSesion();
  const elegida = (await cookies()).get(COOKIE_OBRA)?.value;
  const de = (id: string | undefined) => (id ? obras.find((o) => o.id === id) : undefined);
  return de(typeof pedida === "string" ? pedida : undefined) ?? de(elegida) ?? obras[0] ?? null;
}

/** Si no hay ninguna construcción que mostrar, por qué y qué hacer. null si hay. */
export async function faltaObra(token: Token): Promise<FaltaObra | null> {
  const { obras, fallo } = await obrasDeSesion();
  if (obras.length > 0) return null;
  const puedeCrear = gestionanProyectos.includes(token.rol);
  if (fallo || modoEjemplo()) return explicarFaltaObra({ fallo, proyectos: [], puedeCrear });
  const { data, error } = await (await crearSupabase()).from("proyecto").select("nombre").order("creado_en").limit(2);
  if (error) console.error("[obra] no se pudieron leer los proyectos:", error.message);
  return explicarFaltaObra({ fallo: error !== null, proyectos: (data ?? []).map((p) => p.nombre as string), puedeCrear });
}
