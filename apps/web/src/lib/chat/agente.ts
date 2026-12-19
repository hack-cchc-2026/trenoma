import "server-only";
import { API, type EntradaChat, type Token } from "@trenoma/contracts";
import { UI_MESSAGE_STREAM_HEADERS } from "ai";
import { configSupabase } from "@/lib/entorno";
import { fotosParaAgente, type FotoLeida } from "./fotos-agente.ts";
import { fotoEjemplo, RUTA_FOTOS_EJEMPLO } from "./fotos.ts";
import { errorApi } from "./sesion-api.ts";

/** Origen del servicio del agente (services/agente), por ejemplo "http://localhost:4002". Vacío = no conectado. */
export function urlAgente(): string | null {
  const url = process.env.AGENTE_URL?.replace(/\/$/, "") || null;
  if (!url) console.error("[agente] falta AGENTE_URL en el .env");
  return url;
}

/** Para la persona. El detalle técnico queda en el log del servidor. */
export const SIN_AGENTE = "El agente no está conectado en este sitio. Avísale a quien lo administra.";

/**
 * Lee una foto que guardó esta misma app: en memoria (modo de ejemplo) o con su enlace firmado de Supabase Storage.
 * Nunca descarga de otro sitio, y solo fotos de la carpeta de la empresa del token.
 */
async function leerFotoPropia(url: string, token: Token, signal: AbortSignal): Promise<FotoLeida | null> {
  const prefijo = `${RUTA_FOTOS_EJEMPLO}/`;
  if (url.startsWith(prefijo)) return fotoEjemplo(url.slice(prefijo.length), token);
  const supabase = configSupabase();
  if (!supabase) return null;
  const destino = new URL(url, supabase.url);
  const bucket = process.env.FOTOS_BUCKET || "fotos";
  const carpeta = `/storage/v1/object/sign/${bucket}/${encodeURIComponent(token.empresa_id)}/`;
  if (destino.origin !== new URL(supabase.url).origin || !destino.pathname.startsWith(carpeta)) return null;
  const res = await fetch(destino, { signal });
  if (!res.ok) return null;
  return { tipo: res.headers.get("Content-Type")?.split(";")[0] ?? "", datos: await res.arrayBuffer() };
}

/**
 * Reenvía el chat al agente (`POST /api/chat`, contrato `API.chat`) y devuelve su stream tal cual.
 * `empresa_id` no se manda: el agente lo lee del token.
 */
export async function reenviarAlAgente(
  base: string,
  entrada: EntradaChat,
  token: Token,
  jwt: string | null,
  signal: AbortSignal,
): Promise<Response> {
  // El agente solo acepta la foto dentro del mensaje: se cambian los enlaces por su contenido.
  const messages = await fotosParaAgente(entrada.messages, (url) => leerFotoPropia(url, token, signal));
  let res: Response;
  try {
    res = await fetch(`${base}${API.chat.ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
      body: JSON.stringify({ obra_id: entrada.obra_id, messages, mapa: entrada.mapa }),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    console.error("[chat] el agente no responde:", e);
    return errorApi(502, "interno", "No pude hablar con el agente. Revisa la señal y vuelve a intentar.");
  }
  if (!res.ok || !res.body) {
    // Los errores del agente vienen como ErrorApi (JSON): se pasan igual, con su código.
    const cuerpo = await res.text().catch(() => "");
    return new Response(cuerpo || JSON.stringify({ error: { codigo: "interno", mensaje: `El agente respondió ${res.status}.` } }), {
      status: res.status === 200 ? 502 : res.status,
      headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
    });
  }
  return new Response(res.body, { status: 200, headers: UI_MESSAGE_STREAM_HEADERS });
}
