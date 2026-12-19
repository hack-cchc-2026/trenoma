import { timingSafeEqual } from "node:crypto";
import { API, INTERNO, RespuestaAgente } from "@trenoma/contracts";
import type { Pedir } from "./agente.ts";
import type { Foto } from "./supabase.ts";

/** Lo que el puente habla con el agente de fondo (3.28), además del chat. */
export interface OpcionesInterno {
  agenteUrl: string;
  /** `AGENTE_INTERNO_SECRETO`, el mismo del agente. */
  secreto: string | undefined;
  pedir?: Pedir;
}

const TIEMPO_MS = 45_000;

async function leerRespuesta(res: Response): Promise<string | null> {
  if (!res.ok) throw new Error(`el agente respondió ${res.status}`);
  return RespuestaAgente.parse(await res.json()).respuesta;
}

export type Interno = ReturnType<typeof crearInterno>;

export function crearInterno({ agenteUrl, secreto, pedir = fetch }: OpcionesInterno) {
  const base = agenteUrl.replace(/\/$/, "");
  return {
    /** Alguien sin cuenta escribió: puede ser un trabajador. null si no lo es, o si no hay secreto. */
    async deTrabajador(empresa_id: string, telefono: string, texto: string, foto: Foto | null): Promise<string | null> {
      if (!secreto) return null;
      const res = await pedir(`${base}${INTERNO.recibir}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secreto}` },
        body: JSON.stringify({ empresa_id, telefono, texto: texto.slice(0, 4000), foto: foto && { tipo: foto.mediaType, datos: foto.datos.toString("base64") } }),
        signal: AbortSignal.timeout(TIEMPO_MS),
      });
      return leerRespuesta(res);
    },

    /** "OK H-014" de la jefa, con su sesión. null si no era una respuesta al agente de fondo. */
    async deJefa(jwt: string, texto: string, en_conversacion: boolean): Promise<string | null> {
      const res = await pedir(`${base}${API.responderAgente.ruta}`, {
        method: API.responderAgente.metodo,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
        body: JSON.stringify({ texto, en_conversacion }),
        signal: AbortSignal.timeout(TIEMPO_MS),
      });
      return leerRespuesta(res);
    },
  };
}

/** El encabezado trae el secreto. Compara en tiempo constante. */
export function traeSecreto(authorization: string | undefined, secreto: string): boolean {
  const [a, b] = [Buffer.from(authorization ?? ""), Buffer.from(`Bearer ${secreto}`)];
  return a.length === b.length && timingSafeEqual(a, b);
}
