import "server-only";
import type { Token } from "@trenoma/contracts";
import { createUIMessageStream, createUIMessageStreamResponse, generateId } from "ai";
import { fechaChile, respuestaEjemplo } from "./ejemplo.ts";
import { fotoDe, textoDe, ultimoDelUsuario, type MensajeObra } from "./mensajes.ts";

const contador = globalThis as { __hallazgosEjemplo?: number };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Responde como el agente, sin modelo ni llaves: texto en trozos y un hallazgo propuesto de ejemplo. */
export function responderEjemplo(mensajes: MensajeObra[], token: Token, obraId: string, aviso: string): Response {
  const ultimo = ultimoDelUsuario(mensajes);
  const numero = (contador.__hallazgosEjemplo = (contador.__hallazgosEjemplo ?? 0) + 1);
  const { texto, hallazgo } = respuestaEjemplo({
    texto: ultimo ? textoDe(ultimo) : "",
    fotoUrl: ultimo ? (fotoDe(ultimo)?.url ?? null) : null,
    autor: token,
    obraId,
    ahora: fechaChile(new Date()),
    numero,
  });

  const stream = createUIMessageStream<MensajeObra>({
    async execute({ writer }) {
      writer.write({ type: "start" });
      writer.write({ type: "data-aviso", data: aviso });
      await esperar(500); // Que se vea "pensando", como con el agente real.
      const id = generateId();
      writer.write({ type: "text-start", id });
      for (const palabra of texto.split(/(?<= )/)) {
        writer.write({ type: "text-delta", id, delta: palabra });
        await esperar(25);
      }
      writer.write({ type: "text-end", id });
      writer.write({ type: "data-hallazgo", data: hallazgo });
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
