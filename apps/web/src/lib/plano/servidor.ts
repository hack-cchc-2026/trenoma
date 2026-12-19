import "server-only";
import type { Hallazgo, Plano } from "@trenoma/contracts";
import { planosEjemplo, type PlanoEjemplo } from "@/ejemplos/planos";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { crearSupabase } from "@/lib/supabase";
import { pedirPlano } from "./api.ts";

export interface PlanoPantalla {
  plano: Plano;
  hallazgos: Hallazgo[];
  /** Qué se está mostrando, si no es el plano real de la obra. */
  aviso: string | null;
  /** En modo de ejemplo, cuál de los planos de ejemplo. */
  ejemplo: PlanoEjemplo["id"] | null;
}

/**
 * El plano que ve la pantalla /plano.
 * - Modo de ejemplo: uno de los planos de ejemplo (`?ejemplo=`), sin backend ni login.
 * - Con Supabase: lo pide a PLANO (`PLANO_URL` en el .env) con el token de la sesión, para la obra `?obra=`.
 *   Si falta algo o PLANO responde error, muestra el de ejemplo y lo dice.
 */
export async function planoDePantalla({ obraId, ejemplo }: { obraId?: string; ejemplo?: string }): Promise<PlanoPantalla> {
  const elegido = planosEjemplo.find((p) => p.id === ejemplo) ?? planosEjemplo[0]!;
  if (modoEjemplo()) return { plano: elegido.plano, hallazgos: elegido.hallazgos, aviso: "Plano de ejemplo con datos ficticios.", ejemplo: elegido.id };

  const respaldo = (aviso: string): PlanoPantalla => ({ plano: elegido.plano, hallazgos: [], aviso, ejemplo: null });
  const base = process.env.PLANO_URL;
  if (!base || !configSupabase()) return respaldo("Falta conectar PLANO (PLANO_URL). Ves un plano de ejemplo.");
  if (!obraId) return respaldo("Falta elegir la obra. Ves un plano de ejemplo.");
  const { data } = await (await crearSupabase()).auth.getSession();
  if (!data.session) return respaldo("Tu sesión venció. Vuelve a entrar para ver el plano.");
  try {
    const plano = await pedirPlano({ obraId, token: data.session.access_token, base });
    // Los hallazgos llegan con 1.x (GET /api/hallazgos). Mientras, el plano va sin ellos.
    return { plano, hallazgos: [], aviso: null, ejemplo: null };
  } catch (e) {
    return respaldo(`${e instanceof Error ? e.message : "No se pudo traer el plano."} Ves un plano de ejemplo.`);
  }
}

