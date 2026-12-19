import { API } from "@trenoma/contracts";
import { safeValidateUIMessages } from "ai";
import { reenviarAlAgente, urlAgente } from "@/lib/chat/agente";
import type { MensajeObra } from "@/lib/chat/mensajes";
import { responderEjemplo } from "@/lib/chat/respuesta-ejemplo";
import { errorApi, jwtSesion, sesionApi } from "@/lib/chat/sesion-api";
import { memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { modoEjemplo } from "@/lib/entorno";

// El agente puede tardar varios pasos (clasificar, ubicar, proponer).
export const maxDuration = 60;

/**
 * Chat de terreno (useChat del AI SDK). Recibe `EntradaChat` del contrato y responde el stream de mensajes.
 * - Con `AGENTE_URL`: lo reenvía al agente con el token de la sesión.
 * - Sin `AGENTE_URL`, o en modo de ejemplo: responde una propuesta de ejemplo. Sin Supabase no hay token que
 *   el agente acepte, y en Docker `AGENTE_URL` viene siempre puesta.
 */
export async function POST(request: Request) {
  const token = await sesionApi(API.chat.roles);
  if (token instanceof Response) return token;

  const entrada = API.chat.entrada.safeParse(await request.json().catch(() => null));
  if (!entrada.success) return errorApi(400, "entrada_invalida", "Falta la obra o el mensaje.");
  const mensajes = await safeValidateUIMessages<MensajeObra>({ messages: entrada.data.messages });
  if (!mensajes.success) return errorApi(400, "entrada_invalida", "El mensaje llegó con un formato que no se entiende.");

  const base = modoEjemplo() ? null : urlAgente();
  if (base) {
    const jwt = await jwtSesion();
    if (!jwt) return errorApi(401, "sin_sesion", "Tu sesión venció. Vuelve a entrar.");
    return reenviarAlAgente(base, entrada.data, token, jwt, request.signal);
  }
  // Igual que el agente: en pausa no recibe reportes.
  if (modoEjemplo() && !memoriaEjemplo().activo) {
    return errorApi(409, "agente_en_pausa", "La jefa de obra pausó el agente en esta obra");
  }
  // En el modo de ejemplo es lo esperado (plan B de la demo): se dice qué es, sin sonar a falla.
  const aviso = modoEjemplo() ? "Modo de ejemplo · datos ficticios" : "Respuesta de ejemplo: falta conectar el agente (AGENTE_URL).";
  return responderEjemplo(mensajes.data, token, entrada.data.obra_id, aviso);
}
