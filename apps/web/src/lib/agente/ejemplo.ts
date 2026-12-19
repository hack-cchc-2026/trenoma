import type { Autonomia, ClasePaso, Encargo, EntradaEncargo, Hallazgo, PersonaRef, VistaAgente } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { fechaChile } from "../chat/ejemplo.ts";

/**
 * Modo de ejemplo del panel del agente (Reportar): una mañana de obra ficticia, en memoria. Sin base ni WhatsApp, cada acción
 * mueve la historia lo justo para mostrar qué pasaría.
 */

/** Siempre "hoy": la mañana de ejemplo no envejece. */
const DIA = fechaChile(new Date()).slice(0, 10);
const A_LAS = (hora: string) => `${DIA}T${hora}:00-03:00`;
const hallazgo = (id: string): Hallazgo => ejemplos.hallazgos.find((h) => h.id === id)!;
const resumen = (h: Hallazgo): Encargo["hallazgo"] => ({
  id: h.id,
  codigo: h.codigo,
  tipo: h.tipo,
  prioridad: h.prioridad,
  lugar: h.zona?.nombre ?? null,
  vence_en: h.prioridad === "rojo" ? A_LAS("18:00") : fechaChile(new Date(Date.parse(A_LAS("18:00")) + 6 * 86_400_000)),
});
const persona = (id: string): PersonaRef => {
  const t = ejemplos.cuadrillas.flatMap((c) => c.trabajadores).find((x) => x.id === id)!;
  return { id: t.id, nombre: t.nombre };
};
const comun = { candidatos: [], respuesta: null, revision: null, con_foto: false, autonomo: false, orden: null } satisfies Partial<Encargo>;

const LLEGADAS: Record<string, string> = { "tra-reyes": "08:02", "tra-rojas": "08:05", "tra-vega": "08:11" };

export function crearVistaEjemplo(): VistaAgente {
  const [reyes, rojas] = [persona("tra-reyes"), persona("tra-rojas")];
  const deReyes = "Está en la obra, cerró 2 trabajos de otro tipo y no tiene nada pendiente.";
  return {
    activo: true,
    autonomia: "por_color",
    autonomia_por: { id: ejemplos.usuarios.jefa_obra.sub, nombre: ejemplos.usuarios.jefa_obra.nombre },
    personas: ejemplos.cuadrillas.flatMap((c) =>
      c.trabajadores.map((t) => ({
        trabajador: { id: t.id, nombre: t.nombre },
        cuadrilla: c.nombre,
        especialidad: c.especialidad,
        disponible: t.disponible,
        con_celular: t.id !== "tra-nunez",
        llego_en: LLEGADAS[t.id] ? A_LAS(LLEGADAS[t.id]!) : null,
      })),
    ),
    encargos: [
      {
        ...comun,
        id: "enc-1",
        hallazgo: resumen(hallazgo("hal-031")),
        trabajador: reyes,
        tipo: "reparar",
        estado: "por_aprobar",
        motivo: deReyes,
        candidatos: [{ trabajador: reyes, puntaje: 106, en_obra: true, elegido: true, razones: ["está en la obra", "cerró 2 trabajos de otro tipo", "no tiene nada pendiente"] }],
        creado_en: A_LAS("09:43"),
      },
      { ...comun, id: "enc-2", hallazgo: resumen(hallazgo("hal-031")), trabajador: reyes, tipo: "proteger", estado: "aceptado", orden: 1, motivo: deReyes, creado_en: A_LAS("09:43") },
      {
        ...comun,
        id: "enc-3",
        hallazgo: resumen(hallazgo("hal-029")),
        trabajador: rojas,
        tipo: "reparar",
        estado: "terminado",
        motivo: "Lo aprobó la jefa de obra.",
        respuesta: "1",
        revision: "Parece resuelto. Se ve la unión de PVC nueva y el muro seco",
        creado_en: A_LAS("08:30"),
      },
    ],
    pasos: [
      paso("9", "termino", "H-029", "M. Rojas terminó H-029", null, "10:20"),
      paso("8", "aviso", "H-032", "No encontró a quién encargarle H-032", "Nadie disponible de esa especialidad, o ya dijeron que no pueden.", "10:06"),
      paso("7", "respuesta", "H-031", "J. Reyes va con H-031", null, "09:45"),
      paso("6", "encargo", "H-031", "Le pidió a J. Reyes proteger la zona de H-031", null, "09:43"),
      paso("5", "pidio_ok", "H-031", "Propone a J. Reyes para H-031 y espera a la jefa de obra", deReyes, "09:43"),
      paso("4", "encargo", "H-029", "Le encargó H-029 a M. Rojas", null, "08:30"),
      paso("3", "llegada", null, "L. Vega llegó a la obra", null, "08:11"),
      paso("2", "llegada", null, "M. Rojas llegó a la obra", null, "08:05"),
      paso("1", "llegada", null, "J. Reyes llegó a la obra", null, "08:02"),
    ],
    mensajes: [
      mensaje("6", rojas, "entra", "📷 Foto · listo", "10:20"),
      mensaje("5", reyes, "entra", "voy", "09:45"),
      mensaje("4", reyes, "sale", "J. Reyes, anda ahora a *H-031 · Falta baranda en losa en P-201 Pasillo*.\n🛑 Rojo · Hoy\n\nSolo esto por ahora: Cerrar el paso y señalizar el borde. La reparación la está viendo la jefa de obra.", "09:43"),
      mensaje("3", rojas, "entra", "1", "08:31"),
      mensaje("2", rojas, "sale", "M. Rojas, te toca *H-029 · Filtración en shaft*.\n⚠️ Amarillo · Esta semana", "08:30"),
      mensaje("1", rojas, "entra", "llegué", "08:05"),
    ],
  };
}

