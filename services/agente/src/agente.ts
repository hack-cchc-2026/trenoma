import type { Hallazgo } from "@trenoma/contracts";
import { isStepCount, ToolLoopAgent, type LanguageModel } from "ai";
import type { Alcance, Base } from "./base.ts";
import { ErrorAgente } from "./errores.ts";
import { crearHerramientas } from "./herramientas.ts";
import { INSTRUCCIONES } from "./instrucciones.ts";
import { leerMensajes } from "./mensajes.ts";

/** Vueltas máximas entre el modelo y las herramientas en un mensaje. */
export const MAX_PASOS = 10;

export interface OpcionesAgente {
  modelo: LanguageModel;
  base: Base;
  alcance: Alcance;
  /** UIMessage del AI SDK, tal como llegan del chat. */
  mensajes: unknown[];
  /** Recibe cada hallazgo guardado. */
  alProponer?: (hallazgo: Hallazgo) => void;
}

/**
 * Arma el agente para un mensaje de un usuario en una obra. Se crea uno por petición, porque sus
 * herramientas quedan atadas a esa empresa y esa obra.
 */
export async function prepararAgente({ modelo, base, alcance, mensajes, alProponer }: OpcionesAgente) {
  const conversacion = leerMensajes(mensajes);

  const [obra] = await base.comoUsuario(alcance.token, (consultar) =>
    consultar<{ agente_pausado: boolean }>(
      "select agente_pausado from public.obra where empresa_id = $1 and id::text = $2",
      [alcance.token.empresa_id, alcance.obra_id],
    ),
  );
  if (!obra) throw new ErrorAgente("no_existe", "Esa obra no existe");
  if (obra.agente_pausado) throw new ErrorAgente("agente_en_pausa", "La jefa de obra pausó el agente en esta obra");

  const agente = new ToolLoopAgent({
    model: modelo,
    instructions: INSTRUCCIONES,
    tools: crearHerramientas(base, alcance, conversacion, alProponer),
    stopWhen: isStepCount(MAX_PASOS),
  });
  return { agente, mensajes: conversacion.mensajes };
}
