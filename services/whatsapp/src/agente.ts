import { API, ErrorApi, Hallazgo } from "@trenoma/contracts";

/** Mensaje en el formato del chat de la app (`useChat`), que es el que acepta `POST /api/chat`. */
export interface MensajeChat {
  id: string;
  role: "user" | "assistant";
  parts: ({ type: "text"; text: string } | { type: "file"; mediaType: string; url: string })[];
  metadata?: { foto_id?: string };
}

export type RespuestaAgente =
  | { ok: true; texto: string; hallazgos: Hallazgo[] }
  | { ok: false; codigo: ErrorApi["error"]["codigo"] | "sin_conexion" | "tiempo" | "vacio"; mensaje: string };

/** Habla con el agente. Por defecto `fetch`; en pruebas, la app del agente directo. */
export type Pedir = (url: string, init: RequestInit) => Promise<Response>;

const TIEMPO_MAXIMO_MS = 150_000;

/**
 * Manda la conversación a `POST /api/chat` con el token de la persona, igual que `/reportar`,
 * y junta el texto del agente y los hallazgos (partes `data-hallazgo`) del stream.
 */
export async function hablarConAgente(opciones: {
  url: string;
  jwt: string;
  obra_id: string;
  mensajes: MensajeChat[];
  pedir?: Pedir;
}): Promise<RespuestaAgente> {
  const pedir = opciones.pedir ?? fetch;
  let res: Response;
  try {
    res = await pedir(`${opciones.url.replace(/\/$/, "")}${API.chat.ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opciones.jwt}` },
      body: JSON.stringify({ obra_id: opciones.obra_id, messages: opciones.mensajes }),
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
  } catch (e) {
    if ((e as Error)?.name === "TimeoutError") {
      console.warn("[whatsapp] el agente no terminó a tiempo");
      return { ok: false, codigo: "tiempo", mensaje: "El agente no terminó a tiempo" };
    }
    console.error("[whatsapp] el agente no responde:", e);
    return { ok: false, codigo: "sin_conexion", mensaje: "No pude hablar con el agente" };
  }

  if (!res.ok || !res.body) {
    const error = ErrorApi.safeParse(await res.json().catch(() => null));
    return error.success
      ? { ok: false, ...error.data.error }
      : { ok: false, codigo: "interno", mensaje: `El agente respondió ${res.status}` };
  }

  // Stream de mensajes de la UI del AI SDK: líneas `data: {...}` separadas por una línea en blanco.
  const textos: string[] = [];
  const hallazgos = new Map<string, Hallazgo>();
  let errores = 0;
  // El agente corta el stream con `abort` cuando se le acaba su tiempo máximo.
  let cortado = false;
  const texto = await res.text();
  for (const linea of texto.split("\n")) {
    if (!linea.startsWith("data: ")) continue;
    const dato = linea.slice(6).trim();
    if (dato === "[DONE]") break;
    let parte: { type?: string; delta?: string; data?: unknown; errorText?: string };
    try {
      parte = JSON.parse(dato);
    } catch {
      continue;
    }
    if (parte.type === "text-delta" && typeof parte.delta === "string") textos.push(parte.delta);
    else if (parte.type === "text-end") textos.push("\n");
    else if (parte.type === "data-hallazgo") {
      const h = Hallazgo.safeParse(parte.data);
      if (h.success) hallazgos.set(h.data.id, h.data);
    } else if (parte.type === "abort") {
      cortado = true;
    } else if (parte.type === "error") {
      errores++;
      console.error("[whatsapp] error del agente:", parte.errorText);
    }
  }

  const final = textos.join("").replace(/\n{3,}/g, "\n\n").trim();
  if (!final && hallazgos.size === 0) {
    if (cortado) return { ok: false, codigo: "tiempo", mensaje: "El agente no terminó a tiempo" };
    if (errores > 0) return { ok: false, codigo: "interno", mensaje: "El agente tuvo una falla" };
    return { ok: false, codigo: "vacio", mensaje: "El agente no escribió nada" };
  }
  return { ok: true, texto: final, hallazgos: [...hallazgos.values()] };
}
