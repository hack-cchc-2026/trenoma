import { APICallError, RetryError, streamText, type LanguageModel, type ModelMessage, type ToolSet } from "ai";
import { INSTRUCCIONES } from "./instrucciones.ts";

/** Lo que se le pide al modelo cuando terminó sin escribir. Lo agrega el código, no la persona. */
const PEDIDO_CIERRE =
  "Terminaste sin escribirle nada a la persona. Sin usar herramientas, responde ahora en dos o tres frases con lo que encontraste: qué guardaste, o qué dato te falta para guardar el reporte.";

/** Si tampoco así escribe, el chat muestra esto en vez de quedar vacío. */
export const AVISO_SIN_TEXTO = {
  conHallazgo: "Dejé la propuesta lista para que la jefa de obra la revise.",
  sinHallazgo:
    "No alcancé a armar el reporte. Escríbeme de nuevo qué pasó y en qué recinto, por ejemplo: filtración en el baño del 204.",
} as const;

/** Cuando el modelo no contestó dentro del tiempo máximo. Sin esto, el chat quedaba en blanco. */
export const AVISO_SIN_TIEMPO =
  "El modelo de IA está muy lento y no alcanzó a responder, así que no quedó nada guardado. Intenta de nuevo en un minuto. Si se repite, avísale a la jefa de obra para que revise el modelo en Ajustes.";

/** Cuando el proveedor corta por cantidad de llamadas, como el plan gratuito de Gemini (15 por minuto). */
export const AVISO_LIMITE =
  "El modelo de IA llegó a su límite de uso. Espera un minuto y vuelve a intentar. Si sigue igual, la jefa de obra puede cambiar el modelo en Ajustes.";

/** El proveedor respondió 429: demasiadas llamadas, aun después de reintentar. */
export function esLimite(e: unknown): boolean {
  if (RetryError.isInstance(e)) return esLimite(e.lastError);
  return APICallError.isInstance(e) && e.statusCode === 429;
}

/**
 * Qué decirle a la persona cuando el proveedor de IA rechaza la llamada, o null si el error no es del proveedor.
 * Son los mismos casos que `explicar` de ia.ts (Ajustes), pero sin la URL ni la llave: lo lee también el capataz.
 */
export function avisoDelProveedor(e: unknown): string | null {
  if (RetryError.isInstance(e)) return avisoDelProveedor(e.lastError);
  if (esLimite(e)) return AVISO_LIMITE;
  if (!APICallError.isInstance(e)) return null;
  const { statusCode } = e;
  if (statusCode === 401 || statusCode === 403) {
    return "El servicio de IA rechazó la llave (puede estar vencida o mal copiada). La jefa de obra lo revisa en Ajustes con Probar conexión.";
  }
  if (statusCode === 402) return "El servicio de IA se quedó sin saldo o sin cuota. La jefa de obra lo revisa en Ajustes.";
  if (statusCode === 404) return "El modelo de IA elegido ya no existe o cambió de nombre. La jefa de obra elige otro en Ajustes.";
  if (statusCode && statusCode >= 500) return `El servicio de IA está con problemas (${statusCode}). Intenta de nuevo en un minuto.`;
  const texto = `${e.message} ${e.cause instanceof Error ? e.cause.message : ""}`;
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|fetch failed|Cannot connect/i.test(texto)) {
    return "No se pudo conectar con el servicio de IA. Intenta de nuevo en un minuto. Si sigue igual, la jefa de obra lo revisa en Ajustes.";
  }
  return null;
}

const TIEMPO_CIERRE_MS = 30_000;

/**
 * Algunos modelos (Gemini por la API compatible con OpenAI, modelos locales) terminan la vuelta de
 * herramientas sin texto, o se les acaban los pasos llamando herramientas. La persona veía un
 * mensaje vacío. Aquí se le da una vuelta más al modelo, sin poder usar herramientas, para que
 * cuente lo que hizo. Si falla o vuelve en blanco, queda un aviso fijo.
 */
export async function textoDeCierre(opciones: {
  modelo: LanguageModel;
  /** Lo que dijo la persona y lo que respondió el agente en esta vuelta, con sus herramientas. */
  mensajes: ModelMessage[];
  tools: ToolSet;
  propuestos: number;
  abortSignal?: AbortSignal;
  /** Qué decir si tampoco así contesta y no quedó nada guardado. */
  siNoContesta?: string;
}): Promise<string> {
  const aviso = opciones.propuestos > 0 ? AVISO_SIN_TEXTO.conHallazgo : (opciones.siNoContesta ?? AVISO_SIN_TEXTO.sinHallazgo);
  try {
    // Sin `execute`: aunque el modelo insista en llamar una herramienta, no corre ni guarda nada.
    const tools = Object.fromEntries(Object.entries(opciones.tools).map(([nombre, t]) => [nombre, { ...t, execute: undefined }]));
    const respuesta = streamText({
      model: opciones.modelo,
      instructions: INSTRUCCIONES,
      messages: [...opciones.mensajes, { role: "user", content: PEDIDO_CIERRE }],
      tools,
      toolChoice: "none",
      abortSignal: opciones.abortSignal,
      timeout: TIEMPO_CIERRE_MS,
      onError: () => {},
    });
    return (await respuesta.text).trim() || aviso;
  } catch (e) {
    console.warn("El modelo no pudo cerrar la respuesta:", (e as Error).message);
    return aviso;
  }
}
