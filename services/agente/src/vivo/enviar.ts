import { INTERNO, ResultadoEnvio } from "@trenoma/contracts";
import type { Enviar } from "./motor.ts";

/** Manda por el puente de WhatsApp (services/whatsapp). Sin secreto no hay puente: queda dicho en el panel del agente (Reportar). */
export function crearEnviar(url: string, secreto: string | undefined, pedir: typeof fetch = fetch): Enviar {
  return async (envio) => {
    if (!secreto) return "sin_whatsapp";
    const res = await pedir(`${url.replace(/\/$/, "")}${INTERNO.enviar}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secreto}` },
      body: JSON.stringify(envio),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`el puente respondió ${res.status}`);
    return ResultadoEnvio.parse(await res.json()).estado;
  };
}
