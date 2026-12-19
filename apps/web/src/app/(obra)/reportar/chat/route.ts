import { API } from "@trenoma/contracts";
import { safeValidateUIMessages } from "ai";
import { reenviarAlAgente, urlAgente } from "@/lib/chat/agente";
import type { MensajeObra } from "@/lib/chat/mensajes";
import { responderEjemplo } from "@/lib/chat/respuesta-ejemplo";
import { errorApi, jwtSesion, sesionApi } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";

// El agente puede tardar varios pasos (clasificar, ubicar, proponer).
export const maxDuration = 60;

/**
 * Chat de terreno (useChat del AI SDK). Recibe `EntradaChat` del contrato y responde el stream de mensajes.
 * - Con `AGENTE_URL`: lo reenvía al agente con el token de la sesión.
 * - Sin `AGENTE_URL`: responde una propuesta de ejemplo, para probar la pantalla sin el agente.
 */
export async function POST(request: Request) {
  const token = await sesionApi(API.chat.roles);
  if (token instanceof Response) return token;

  const entrada = API.chat.entrada.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return errorApi(400, "entrada_invalida", "Falta la obra o el mensaje.");
  const mensajes = await safeValidateUIMessages<MensajeObra>({ messages: entrada.data.messages });
  if (!mensajes.success) return errorApi(400, "entrada_invalida", "El mensaje llegó con un formato que no se entiende.");

  const base = urlAgente();
  if (base) {
    const jwt = await jwtSesion();
    if (!jwt && !modoEjemplo()) return errorApi(401, "sin_sesion", "Tu sesión venció. Vuelve a entrar.");
    return reenviarAlAgente(base, entrada.data, token, jwt, request.signal);
  }
  const aviso = modoEjemplo()
    ? "Respuesta de ejemplo: el agente todavía no está conectado."
    : "Respuesta de ejemplo: falta conectar el agente (AGENTE_URL).";
  return responderEjemplo(mensajes.data, token, entrada.data.obra_id, aviso);
}
