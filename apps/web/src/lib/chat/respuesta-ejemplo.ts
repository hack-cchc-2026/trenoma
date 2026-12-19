import "server-only";
import type { Token } from "@trenoma/contracts";
import { createUIMessageStream, createUIMessageStreamResponse, generateId } from "ai";
import { guardarPropuesta, memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { fechaChile, respuestaEjemplo } from "./ejemplo.ts";
import { fotoDe, textoDe, ultimoDelUsuario, type MensajeObra } from "./mensajes.ts";
import { PEDIR_ZONA, pideZona } from "./zona.ts";

const PREGUNTA = "¿Dónde es? Marca el recinto en el plano y armo la propuesta.";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Responde como el agente, sin modelo ni llaves: texto en trozos y un hallazgo propuesto de ejemplo. */
export function responderEjemplo(mensajes: MensajeObra[], token: Token, obraId: string, aviso: string): Response {
  const actual = ultimoDelUsuario(mensajes);
  // Si respondió al mapa, el reporte es el mensaje de antes y este solo trae el lugar.
  const ultimo = actual?.metadata?.solo_zona ? (ultimoDelUsuario(mensajes.filter((m) => !m.metadata?.solo_zona)) ?? actual) : actual;
  const memoria = memoriaEjemplo();
  const { texto, hallazgo } = respuestaEjemplo({
    texto: ultimo ? textoDe(ultimo) : "",
    fotoUrl: ultimo ? (fotoDe(ultimo)?.url ?? null) : null,
    autor: token,
    obraId,
    ahora: fechaChile(new Date()),
    numero: memoria.reportes + 1,
    marcada: actual?.metadata?.zona ?? ultimo?.metadata?.zona,
  });
  const preguntar = hallazgo.zona === null && !pideZona(mensajes.at(-2));
  if (!preguntar) memoria.reportes++;

  const stream = createUIMessageStream<MensajeObra>({
    async execute({ writer }) {
      writer.write({ type: "start" });
      writer.write({ type: "data-aviso", data: aviso });
      await esperar(500); // Que se vea "pensando", como con el agente real.
      if (preguntar) {
        const toolCallId = generateId();
        writer.write({ type: "tool-input-available", toolCallId, toolName: PEDIR_ZONA, input: {} });
        writer.write({ type: "tool-output-available", toolCallId, output: {} });
      }
      const id = generateId();
      writer.write({ type: "text-start", id });
      for (const palabra of (preguntar ? PREGUNTA : texto).split(/(?<= )/)) {
        writer.write({ type: "text-delta", id, delta: palabra });
        await esperar(25);
      }
      writer.write({ type: "text-end", id });
      if (!preguntar) {
        guardarPropuesta(memoria, hallazgo);
        writer.write({ type: "data-hallazgo", data: hallazgo });
      }
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
