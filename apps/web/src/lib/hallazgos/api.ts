/** Manda la decisión al agente (`POST /api/hallazgos/:id/decision`, contrato `API.decidir`). */
import { API, ErrorApi, Hallazgo, type EntradaDecision } from "@trenoma/contracts";
import { ErrorDecision, SIN_RESPUESTA } from "./decidir.ts";

interface PedirDecision {
  hallazgoId: string;
  decision: EntradaDecision;
  /** JWT del login. El agente saca de ahí la empresa y quién decide. */
  token: string;
  base: string;
}

export async function enviarDecision({ hallazgoId, decision, token, base }: PedirDecision): Promise<Hallazgo> {
  const ruta = API.decidir.ruta.replace(":id", encodeURIComponent(hallazgoId));
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${ruta}`, {
      method: API.decidir.metodo,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(decision),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ErrorDecision(SIN_RESPUESTA);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    if (!error.success) throw new ErrorDecision(SIN_RESPUESTA);
    const { codigo, mensaje } = error.data.error;
    if (codigo === "sin_sesion") throw new ErrorDecision("Tu sesión venció. Vuelve a entrar para decidir.");
    if (codigo === "sin_permiso") throw new ErrorDecision("Solo la jefa de obra puede decidir sobre un hallazgo.");
    // Los demás ya vienen escritos para la persona: "No se puede aprobar H-031: ya está rechazado".
    throw new ErrorDecision(`${mensaje.replace(/\.$/, "")}.`);
  }
  const hallazgo = Hallazgo.safeParse(cuerpo);
  if (!hallazgo.success) throw new ErrorDecision(SIN_RESPUESTA);
  return hallazgo.data;
}
