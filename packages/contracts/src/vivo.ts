import { z } from "zod";
import { Especialidad, FechaHora, Id, PersonaRef, Prioridad } from "./comun.ts";

/**
 * Agente vivo (3.28): además de proponer, sigue cada hallazgo hasta que se cierra. Sabe quién está en la obra,
 * elige a la persona, le encarga el trabajo por WhatsApp, ordena su fila, insiste y reasigna.
 */

/**
 * Cuánto hace solo. La decide la jefa de obra, por obra.
 * - apagado: solo propone cuando le escriben.
 * - aprobacion: elige a quién y prepara todo, pero nada parte sin la jefa.
 * - por_color: amarillo y verde los asigna y avisa solo. En rojo avisa para proteger, y la reparación espera a la jefa.
 */
export const Autonomia = z.enum(["apagado", "aprobacion", "por_color"]);
export type Autonomia = z.infer<typeof Autonomia>;

export const EstadoEncargo = z.enum([
  "por_aprobar", // espera a la jefa de obra
  "en_fila", // es suyo, pero tiene algo antes o no ha llegado
  "enviado", // se le pidió y falta que responda
  "aceptado", // lo está haciendo
  "terminado", // dice que terminó; falta que la jefa cierre
  "no_puede",
  "sin_respuesta",
  "cancelado",
]);
export type EstadoEncargo = z.infer<typeof EstadoEncargo>;

/** Alguien que el agente consideró, con el puntaje que le dio el código y por qué. */
export const Candidato = z.object({
  trabajador: PersonaRef,
  puntaje: z.number(),
  en_obra: z.boolean(),
  elegido: z.boolean(),
  /** "cerró 2 filtraciones", "tiene 1 tarea antes" */
  razones: z.array(z.string().min(1)),
});
export type Candidato = z.infer<typeof Candidato>;

export const Encargo = z.object({
  id: Id,
  hallazgo: z.object({
    id: Id,
    codigo: z.string().min(1),
    tipo: z.string().min(1),
    prioridad: Prioridad,
    /** "D-204 · Baño", o null si no está ubicado. */
    lugar: z.string().nullable(),
    vence_en: FechaHora,
  }),
  trabajador: PersonaRef,
  /** proteger: cerrar el paso o cortar la energía mientras la jefa decide. reparar: el trabajo. */
  tipo: z.enum(["proteger", "reparar"]),
  estado: EstadoEncargo,
  /** Lugar en la fila de esa persona, desde 1. null si no está en la fila. */
  orden: z.int().nullable(),
  motivo: z.string().min(1),
  candidatos: z.array(Candidato),
  respuesta: z.string().nullable(),
  /** Qué se ve en la foto final, según el modelo. */
  revision: z.string().nullable(),
  con_foto: z.boolean(),
  /** Lo asignó el agente solo: la jefa lo puede deshacer. */
  autonomo: z.boolean(),
  creado_en: FechaHora,
});
export type Encargo = z.infer<typeof Encargo>;

export const PersonaEnObra = z.object({
  trabajador: PersonaRef,
  cuadrilla: z.string().min(1),
  especialidad: Especialidad,
  disponible: z.boolean(),
  con_celular: z.boolean(),
  /** A qué hora llegó hoy, o null si no está. */
  llego_en: FechaHora.nullable(),
});
export type PersonaEnObra = z.infer<typeof PersonaEnObra>;

export const ClasePaso = z.enum([
  "llegada", "salida", "ubico", "eligio", "pidio_ok", "encargo", "orden", "recordo", "respuesta", "reasigno", "termino", "aviso",
]);
export type ClasePaso = z.infer<typeof ClasePaso>;

/** Algo que hizo o supo el agente. */
export const PasoAgente = z.object({
  id: Id,
  clase: ClasePaso,
  codigo: z.string().nullable(),
  que: z.string().min(1),
  por_que: z.string().nullable(),
  cuando: FechaHora,
});
export type PasoAgente = z.infer<typeof PasoAgente>;

export const MensajeAgente = z.object({
  id: Id,
  /** El trabajador o la persona de la oficina con quien habla. */
  con: PersonaRef,
  direccion: z.enum(["sale", "entra"]),
  texto: z.string().min(1),
  estado: z.enum(["pendiente", "enviado", "sin_whatsapp", "fallido"]),
  cuando: FechaHora,
});
export type MensajeAgente = z.infer<typeof MensajeAgente>;

/** Todo lo que muestra el panel del agente (Reportar). */
export const VistaAgente = z.object({
  activo: z.boolean(),
  autonomia: Autonomia,
  /** Quién dio la autonomía. */
  autonomia_por: PersonaRef.nullable(),
  personas: z.array(PersonaEnObra),
  /** Los vigentes, más los últimos que se cortaron. */
  encargos: z.array(Encargo),
  /** Del más nuevo al más antiguo. */
  pasos: z.array(PasoAgente),
  mensajes: z.array(MensajeAgente),
});
export type VistaAgente = z.infer<typeof VistaAgente>;

