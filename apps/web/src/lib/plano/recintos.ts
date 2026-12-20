import "server-only";
import type { Plano } from "@trenoma/contracts";
import { crearSupabase } from "@/lib/supabase";

/**
 * Carga en la obra los recintos nuevos de un plano recién guardado, para que el agente los encuentre y los hallazgos salgan
 * en el plano. Solo agrega los que faltan, con los permisos de la persona (RLS). Si falla, el plano ya quedó guardado:
 * el agente los carga la próxima vez que la jefa de obra le escriba.
 */
export async function cargarRecintos({ empresa_id, obra_id, recintos }: Plano): Promise<void> {
  // El mismo código puede repetirse en otro piso, pero en la base es único por obra.
  const filas = [...new Map(recintos.map((r) => [r.codigo, { empresa_id, obra_id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, m2: Math.max(r.m2, 0.01) }])).values()];
  try {
    const { error } = await (await crearSupabase()).from("recinto").upsert(filas, { onConflict: "obra_id,codigo", ignoreDuplicates: true });
    if (error) console.warn("No se pudieron cargar los recintos del plano:", error.message);
  } catch (e) {
    console.warn("No se pudieron cargar los recintos del plano:", e instanceof Error ? e.message : e);
  }
}
