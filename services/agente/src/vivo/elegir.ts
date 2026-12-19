import type { Candidato, Especialidad, Prioridad } from "@trenoma/contracts";
import type { TIPOS } from "../tipos.ts";

/**
 * A quién se le encarga un trabajo. El código descarta y puntúa con datos de la obra; el modelo solo desempata
 * entre los mejores. Así cada decisión se puede explicar, y ninguna frase de terreno la cambia.
 */

/** De qué especialidad es cada tipo cuando el hallazgo no tiene partida ni cuadrilla propuesta. */
export const ESPECIALIDADES: Record<keyof typeof TIPOS, readonly Especialidad[]> = {
  "Falta baranda": ["seguridad", "obra_gruesa"],
  "Vano sin tapar": ["seguridad", "obra_gruesa"],
  "Andamio inseguro": ["seguridad", "obra_gruesa"],
  Grieta: ["obra_gruesa"],
  "Hormigón dañado": ["obra_gruesa"],
  Filtración: ["sanitaria"],
  "Cañería dañada": ["sanitaria"],
  "Tablero sin tapa": ["electrica"],
  "Cable expuesto": ["electrica"],
  "Enchufe mal instalado": ["electrica"],
  "Ventana sin sello": ["terminaciones"],
  "Mancha en muro": ["terminaciones"],
  "Terminación dañada": ["terminaciones"],
  "Ducto dañado": ["clima"],
  "Paso obstruido": ["obra_gruesa"],
  Otro: [],
};

export interface Persona {
  id: string;
  nombre: string;
  cuadrilla_id: string;
  especialidad: Especialidad;
  disponible: boolean;
  en_obra: boolean;
  con_celular: boolean;
  /** Si le llegó lo último que se le mandó (o escribió). null: no se sabe. */
  le_llega: boolean | null;
  documentos: number;
  /** Trabajos ya cerrados, por tipo. */
  cerrados: Record<string, number>;
  /** Encargos que tiene ahora. */
  carga: number;
  /** Está en algo rojo. */
  en_rojo: boolean;
  /** Piso de lo que está haciendo, o null. */
  nivel: number | null;
}

export interface Trabajo {
  tipo: string;
  prioridad: Prioridad;
  nivel: number | null;
  especialidades: readonly Especialidad[];
  /** Si la jefa ya eligió cuadrilla, solo su gente. */
  cuadrilla_id: string | null;
  /** A quién propuso el agente cuando llegó el reporte: solo desempata. */
  propuesto_id: string | null;
  /** Ya dijeron que no pueden, o no respondieron. */
  descartados: ReadonlySet<string>;
}

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Puntaje y razones de una persona. Cada razón sale de un dato, para poder mostrarla tal cual. */
export function puntuar(p: Persona, t: Trabajo): Candidato {
  const razones: string[] = [];
  let puntaje = 0;

  if (p.en_obra) {
    puntaje += 100;
    razones.push("está en la obra");
  } else {
    razones.push("no ha marcado llegada hoy");
  }

  const iguales = p.cerrados[t.tipo] ?? 0;
  const total = Object.values(p.cerrados).reduce((a, b) => a + b, 0);
  if (iguales > 0) {
    puntaje += Math.min(iguales, 4) * 10;
    razones.push(`cerró ${cuantos(iguales, "trabajo", "trabajos")} de ${t.tipo.toLowerCase()}`);
  } else if (total > 0) {
    razones.push(`cerró ${cuantos(total, "trabajo", "trabajos")} de otro tipo`);
  }
  puntaje += Math.min(total - iguales, 5) * 3;

  if (p.documentos > 0) {
    puntaje += 5;
    razones.push(`tiene ${cuantos(p.documentos, "documento cargado", "documentos cargados")}`);
  }

  puntaje -= p.carga * 8;
  if (p.en_rojo) {
    puntaje -= 20;
    razones.push("está en algo rojo");
  } else {
    razones.push(p.carga === 0 ? "no tiene nada pendiente" : `tiene ${cuantos(p.carga, "tarea", "tareas")} antes`);
  }

  if (p.nivel !== null && p.nivel === t.nivel) {
    puntaje += 10;
    razones.push("trabaja en el mismo piso");
  }
  if (!p.con_celular) {
    puntaje -= 15;
    razones.push("no tiene celular cargado");
  } else if (p.le_llega === false) {
    puntaje -= 30;
    razones.push("no le llegan los mensajes");
  }
  if (p.id === t.propuesto_id) puntaje += 3;

  return { trabajador: { id: p.id, nombre: p.nombre }, puntaje, en_obra: p.en_obra, elegido: false, razones };
}

/** Quienes pueden hacerlo, del mejor al peor. Estar en la obra pesa más que todo lo demás junto. */
export function candidatos(personas: readonly Persona[], t: Trabajo): Candidato[] {
  return personas
    .filter((p) => p.disponible && !t.descartados.has(p.id))
    .filter((p) => (t.cuadrilla_id !== null ? p.cuadrilla_id === t.cuadrilla_id : t.especialidades.includes(p.especialidad)))
    .map((p) => puntuar(p, t))
    .sort((a, b) => b.puntaje - a.puntaje || a.trabajador.nombre.localeCompare(b.trabajador.nombre, "es"));
}

/** Con esta ventaja no hay nada que desempatar. */
const VENTAJA_CLARA = 25;

/** Los que ve el modelo. Si uno gana por lejos, o el resto no está en la obra, va solo ese. */
export function finalistas(todos: readonly Candidato[]): Candidato[] {
  const [primero] = todos;
  if (!primero) return [];
  return todos.slice(0, 3).filter((c) => c.en_obra === primero.en_obra && primero.puntaje - c.puntaje < VENTAJA_CLARA);
}

/** "Está en la obra, cerró 2 trabajos de filtración y no tiene nada pendiente." */
export function enFrase(razones: readonly string[]): string {
  const junto = razones.length > 1 ? `${razones.slice(0, -1).join(", ")} y ${razones.at(-1)}` : (razones[0] ?? "es de la especialidad");
  return `${junto.charAt(0).toUpperCase()}${junto.slice(1)}.`;
}
