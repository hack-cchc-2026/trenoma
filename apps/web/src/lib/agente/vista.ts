import type { Encargo, MensajeAgente, PasoAgente, PersonaEnObra, PersonaRef, VistaAgente } from "@trenoma/contracts";

/** Cómo se arma el panel del agente (Reportar) a partir de lo que responde el servicio. Sin red ni React, para probarlo solo. */

const ACTIVOS: ReadonlySet<Encargo["estado"]> = new Set(["en_fila", "enviado", "aceptado"]);

export interface Pendientes {
  /** El agente eligió a alguien y falta el visto bueno. */
  aprobar: Encargo[];
  /** La persona dice que terminó. */
  cerrar: Encargo[];
  /** No se le pudo escribir: hay que avisarle en persona. */
  avisar: Encargo[];
  /** El agente no encontró a nadie. */
  sinNadie: PasoAgente[];
}

/** Lo que no avanza sin una persona de la obra, lo más urgente primero (viene ordenado por prioridad). */
export function pendientesDe({ encargos, mensajes, personas, pasos }: VistaAgente): Pendientes {
  const sinCelular = new Set(personas.filter((p) => !p.con_celular).map((p) => p.trabajador.id));
  const ultimoEnviado = new Map<string, MensajeAgente["estado"]>();
  // Vienen del más nuevo al más antiguo.
  for (const m of mensajes) if (m.direccion === "sale" && !ultimoEnviado.has(m.con.id)) ultimoEnviado.set(m.con.id, m.estado);
  const noLlega = (id: string) => sinCelular.has(id) || ["sin_whatsapp", "fallido"].includes(ultimoEnviado.get(id) ?? "");

  const conEncargo = new Set(encargos.filter((e) => ACTIVOS.has(e.estado) || e.estado === "por_aprobar" || e.estado === "terminado").map((e) => e.hallazgo.codigo));
  const vistos = new Set<string>();
  const sinNadie = pasos.filter((p) => {
    if (!p.codigo || vistos.has(p.codigo)) return false;
    vistos.add(p.codigo);
    return p.clase === "aviso" && !conEncargo.has(p.codigo);
  });
  return {
    aprobar: encargos.filter((e) => e.estado === "por_aprobar"),
    cerrar: encargos.filter((e) => e.estado === "terminado" && e.tipo === "reparar"),
    avisar: encargos.filter((e) => e.estado === "enviado" && noLlega(e.trabajador.id)),
    sinNadie,
  };
}

export const totalPendientes = (p: Pendientes): number => p.aprobar.length + p.cerrar.length + p.avisar.length + p.sinNadie.length;

export interface FilaDePersona extends PersonaEnObra {
  fila: Encargo[];
}

/** Primero quienes están en la obra o tienen trabajo; el resto va aparte. */
export function personasConFila({ personas, encargos }: VistaAgente): { activas: FilaDePersona[]; ausentes: FilaDePersona[] } {
  const todas = personas.map((p) => ({
    ...p,
    fila: encargos.filter((e) => e.trabajador.id === p.trabajador.id && ACTIVOS.has(e.estado)).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99)),
  }));
  const activa = (p: FilaDePersona) => p.llego_en !== null || p.fila.length > 0;
  return {
    activas: todas.filter(activa).sort((a, b) => Number(b.fila.length > 0) - Number(a.fila.length > 0)),
    ausentes: todas.filter((p) => !activa(p)),
  };
}

/** Una conversación por persona, la más reciente primero, con sus mensajes en orden. */
export function conversaciones(mensajes: readonly MensajeAgente[]): { con: PersonaRef; mensajes: MensajeAgente[] }[] {
  const grupos = new Map<string, { con: PersonaRef; mensajes: MensajeAgente[] }>();
  for (const m of mensajes) {
    const g = grupos.get(m.con.id) ?? { con: m.con, mensajes: [] };
    g.mensajes.unshift(m);
    grupos.set(m.con.id, g);
  }
  return [...grupos.values()];
}
