/**
 * WhatsApp de cada persona, contra el puente (services/whatsapp): `GET` y `PUT /api/whatsapp`
 * (contratos `API.verWhatsApp` y `API.guardarWhatsApp`). Y el número de la empresa, que la jefa de obra
 * vincula con un QR: `/api/whatsapp/vinculo`.
 */
import { API, ErrorApi, EstadoWhatsApp, VinculoWhatsApp, type EntradaWhatsApp } from "@trenoma/contracts";

export class ErrorWhatsApp extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorWhatsApp";
  }
}

export interface PedidoWhatsApp {
  /** JWT del login. */
  token: string;
  /** Origen del puente, por ejemplo "http://localhost:4004". */
  base: string;
}

export const SIN_RED_WHATSAPP = "WhatsApp no responde en este momento. Vuelve a intentar en unos minutos.";

const MENSAJES: Partial<Record<ErrorApi["error"]["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  no_existe: "Esa persona no está en tu empresa.",
};

interface Llamada<T> {
  metodo: string;
  ruta: string;
  salida: { safeParse: (json: unknown) => { success: true; data: T } | { success: false } };
}

async function llamar<T>({ metodo, ruta, salida }: Llamada<T>, { token, base }: PedidoWhatsApp, cuerpo?: EntradaWhatsApp): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(json);
    if (!error.success) throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
    const { codigo, mensaje } = error.data.error;
    throw new ErrorWhatsApp(MENSAJES[codigo] ?? `${mensaje.replace(/\.$/, "")}.`);
  }
  const respuesta = salida.safeParse(json);
  if (!respuesta.success) throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
  return respuesta.data;
}

export const pedirWhatsApp = (p: PedidoWhatsApp): Promise<EstadoWhatsApp> => llamar(API.verWhatsApp, p);
export const enviarWhatsApp = (p: PedidoWhatsApp, entrada: EntradaWhatsApp): Promise<EstadoWhatsApp> => llamar(API.guardarWhatsApp, p, entrada);

const VINCULO = { ver: API.verVinculoWhatsApp, vincular: API.vincularWhatsApp, desvincular: API.desvincularWhatsApp } as const;
export type AccionVinculo = keyof typeof VINCULO;
export const pedirVinculo = (p: PedidoWhatsApp, accion: AccionVinculo): Promise<VinculoWhatsApp> => llamar(VINCULO[accion], p);

/** Dibuja el QR como un solo trazo de SVG, en una cuadrícula de 1 por cuadro. */
export function trazoQR(filas: string[]): string {
  return filas.flatMap((fila, y) => [...fila.matchAll(/1+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join("");
}

/** "56912345678" → "+56 9 1234 5678". */
export function celularLegible(telefono: string | null): string {
  if (!telefono) return "";
  const m = /^56(9)(\d{4})(\d{4})$/.exec(telefono);
  return m ? `+56 ${m[1]} ${m[2]} ${m[3]}` : `+${telefono}`;
}
