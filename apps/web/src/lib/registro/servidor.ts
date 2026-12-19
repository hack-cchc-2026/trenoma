import "server-only";
import type { Registro, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import type { RegistroVista } from "@trenoma/ui";
import { urlAgente } from "@/lib/chat/agente";
import { fechaChile } from "@/lib/chat/ejemplo";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { enviarPausa, ErrorRegistro, pedirAgente, pedirRegistro } from "./api.ts";
import { masNuevoPrimero } from "./cuando.ts";
import { vistaDeRegistro } from "./vista.ts";

// Modo de ejemplo: el estado del agente y lo que se agrega viven en memoria y se pierden al reiniciar.
const memoria = ((globalThis as { __registroEjemplo?: { activo: boolean; agregado: Registro[] } }).__registroEjemplo ??= {
  activo: true,
  agregado: [],
});

export interface Bitacora {
  items: RegistroVista[];
  /** null si no se pudo leer el estado del agente. */
  activo: boolean | null;
  /** Obra que se está viendo; la acción de pausa la vuelve a pedir con la sesión. null en modo de ejemplo. */
  obraId: string | null;
  aviso: string | null;
  error: string | null;
}

const conError = (error: string): Bitacora => ({ items: [], activo: null, obraId: null, aviso: null, error });

/** Registro de la obra de la persona y si el agente está activo. Empresa y permisos salen del token. */
export async function bitacoraDePantalla(token: Token, obraPedida?: string | string[]): Promise<Bitacora> {
  const ahora = new Date();
  if (modoEjemplo()) {
    const registro = [...memoria.agregado, ...ejemplos.registro].filter((r) => r.empresa_id === token.empresa_id);
    return {
      items: masNuevoPrimero(registro).map((r) => vistaDeRegistro(r, ahora)),
      activo: memoria.activo,
      obraId: null,
      aviso: "Datos de ejemplo. Lo que hagas se borra al reiniciar el servidor.",
      error: null,
    };
  }

  const base = urlAgente();
  if (!base) return conError("Falta conectar el agente (AGENTE_URL en el .env) para traer el registro.");
  const jwt = await jwtSesion();
  if (!jwt) return conError("Tu sesión venció. Vuelve a entrar para ver el registro.");
  const obra = await obraActual(obraPedida);
  if (!obra) return conError("Tu usuario no tiene una obra asignada, o no se pudo leer. Revisa la señal y vuelve a intentar.");

  const pedido = { obraId: obra.id, token: jwt, base };
  const [registro, agente] = await Promise.allSettled([pedirRegistro(pedido), pedirAgente(pedido)]);
  if (registro.status === "rejected") {
    return conError(registro.reason instanceof ErrorRegistro ? registro.reason.message : "No se pudo traer el registro. Vuelve a intentar.");
  }
  return {
    items: masNuevoPrimero(registro.value).map((r) => vistaDeRegistro(r, ahora)),
    activo: agente.status === "fulfilled" ? agente.value.activo : null,
    obraId: obra.id,
    aviso: agente.status === "rejected" ? "No se pudo saber si el agente está activo. Recarga para volver a intentar." : null,
    error: null,
  };
}

/** Pausa o reanuda. Quien llama ya revisó la sesión y el rol. Lanza ErrorRegistro si no se puede. */
export async function cambiarAgente(token: Token, activo: boolean, obraPedida?: string, motivo?: string): Promise<boolean> {
  if (modoEjemplo()) {
    if (memoria.activo === activo) return activo;
    memoria.activo = activo;
    const { obra } = ejemplos;
    memoria.agregado.unshift({
      id: `reg-ejemplo-${Date.now()}`,
      empresa_id: token.empresa_id,
      obra_id: obra.id,
      hallazgo_id: null,
      quien: { tipo: "persona", id: token.sub, nombre: token.nombre, rol: token.rol },
      accion: activo ? "reanudar_agente" : "pausar_agente",
      que: activo ? "reanudó el agente" : "pausó el agente",
      cuando: fechaChile(new Date()),
      por_que: motivo?.trim() || null,
    });
    return activo;
  }
  const base = urlAgente();
  if (!base) throw new ErrorRegistro("Falta conectar el agente (AGENTE_URL en el .env).");
  const jwt = await jwtSesion();
  if (!jwt) throw new ErrorRegistro("Tu sesión venció. Vuelve a entrar.");
  const obra = await obraActual(obraPedida);
  if (!obra) throw new ErrorRegistro("Tu usuario no tiene una obra asignada.");
  return (await enviarPausa({ obraId: obra.id, token: jwt, base, activo, motivo })).activo;
}
