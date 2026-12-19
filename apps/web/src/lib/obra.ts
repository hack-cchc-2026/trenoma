import "server-only";
import { obra as obraEjemplo } from "@trenoma/contracts/ejemplos";
import { cache } from "react";
import { modoEjemplo } from "./entorno";
import { crearSupabase } from "./supabase";

export interface ObraSesion {
  id: string;
  nombre: string;
}

export interface ObrasDeSesion {
  empresa: string | null;
  obras: ObraSesion[];
}

/**
 * Empresa y obras de la persona que entró. Con Supabase se leen con su sesión, así que las reglas RLS
 * de la base dejan solo las de su empresa. En modo de ejemplo, la obra ficticia.
 */
export const obrasDeSesion = cache(async (): Promise<ObrasDeSesion> => {
  if (modoEjemplo()) return { empresa: "Andes Sur", obras: [{ id: obraEjemplo.id, nombre: obraEjemplo.nombre }] };
  try {
    const supabase = await crearSupabase();
    const [obras, empresa] = await Promise.all([
      supabase.from("obra").select("id,nombre").order("nombre"),
      supabase.from("empresa").select("nombre").limit(1).maybeSingle(),
    ]);
    if (obras.error) console.error("[obra] no se pudieron leer las obras:", obras.error.message);
    return { empresa: empresa.data?.nombre ?? null, obras: (obras.data ?? []) as ObraSesion[] };
  } catch (e) {
    console.error("[obra] no se pudieron leer las obras:", e);
    return { empresa: null, obras: [] };
  }
});

/**
 * Obra con la que trabaja la pantalla: la de `?obra=` si es de la persona, o la primera de su empresa.
 * null si no tiene ninguna.
 */
export async function obraActual(pedida?: string | string[]): Promise<ObraSesion | null> {
  const { obras } = await obrasDeSesion();
  const id = typeof pedida === "string" ? pedida : undefined;
  return obras.find((o) => o.id === id) ?? obras[0] ?? null;
}
