import type { Hallazgo } from "@trenoma/contracts";
import { isStepCount, ToolLoopAgent, type LanguageModel } from "ai";
import type { MisPlanos } from "./archivos.ts";
import type { Alcance, Base } from "./base.ts";
import { ErrorAgente } from "./errores.ts";
import { exigirObra } from "./hallazgos.ts";
import { crearHerramientas } from "./herramientas.ts";
import { INSTRUCCIONES } from "./instrucciones.ts";
import { leerMensajes } from "./mensajes.ts";
import type { Motor } from "./vivo/motor.ts";
import type { LeerPlano } from "./vivo/plano.ts";

/** Vueltas máximas entre el modelo y las herramientas en un mensaje: un reporte usa 7 si las llama de a una, más correcciones. */
export const MAX_PASOS = 14;

export interface OpcionesAgente {
  modelo: LanguageModel;
  base: Base;
  alcance: Alcance;
  /** UIMessage del AI SDK, tal como llegan del chat. */
  mensajes: unknown[];
  /** Recibe cada hallazgo guardado. */
  alProponer?: (hallazgo: Hallazgo) => void;
  /** El agente de fondo, para avisarle a la gente cuando lo piden en el chat. */
  motor?: Motor;
  /** Los planos CAD de la obra, para encontrarlos en el chat. */
  planos?: MisPlanos;
  /** La persona puede marcar el recinto en el plano (la web). Sin esto no existe `pedir_zona`. */
  mapa?: boolean;
  /** El plano de la obra, para cargar los recintos que falten en la base. */
  leerPlano?: LeerPlano;
}

/**
 * Arma el agente para un mensaje de un usuario en una obra. Se crea uno por petición, porque sus
 * herramientas quedan atadas a esa empresa y esa obra.
 */
export async function prepararAgente({ modelo, base, alcance, mensajes, alProponer, motor, planos, mapa = false, leerPlano }: OpcionesAgente) {
  const conversacion = leerMensajes(mensajes);

  const obra = await base.comoUsuario(alcance.token, (consultar) => exigirObra(consultar, alcance));
  if (obra.agente_pausado) throw new ErrorAgente("agente_en_pausa", "La jefa de obra pausó el agente en esta obra");

  const agente = new ToolLoopAgent({
    model: modelo,
    instructions: INSTRUCCIONES,
    tools: crearHerramientas(base, alcance, conversacion, alProponer, motor, planos, mapa, leerPlano),
    stopWhen: isStepCount(MAX_PASOS),
  });
  return { agente, mensajes: conversacion.mensajes };
}
