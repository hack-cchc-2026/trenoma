/**
 * Registro y estado del agente, contra el servicio del agente: `GET /api/registro`, `GET /api/agente`
 * y `PUT /api/agente` (contratos `API.listarRegistro`, `API.verAgente` y `API.pausarAgente`).
 * `empresa_id` nunca se manda: el agente lo lee del token.
 */
import { API, ErrorApi, EstadoAgente, Registro, type EntradaAgente } from "@trenoma/contracts";

export class ErrorRegistro extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorRegistro";
  }
}

export const SIN_RESPUESTA_PAUSA = "No se sabe si el cambio quedó guardado. Revisa la señal y recarga antes de repetirlo.";

export type Mensajes = Partial<Record<ErrorApi["error"]["codigo"], string>>;
const MENSAJES: Mensajes = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  sin_permiso: "Solo la jefa de obra puede pausar o reanudar el agente.",
  no_existe: "No se encontró la obra.",
};

/** Lo que se usa de un esquema zod, sin depender de zod directo. */
interface Esquema<T> {
  safeParse(valor: unknown): { success: true; data: T } | { success: false };
}

interface Pedido {
  obraId: string;
  /** JWT del login. */
  token: string;
  /** Origen del servicio del agente, por ejemplo "http://localhost:4002". */
  base: string;
  signal?: AbortSignal;
}

/** Llama al agente con la sesión de la persona y revisa la respuesta contra el contrato. */
export async function llamar<T>(
  ruta: string,
  { token, base, signal }: Omit<Pedido, "obraId">,
  salida: Esquema<T>,
  init: { method: string; body?: string },
  sinRed: string,
  mensajes: Mensajes = MENSAJES,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${ruta}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      signal: signal ?? AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ErrorRegistro(sinRed);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    if (!error.success) throw new ErrorRegistro(sinRed);
    const { codigo, mensaje } = error.data.error;
    throw new ErrorRegistro(mensajes[codigo] ?? `${mensaje.replace(/\.$/, "")}.`);
  }
  const datos = salida.safeParse(cuerpo);
  if (!datos.success) throw new ErrorRegistro(sinRed);
  return datos.data;
}

const porObra = (ruta: string, obraId: string) => `${ruta}?${new URLSearchParams({ obra_id: obraId })}`;
const SIN_RED = "No se pudo traer el registro. Revisa la señal y vuelve a intentar.";

/** Bitácora de la obra, del más nuevo al más antiguo. */
export function pedirRegistro(p: Pedido): Promise<Registro[]> {
  return llamar(porObra(API.listarRegistro.ruta, p.obraId), p, Registro.array(), { method: API.listarRegistro.metodo }, SIN_RED);
}

export function pedirAgente(p: Pedido): Promise<EstadoAgente> {
  return llamar(porObra(API.verAgente.ruta, p.obraId), p, EstadoAgente, { method: API.verAgente.metodo }, SIN_RED);
}

/** Pausa (`activo: false`) o reanuda el agente. La base deja la acción en el registro a nombre de quien la hizo. */
export function enviarPausa(p: Pedido & { activo: boolean; motivo?: string }): Promise<EstadoAgente> {
  const entrada: EntradaAgente = { obra_id: p.obraId, activo: p.activo, ...(p.motivo?.trim() ? { motivo: p.motivo.trim() } : {}) };
  return llamar(API.pausarAgente.ruta, p, EstadoAgente, { method: API.pausarAgente.metodo, body: JSON.stringify(entrada) }, SIN_RESPUESTA_PAUSA);
}