function paso(id: string, clase: ClasePaso, codigo: string | null, que: string, por_que: string | null, hora: string): VistaAgente["pasos"][number] {
  return { id: `paso-${id}`, clase, codigo, que, por_que, cuando: A_LAS(hora) };
}
function mensaje(id: string, con: PersonaRef, direccion: "sale" | "entra", texto: string, hora: string): VistaAgente["mensajes"][number] {
  return { id: `men-${id}`, con, direccion, texto, estado: "enviado", cuando: A_LAS(hora) };
}

/** En globalThis, igual que la memoria de hallazgos: todas las rutas ven la misma. */
export const vistaEjemplo = (): VistaAgente => ((globalThis as { __agenteEjemploModuar?: VistaAgente }).__agenteEjemploModuar ??= crearVistaEjemplo());

const anotar = (v: VistaAgente, clase: ClasePaso, codigo: string | null, que: string, por_que: string | null, cuando: string) =>
  void v.pasos.unshift({ id: `paso-ej-${v.pasos.length + 1}`, clase, codigo, que, por_que, cuando });

export function cambiarAutonomiaEjemplo(v: VistaAgente, autonomia: Autonomia, quien: PersonaRef) {
  v.autonomia = autonomia;
  v.autonomia_por = quien;
}

export function marcarEjemplo(v: VistaAgente, trabajador_id: string, presente: boolean, quien: PersonaRef, ahora: string): boolean {
  const p = v.personas.find((x) => x.trabajador.id === trabajador_id);
  if (!p) return false;
  p.llego_en = presente ? ahora : null;
  anotar(v, presente ? "llegada" : "salida", null, `${p.trabajador.nombre} ${presente ? "llegó a" : "se fue de"} la obra`, `Lo marcó ${quien.nombre}.`, ahora);
  return true;
}

/** La jefa decidió en Aprobar o en el plano: los encargos se ponen al día, como hace el agente en el servicio. */
export function sincronizarEjemplo(v: VistaAgente, h: Hallazgo) {
  if (h.estado === "cerrado") v.encargos = v.encargos.filter((e) => e.hallazgo.id !== h.id);
  for (const e of v.encargos) {
    if (e.hallazgo.id !== h.id || e.estado !== "por_aprobar" || h.estado === "propuesto") continue;
    const leToca = h.estado !== "rechazado" && h.asignacion?.trabajador?.id === e.trabajador.id;
    e.estado = leToca ? "enviado" : "cancelado";
  }
}

/** Devuelve qué decisión tomar sobre el hallazgo, o null si no cambia. undefined: ese encargo ya no está en ese estado. */
export function decidirEjemplo(v: VistaAgente, id: string, entrada: EntradaEncargo, quien: PersonaRef, ahora: string): { hallazgo_id: string; accion: "aprobar" | "cerrar" | null } | undefined {
  const e = v.encargos.find((x) => x.id === id);
  if (!e) return undefined;
  const { codigo, id: hallazgo_id } = e.hallazgo;
  const { nombre } = e.trabajador;
  const enCurso = ["en_fila", "enviado", "aceptado"].includes(e.estado);
  switch (entrada.accion) {
    case "aprobar":
      if (e.estado !== "por_aprobar") return undefined;
      e.estado = "enviado";
      // Después de lo que esa persona ya tiene: primero se protege la zona, después se repara.
      e.orden = 1 + Math.max(0, ...v.encargos.filter((x) => x.trabajador.id === e.trabajador.id).map((x) => x.orden ?? 0));
      anotar(v, "encargo", codigo, `Le encargó ${codigo} a ${nombre}`, null, ahora);
      return { hallazgo_id, accion: "aprobar" };
    case "deshacer":
      if (e.estado !== "por_aprobar" && !enCurso) return undefined;
      e.estado = "cancelado";
      e.orden = null;
      return { hallazgo_id, accion: null };
    case "cerrar":
      if (e.estado !== "terminado") return undefined;
      v.encargos = v.encargos.filter((x) => x !== e);
      return { hallazgo_id, accion: "cerrar" };
    case "devolver":
      if (e.estado !== "terminado") return undefined;
      Object.assign(e, { estado: "enviado", orden: 1, revision: null });
      anotar(v, "respuesta", codigo, `La jefa de obra devolvió ${codigo} a ${nombre}`, entrada.motivo, ahora);
      return { hallazgo_id, accion: null };
    case "responder": {
      if (!enCurso) return undefined;
      const [estado, clase, que] = (
        {
          acepta: ["aceptado", "respuesta", `${nombre} va con ${codigo}`],
          no_puede: ["no_puede", "reasigno", `${nombre} no puede con ${codigo}: busca a otra persona`],
          termino: ["terminado", "termino", `${nombre} terminó ${codigo}`],
        } as const
      )[entrada.respuesta];
      e.estado = estado;
      if (estado !== "aceptado") e.orden = null;
      anotar(v, clase, codigo, que, `Lo registró ${quien.nombre}.`, ahora);
      return { hallazgo_id, accion: null };
    }
  }
}
