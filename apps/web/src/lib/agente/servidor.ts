import "server-only";
import type { Autonomia, EntradaEncargo, Token, VistaAgente } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { SIN_AGENTE, urlAgente } from "@/lib/chat/agente";
import { fechaChile } from "@/lib/chat/ejemplo";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { guardarDecision, memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { modoEjemplo } from "@/lib/entorno";
import { aplicarDecision } from "@/lib/hallazgos/decidir";
import { obraActual } from "@/lib/obra";
import { ErrorRegistro } from "@/lib/registro/api";
import { enviarAsistencia, enviarAutonomia, enviarEncargo, pedirVivo } from "./api.ts";
import { cambiarAutonomiaEjemplo, decidirEjemplo, marcarEjemplo, vistaEjemplo } from "./ejemplo.ts";

export type Vivo = { vista: VistaAgente; obraId: string | null; aviso: string | null; error: null } | { vista: null; obraId: null; aviso: null; error: string };

const conError = (error: string): Vivo => ({ vista: null, obraId: null, aviso: null, error });

async function sesion() {
  const base = urlAgente();
  if (!base) throw new ErrorRegistro(SIN_AGENTE);
  const token = await jwtSesion();
  if (!token) throw new ErrorRegistro("Tu sesión venció. Vuelve a entrar.");
  return { base, token };
}

/** Todo lo del panel del agente (Reportar). Empresa y permisos salen del token. */
export async function vivoDePantalla(obraPedida?: string | string[]): Promise<Vivo> {
  if (modoEjemplo()) {
    return { vista: structuredClone({ ...vistaEjemplo(), activo: memoriaEjemplo().activo }), obraId: null, aviso: "Datos de ejemplo: no se manda ningún WhatsApp. Lo que hagas se borra al reiniciar el servidor.", error: null };
  }
  const obra = await obraActual(obraPedida);
  if (!obra) return conError("No hay una construcción para mostrar. Créala o elígela en Proyectos.");
  try {
    return { vista: await pedirVivo(await sesion(), obra.id), obraId: obra.id, aviso: null, error: null };
  } catch (e) {
    return conError(e instanceof ErrorRegistro ? e.message : "No se pudo traer lo que hace el agente. Vuelve a intentar.");
  }
}

const quien = (t: Token) => ({ id: t.sub, nombre: t.nombre });

async function obraDe(pedida: string | null): Promise<string> {
  const obra = await obraActual(pedida ?? undefined);
  if (!obra) throw new ErrorRegistro("No hay una construcción para el agente.");
  return obra.id;
}

/** Las tres lanzan ErrorRegistro si no se puede. Quien llama ya revisó la sesión y el rol. */
export async function cambiarAutonomia(token: Token, obra: string | null, autonomia: Autonomia) {
  if (modoEjemplo()) return cambiarAutonomiaEjemplo(vistaEjemplo(), autonomia, quien(token));
  await enviarAutonomia(await sesion(), { obra_id: await obraDe(obra), autonomia });
}

export async function marcarAsistencia(token: Token, obra: string | null, trabajador_id: string, presente: boolean) {
  if (modoEjemplo()) {
    if (!marcarEjemplo(vistaEjemplo(), trabajador_id, presente, quien(token), fechaChile(new Date()))) throw new ErrorRegistro("Esa persona no está en esta obra.");
    return;
  }
  await enviarAsistencia(await sesion(), { obra_id: await obraDe(obra), trabajador_id, presente });
}

export async function decidirEncargo(token: Token, id: string, entrada: EntradaEncargo) {
  if (!modoEjemplo()) return void (await enviarEncargo(await sesion(), id, entrada));
  const ahora = fechaChile(new Date());
  const r = decidirEjemplo(vistaEjemplo(), id, entrada, quien(token), ahora);
  if (!r) throw new ErrorRegistro("Ese encargo cambió mientras lo veías. Recarga.");
  const memoria = memoriaEjemplo();
  const h = memoria.hallazgos.get(r.hallazgo_id);
  if (!h || !r.accion) return;
  try {
    const decision = { accion: r.accion };
    guardarDecision(memoria, h, aplicarDecision(h, decision, { quien: quien(token), ahora, cuadrillas: ejemplos.cuadrillas }), decision, token, ahora);
  } catch {
    // Ya lo habían decidido en Aprobar: la bandeja manda.
  }
}
