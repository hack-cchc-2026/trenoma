/**
 * Modelo de IA de la empresa, contra el servicio del agente: `GET`, `PUT` y `DELETE /api/agente/modelo`
 * y `POST /api/agente/modelo/prueba` (contratos `API.verConfigIA`, `guardarConfigIA`, `restaurarConfigIA`
 * y `probarConfigIA`). La llave va solo de ida: el agente nunca la devuelve.
 */
import { API, ConfigIA, ErrorApi, PruebaIA, type EntradaConfigIA } from "@trenoma/contracts";

export class ErrorIA extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorIA";
  }
}

const MENSAJES: Partial<Record<ErrorApi["error"]["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  sin_permiso: "Solo la jefa de obra puede ver y cambiar el modelo de IA.",
  no_existe: "El agente no tiene esta función. Actualízalo a la última versión.",
};

interface Esquema<T> {
  safeParse(valor: unknown): { success: true; data: T } | { success: false };
}

export interface PedidoIA {
  /** JWT del login. */
  token: string;
  /** Origen del servicio del agente, por ejemplo "http://localhost:4002". */
  base: string;
  signal?: AbortSignal;
}

export const SIN_RED_IA = "No se pudo hablar con el agente. Revisa que esté corriendo y vuelve a intentar.";

async function llamar<T>(ruta: string, { token, base, signal }: PedidoIA, salida: Esquema<T>, method: string, body: unknown, espera: number): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${ruta}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: signal ?? AbortSignal.timeout(espera),
    });
  } catch {
    throw new ErrorIA(SIN_RED_IA);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    if (!error.success) throw new ErrorIA(SIN_RED_IA);
    const { codigo, mensaje } = error.data.error;
    throw new ErrorIA(MENSAJES[codigo] ?? `${mensaje.replace(/\.$/, "")}.`);
  }
  const datos = salida.safeParse(cuerpo);
  if (!datos.success) throw new ErrorIA(SIN_RED_IA);
  return datos.data;
}

export const pedirConfigIA = (p: PedidoIA) => llamar(API.verConfigIA.ruta, p, ConfigIA, API.verConfigIA.metodo, undefined, 15_000);

export const enviarConfigIA = (p: PedidoIA, entrada: EntradaConfigIA) =>
  llamar(API.guardarConfigIA.ruta, p, ConfigIA, API.guardarConfigIA.metodo, entrada, 15_000);

export const restaurarConfigIA = (p: PedidoIA) => llamar(API.restaurarConfigIA.ruta, p, ConfigIA, API.restaurarConfigIA.metodo, undefined, 15_000);

/** La prueba puede tardar: Ollama carga el modelo la primera vez. */
export const probarConfigIA = (p: PedidoIA, entrada: EntradaConfigIA) =>
  llamar(API.probarConfigIA.ruta, p, PruebaIA, API.probarConfigIA.metodo, entrada, 200_000);
