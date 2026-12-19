/**
 * Modo de ejemplo: la obra ficticia, en memoria del servidor. La comparten Reportar, Aprobar, Plano y Registro,
 * para que un reporte recorra la app completa sin llaves ni internet. Se borra al reiniciar.
 * Sin dependencias de Next, para probarlo solo.
 */
import type { AccionRegistro, EntradaDecision, Hallazgo, Quien, Registro, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";

export interface MemoriaEjemplo {
  hallazgos: Map<string, Hallazgo>;
  /** Del más antiguo al más nuevo. */
  registro: Registro[];
  activo: boolean;
  /** Reportes recibidos: da el código (H-101, H-102…). */
  reportes: number;
}

export const crearMemoria = (): MemoriaEjemplo => ({
  hallazgos: new Map(ejemplos.hallazgos.map((h) => [h.id, h])),
  registro: [...ejemplos.registro],
  activo: true,
  reportes: 0,
});

/** En globalThis para que todas las rutas vean la misma, también tras la recarga en caliente de `next dev`. */
export const memoriaEjemplo = (): MemoriaEjemplo =>
  ((globalThis as { __memoriaEjemploModuar?: MemoriaEjemplo }).__memoriaEjemploModuar ??= crearMemoria());

const persona = (t: Token): Quien => ({ tipo: "persona", id: t.sub, nombre: t.nombre, rol: t.rol });

function anotar(
  m: MemoriaEjemplo,
  donde: Pick<Registro, "empresa_id" | "obra_id" | "hallazgo_id">,
  quien: Quien,
  accion: AccionRegistro,
  que: string,
  cuando: string,
  motivo?: string | null,
) {
  m.registro.push({ ...donde, id: `reg-ej-${m.registro.length + 1}`, quien, accion, que, cuando, por_que: motivo?.trim() || null });
}

const de = (h: Hallazgo) => ({ empresa_id: h.empresa_id, obra_id: h.obra_id, hallazgo_id: h.id });

export function guardarPropuesta(m: MemoriaEjemplo, h: Hallazgo) {
  m.hallazgos.set(h.id, h);
  anotar(m, de(h), { tipo: "agente" }, "proponer", `propuso ${h.codigo}`, h.creado_en);
}

const VERBO = { aprobar: "aprobó", cambiar: "cambió", rechazar: "rechazó", cerrar: "cerró" } as const;

/** Guarda el hallazgo ya decidido. Las frases son las mismas que escribe la base (db/migrations/0001). */
export function guardarDecision(m: MemoriaEjemplo, antes: Hallazgo, despues: Hallazgo, decision: EntradaDecision, token: Token, cuando: string) {
  const cambios = [
    antes.prioridad !== despues.prioridad && `de ${antes.prioridad} a ${despues.prioridad}`,
    decision.accion === "cambiar" && decision.asignacion && "la asignación",
  ].filter(Boolean);
  const que = [VERBO[decision.accion], despues.codigo, cambios.join(" y ")].filter(Boolean).join(" ");
  m.hallazgos.set(despues.id, despues);
  anotar(m, de(despues), persona(token), decision.accion, que, cuando, "motivo" in decision ? decision.motivo : null);
}

export function guardarPausa(m: MemoriaEjemplo, activo: boolean, token: Token, cuando: string, motivo?: string) {
  if (m.activo === activo) return;
  m.activo = activo;
  const donde = { empresa_id: token.empresa_id, obra_id: ejemplos.obra.id, hallazgo_id: null };
  anotar(m, donde, persona(token), activo ? "reanudar_agente" : "pausar_agente", activo ? "reanudó el agente" : "pausó el agente", cuando, motivo);
}
