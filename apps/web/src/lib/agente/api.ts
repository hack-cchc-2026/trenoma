/** Panel del agente en Reportar, contra el servicio del agente (contratos `API.verVivo`, `cambiarAutonomia`, `marcarAsistencia` y `decidirEncargo`). */
import { API, Listo, VistaAgente, type EntradaAsistencia, type EntradaAutonomia, type EntradaEncargo } from "@trenoma/contracts";
import { llamar, type Mensajes } from "../registro/api.ts";

interface Sesion {
  /** JWT del login. La empresa y el rol salen de ahí. */
  token: string;
  base: string;
}

const MENSAJES: Mensajes = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  sin_permiso: "Tu rol no puede hacer eso. Pídeselo a la jefa de obra.",
};
const SIN_RED = "No se pudo traer lo que hace el agente. Revisa la señal y vuelve a intentar.";
export const SIN_CONFIRMAR = "No se sabe si el cambio quedó guardado. Revisa la señal y recarga antes de repetirlo.";

export const pedirVivo = (s: Sesion, obra_id: string): Promise<VistaAgente> =>
  llamar(`${API.verVivo.ruta}?${new URLSearchParams({ obra_id })}`, s, VistaAgente, { method: API.verVivo.metodo }, SIN_RED, MENSAJES);

const enviar = (s: Sesion, metodo: string, ruta: string, cuerpo: unknown) => llamar(ruta, s, Listo, { method: metodo, body: JSON.stringify(cuerpo) }, SIN_CONFIRMAR, MENSAJES);

export const enviarAutonomia = (s: Sesion, e: EntradaAutonomia) => enviar(s, API.cambiarAutonomia.metodo, API.cambiarAutonomia.ruta, e);
export const enviarAsistencia = (s: Sesion, e: EntradaAsistencia) => enviar(s, API.marcarAsistencia.metodo, API.marcarAsistencia.ruta, e);
export const enviarEncargo = (s: Sesion, id: string, e: EntradaEncargo) =>
  enviar(s, API.decidirEncargo.metodo, API.decidirEncargo.ruta.replace(":id", encodeURIComponent(id)), e);