export const EntradaAutonomia = z.strictObject({ obra_id: Id, autonomia: Autonomia });
export type EntradaAutonomia = z.infer<typeof EntradaAutonomia>;

/** Marcar a mano que alguien llegó o se fue. */
export const EntradaAsistencia = z.strictObject({ obra_id: Id, trabajador_id: Id, presente: z.boolean() });
export type EntradaAsistencia = z.infer<typeof EntradaAsistencia>;

/** Lo que decide la jefa sobre un encargo. */
export const EntradaEncargo = z.discriminatedUnion("accion", [
  /** Acepta a la persona que eligió el agente. Aprueba el hallazgo si todavía era propuesta. */
  z.strictObject({ accion: z.literal("aprobar") }),
  /** Saca el trabajo a esa persona y lo devuelve a la bandeja Por aprobar. El agente no lo vuelve a asignar. */
  z.strictObject({ accion: z.literal("deshacer") }),
  /** Da por bueno el trabajo terminado y cierra el hallazgo. */
  z.strictObject({ accion: z.literal("cerrar") }),
  /** Todavía falta: vuelve a la fila de la misma persona. */
  z.strictObject({ accion: z.literal("devolver"), motivo: z.string().trim().min(1).max(300) }),
  /** Lo que dijo el trabajador en persona, si no usa WhatsApp. */
  z.strictObject({ accion: z.literal("responder"), respuesta: z.enum(["acepta", "no_puede", "termino"]), motivo: z.string().trim().max(300).optional() }),
]);
export type EntradaEncargo = z.infer<typeof EntradaEncargo>;

export const Listo = z.object({ ok: z.literal(true) });
export type Listo = z.infer<typeof Listo>;

/** Lo que contesta la jefa por WhatsApp: "OK H-014", "NO H-014". */
export const EntradaRespuesta = z.strictObject({
  texto: z.string().max(4000),
  /** Viene conversando con el agente: un "ok" sin código le contesta a eso y no aprueba nada. */
  en_conversacion: z.boolean(),
});
export type EntradaRespuesta = z.infer<typeof EntradaRespuesta>;
/** `respuesta` null: no era para el agente de fondo, y el puente sigue como siempre. */
export const RespuestaAgente = z.object({ respuesta: z.string().nullable() });
export type RespuestaAgente = z.infer<typeof RespuestaAgente>;

// ─── Entre servicios ─────────────────────────────────────────────────────────
// Rutas internas, fuera de /api: nginx no las publica. Piden `Authorization: Bearer <AGENTE_INTERNO_SECRETO>`.

/**
 * Una imagen que acompaña un envío, como el plano del piso con el recinto marcado. PNG o JPEG en base64, hasta
 * unos 3,5 MB (WhatsApp acepta 5 MB). El texto del envío va como pie de la imagen o, si es largo, justo antes.
 */
export const ImagenEnvio = z.strictObject({
  tipo: z.enum(["image/png", "image/jpeg"]),
  datos: z.string().min(1).max(5_000_000),
});
export type ImagenEnvio = z.infer<typeof ImagenEnvio>;

/** El agente le pide al puente que mande un WhatsApp. Con `imagen`, sale la imagen y el texto como su pie. */
export const EnvioInterno = z
  .strictObject({
    empresa_id: Id,
    texto: z.string().min(1).max(3500),
    telefono: z.string().regex(/^569\d{8}$/).optional(),
    usuario_id: Id.optional(),
    correo: z.string().optional(),
    imagen: ImagenEnvio.optional(),
  })
  .refine((e) => (e.telefono === undefined) !== (e.usuario_id === undefined), "Va telefono o usuario_id");
export type EnvioInterno = z.infer<typeof EnvioInterno>;
export const ResultadoEnvio = z.object({ estado: z.enum(["enviado", "sin_whatsapp", "fallido"]) });
export type ResultadoEnvio = z.infer<typeof ResultadoEnvio>;

/** El puente le pasa al agente lo que escribió un número sin cuenta, que puede ser de un trabajador. */
export const RecibidoInterno = z.strictObject({
  empresa_id: Id,
  telefono: z.string().regex(/^\d{8,15}$/),
  texto: z.string().max(4000),
  foto: z.object({ tipo: z.enum(["image/jpeg", "image/png", "image/webp"]), datos: z.string().max(7_500_000) }).nullable(),
});
export type RecibidoInterno = z.infer<typeof RecibidoInterno>;

/** `plano`: PLANO le entrega al agente el plano de una obra (`?empresa_id=&obra_id=`), para dibujarlo sin la sesión de nadie. */
export const INTERNO = { enviar: "/interno/enviar", recibir: "/interno/recibir", plano: "/interno/plano" } as const;
