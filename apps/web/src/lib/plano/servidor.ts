import "server-only";
import type { Hallazgo, Plano } from "@trenoma/contracts";
import { planosEjemplo, type PlanoEjemplo } from "@/ejemplos/planos";
import { memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { crearSupabase } from "@/lib/supabase";
import { obraActual, obrasDeSesion } from "@/lib/obra";
import { ErrorPlano, pedirHallazgos, pedirPlano } from "./api.ts";

export interface PlanoPantalla {
  plano: Plano;
  hallazgos: Hallazgo[];
  /** Qué se está mostrando, si no es el plano real de la obra. */
  aviso: string | null;
  /** En modo de ejemplo, cuál de los planos de ejemplo. */
  ejemplo: PlanoEjemplo["id"] | null;
  /** Los hallazgos son los de la obra: se pueden decidir. */
  conDecisiones: boolean;
  obraId: string | null;
}

/**
 * El plano que ve la pantalla /plano.
 * - Modo de ejemplo: uno de los planos de ejemplo (`?ejemplo=`), sin backend ni login.
 * - Con Supabase: lo pide a PLANO (`PLANO_URL` en el .env) con el token de la sesión, para la obra de la persona
 *   (`obraActual`: la de `?obra=` si es suya, o la primera de su empresa).
 *   Si falta algo o PLANO responde error, muestra el de ejemplo y lo dice.
 */
/** 3.23 · En modo de ejemplo, los planos editados quedan en memoria del servidor (se borran al reiniciar). */
export const planosEditadosEjemplo = (): Map<string, Plano> =>
  ((globalThis as { __planosEditadosModuar?: Map<string, Plano> }).__planosEditadosModuar ??= new Map());

export async function planoDePantalla({ obraId, ejemplo, empresaId }: { obraId?: string; ejemplo?: string; empresaId?: string }): Promise<PlanoPantalla> {
  const elegido = planosEjemplo.find((p) => p.id === ejemplo) ?? planosEjemplo[0]!;
  if (modoEjemplo()) {
    // Los Aromos es la obra del modo de ejemplo: muestra lo reportado y decidido en la app. Los otros, sus datos fijos.
    const viva = elegido.id === "aromos";
    const editado = planosEditadosEjemplo().get(elegido.id);
    // Igual que Aprobar: solo los hallazgos de la empresa de la sesión.
    const hallazgos = viva ? [...memoriaEjemplo().hallazgos.values()].filter((h) => !empresaId || h.empresa_id === empresaId) : elegido.hallazgos;
    return { plano: editado ?? elegido.plano, hallazgos, aviso: "Plano de ejemplo con datos ficticios.", ejemplo: elegido.id, conDecisiones: viva, obraId: null };
  }

  const respaldo = (aviso: string): PlanoPantalla => ({ plano: elegido.plano, hallazgos: [], aviso, ejemplo: null, conDecisiones: false, obraId: null });
  const base = process.env.PLANO_URL;
  if (!base || !configSupabase()) return respaldo("El servicio de planos no está conectado en este sitio. Ves un plano de ejemplo.");
  const obra = await obraActual(obraId);
  if (!obra) return respaldo("No hay una construcción para mostrar. Ves un plano de ejemplo.");
  const { data } = await (await crearSupabase()).auth.getSession();
  if (!data.session) return respaldo("Tu sesión venció. Vuelve a entrar para ver el plano.");
  try {
    const token = data.session.access_token;
    const agente = process.env.AGENTE_URL;
    const [plano, hallazgos] = await Promise.all([
      pedirPlano({ obraId: obra.id, token, base }),
      // Los hallazgos los entrega el agente (GET /api/hallazgos). Si fallan, el plano se ve igual, sin ellos.
      agente
        ? pedirHallazgos({ obraId: obra.id, token, base: agente }).then(
            (lista) => ({ lista, aviso: null }),
            (e: unknown) => ({ lista: [], aviso: e instanceof Error ? e.message : "No se pudieron traer los hallazgos." }),
          )
        : { lista: [], aviso: "El agente no está conectado en este sitio: el plano va sin hallazgos." },
    ]);
    return { plano, hallazgos: hallazgos.lista, aviso: hallazgos.aviso, ejemplo: null, conDecisiones: true, obraId: obra.id };
  } catch (e) {
    return respaldo(`${e instanceof Error ? e.message : "No se pudo traer el plano."} Ves un plano de ejemplo.`);
  }
}


/**
 * 3.31 · El plano para marcar la zona de un reporte. A diferencia de `/plano`, nunca cae en el de ejemplo:
 * marcar un recinto que no es de la obra dejaría el hallazgo en otro lugar. Si no hay plano, lanza `ErrorPlano`.
 */
export async function planoParaMarcar(obraId: string): Promise<Plano> {
  if (modoEjemplo()) return planosEditadosEjemplo().get("aromos") ?? planosEjemplo[0]!.plano;
  if (!(await obrasDeSesion()).obras.some((o) => o.id === obraId)) throw new ErrorPlano("Esta construcción no está entre las tuyas.", "no_existe");
  const base = process.env.PLANO_URL;
  if (!base) throw new ErrorPlano("El servicio de planos no está conectado en este sitio.", "interno");
  const { data } = await (await crearSupabase()).auth.getSession();
  if (!data.session) throw new ErrorPlano("Tu sesión venció. Vuelve a entrar.", "sin_sesion");
  return pedirPlano({ obraId, token: data.session.access_token, base });
}
