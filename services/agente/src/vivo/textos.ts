import type { Prioridad } from "@trenoma/contracts";
import { conProteccion, PAUTAS } from "../soluciones.ts";
import type { TIPOS } from "../tipos.ts";
import type { EnFila } from "./fila.ts";

/** Lo que el agente escribe por WhatsApp. Son textos fijos: nada de lo que escribió otra persona sale por aquí sin decir de quién es. */

const PLAZO: Record<Prioridad, string> = { rojo: "🛑 Rojo · Hoy", amarillo: "⚠️ Amarillo · Esta semana", verde: "🟢 Verde · Leve" };
const OPCIONES = "Responde *1* Voy · *2* No puedo · *3* Listo (con foto)";

const conocido = (tipo: string): tipo is keyof typeof TIPOS => tipo in PAUTAS;
/** Lo primero para que nadie se accidente, según la pauta del tipo. */
export const proteccion = (tipo: string): string =>
  (conocido(tipo) && conProteccion(tipo, "rojo", "").agregado) || "Cerrar el paso y señalizar la zona";

const en = (lugar: string | null) => (lugar ? ` en ${lugar}` : "");
export const titulo = (e: Pick<EnFila, "codigo" | "tipo" | "lugar">) => `${e.codigo} · ${e.tipo}${en(e.lugar)}`;

const linea = (e: EnFila, i: number) =>
  `${i + 1}. ${e.tipo_encargo === "proteger" ? `${e.codigo} · Proteger: ${e.tipo.toLowerCase()}${en(e.lugar)}` : titulo(e)} (${e.prioridad})`;

/** Su lista, en orden. Con una sola tarea no hace falta. */
export function lista(fila: readonly EnFila[]): string {
  return fila.length > 1 ? `Tu orden queda así:\n${fila.map(linea).join("\n")}` : "";
}

const juntar = (...partes: (string | false | undefined)[]) => partes.filter(Boolean).join("\n\n");

/** Le pide el primero de su fila. `solucion` es la que propuso el agente y aprobó la jefa, o la autonomía. */
export function pedir(nombre: string, fila: readonly EnFila[], solucion: string, interrumpe: EnFila | null): string {
  const e = fila[0]!;
  if (e.tipo_encargo === "proteger") {
    return juntar(
      `${nombre}, anda ahora a *${titulo(e)}*.\n${PLAZO[e.prioridad]}`,
      `Solo esto por ahora: ${proteccion(e.tipo)}. La reparación la está viendo la jefa de obra.`,
      interrumpe ? `Deja ${interrumpe.codigo} para después.` : undefined,
      "Responde *1* Voy · *2* No puedo · *3* Listo, quedó protegido",
    );
  }
  return juntar(
    `${nombre}, te toca *${titulo(e)}*.\n${PLAZO[e.prioridad]}`,
    solucion,
    interrumpe ? `Va primero porque es rojo. ${interrumpe.codigo} lo retomas después.` : undefined,
    lista(fila),
    OPCIONES,
  );
}

/** Le suma algo a la fila sin interrumpirlo. */
export function sumar(nombre: string, nuevos: readonly EnFila[], fila: readonly EnFila[]): string {
  const que = nuevos.map((e) => `*${titulo(e)}*`).join(" y ");
  return juntar(`${nombre}, te sumé ${que}. Sigue con ${fila[0]!.codigo}.`, lista(fila));
}

export const recordar = (nombre: string, e: Pick<EnFila, "codigo" | "tipo" | "lugar">) =>
  juntar(`${nombre}, ¿viste ${titulo(e)}? Si no puedes, dime y se lo paso a otra persona.`, OPCIONES);

/** Ya dijo que va y alguien pregunta por el trabajo. */
export const comoVas = (nombre: string, e: Pick<EnFila, "codigo" | "tipo" | "lugar">) =>
  juntar(`${nombre}, ¿cómo vas con ${titulo(e)}?`, "Si ya terminaste, responde *3* con una foto. Si no puedes seguir, responde *2*.");

/** A la jefa: el encargo no le llegó a la persona. */
export const noLeLlega = (nombre: string, e: Pick<EnFila, "codigo" | "tipo" | "lugar">) =>
  juntar(`No le pude escribir a *${nombre}* por *${titulo(e)}*.`, "Avísale en persona y anota en la app lo que responda. Si hay otra persona que lo pueda tomar, se lo paso y te aviso.");
export const yaNoVa = (nombre: string, e: Pick<EnFila, "codigo" | "tipo" | "lugar">) =>
  `*${titulo(e)}* ya no va con ${nombre}, porque no le llegan mis mensajes. Busco a otra persona. Si ya hablaste con ${nombre}, dile que no siga.`;

export const cancelado = (nombre: string, codigo: string) => `${nombre}, ${codigo} ya no va contigo. No sigas con ese.`;
export const cerrado = (nombre: string, codigo: string) => `${nombre}, la jefa de obra cerró ${codigo}. Gracias.`;
export const devuelto = (nombre: string, codigo: string, motivo: string) => `${nombre}, en ${codigo} todavía falta. La jefa de obra dice: "${motivo}"`;

export function pedirVisto(e: { codigo: string; tipo: string; lugar: string | null; prioridad: Prioridad }, trabajador: string, motivo: string, protege: boolean): string {
  return juntar(
    `*${titulo(e)}*\n${PLAZO[e.prioridad]}`,
    `Propongo a *${trabajador}*. ${motivo}`,
    protege && `Ya le pedí lo primero: ${proteccion(e.tipo).toLowerCase()}.`,
    `Responde *OK ${e.codigo}* para que parta, o *NO ${e.codigo}* para decidirlo tú en la app.`,
  );
}

export const pedirCierre = (e: { codigo: string; tipo: string; lugar: string | null }, trabajador: string, revision: string | null, conFoto: boolean) =>
  juntar(
    `${trabajador} dice que terminó *${titulo(e)}*.`,
    revision ? `En la foto: ${revision}` : conFoto ? "Mandó una foto: la ves en la app, en Reportar." : "No mandó foto.",
    `Responde *OK ${e.codigo}* para cerrarlo, o *NO ${e.codigo}* si todavía falta.`,
  );

export const sinNadie = (e: { codigo: string; tipo: string; lugar: string | null }) =>
  `*${titulo(e)}* es rojo y no encontré a nadie que lo pueda tomar. Asígnalo tú en la app, en Aprobar.`;

export const AYUDA = "Te escribo los trabajos por aquí. Puedes responder:\n*llegué* / *me voy*\n*1* Voy · *2* No puedo · *3* Listo (con foto)\n*lista* para ver lo que tienes.";
export const NADA = "No tienes nada pendiente. Te aviso cuando salga algo.";
export const EN_PAUSA = "El agente está en pausa en esta obra. Habla directo con la jefa de obra.";
