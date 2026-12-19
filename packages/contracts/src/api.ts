import { z } from "zod";
import { EntradaArchivos, ListaArchivos } from "./archivo.ts";
import { DestinoCapaCad, DibujoCad, EntradaPlanoDesdeCad, ResumenDibujoCad } from "./cad.ts";
import { Id, Prioridad, Rol } from "./comun.ts";
import { Credencial, CredencialActivada, CredencialNueva, EntradaActivar, EntradaCredencial, EntradaEscaneo, ResultadoEscaneo } from "./credencial.ts";
import { Documento } from "./documento.ts";
import { Hallazgo } from "./hallazgo.ts";
import { ConfigIA, EntradaConfigIA, PruebaIA } from "./ia.ts";
import { FilaRecinto } from "./obra.ts";
import { Plano } from "./plano.ts";
import { Registro } from "./registro.ts";
import { EntradaAsistencia, EntradaAutonomia, EntradaEncargo, EntradaRespuesta, Listo, RespuestaAgente, VistaAgente } from "./vivo.ts";
import { EntradaWhatsApp, EstadoWhatsApp, VinculoWhatsApp } from "./whatsapp.ts";

// Las entradas son estrictas: un campo de más, como empresa_id, se rechaza.
// La única excepción es el chat, donde el AI SDK agrega campos propios y zod descarta lo que sobra.

const Motivo = z.string().trim().min(1);

/**
 * `messages` son los UIMessage del AI SDK; el servicio los valida con el SDK.
 * `mapa`: quien habla tiene el plano a la vista y puede marcar el recinto (la web sí, WhatsApp no).
 */
export const EntradaChat = z.object({ obra_id: Id, messages: z.array(z.unknown()).min(1), mapa: z.boolean().optional() });
export type EntradaChat = z.infer<typeof EntradaChat>;

/**
 * Recinto que la persona marcó en el plano. Va en `metadata.zona` de su mensaje.
 * `recinto_id` es el del plano, que puede no ser el de la base: el agente lo busca por `codigo`.
 */
export const ZonaMarcada = z.object({
  recinto_id: Id,
  codigo: z.string().trim().min(1).max(60).regex(/^[^\r\n]+$/),
  nombre: z.string().trim().min(1).max(120),
  nivel: z.int(),
});
export type ZonaMarcada = z.infer<typeof ZonaMarcada>;

export const FotoSubida = z.object({ foto_id: Id, foto_url: z.string().min(1) });
export type FotoSubida = z.infer<typeof FotoSubida>;

/** Reporte de terreno: el agente lo convierte en un hallazgo propuesto. */
export const EntradaProponer = z
  .strictObject({ obra_id: Id, texto: z.string().trim(), foto_id: Id.nullable() })
  .refine((r) => r.texto !== "" || r.foto_id !== null, "Falta una foto o una frase");
export type EntradaProponer = z.infer<typeof EntradaProponer>;

/**
 * Decisión de la jefa de obra.
 * - aprobar: acepta la propuesta tal cual. Si no trae asignacion_propuesta, hay que usar cambiar.
 * - cambiar: aprueba con otra prioridad, otra asignación o ambas.
 */
export const EntradaDecision = z.discriminatedUnion("accion", [
  z.strictObject({ accion: z.literal("aprobar") }),
  z
    .strictObject({
      accion: z.literal("cambiar"),
      prioridad: Prioridad.optional(),
      asignacion: z.strictObject({ cuadrilla_id: Id, trabajador_id: Id.nullable() }).optional(),
      motivo: Motivo,
    })
    .refine((d) => d.prioridad !== undefined || d.asignacion !== undefined, "Cambia la prioridad o la asignación"),
  z.strictObject({ accion: z.literal("rechazar"), motivo: Motivo }),
  z.strictObject({ accion: z.literal("cerrar") }),
]);
export type EntradaDecision = z.infer<typeof EntradaDecision>;

export const EstadoAgente = z.object({ activo: z.boolean() });
export type EstadoAgente = z.infer<typeof EstadoAgente>;

export const EntradaAgente = z.strictObject({ obra_id: Id, activo: z.boolean(), motivo: Motivo.optional() });
export type EntradaAgente = z.infer<typeof EntradaAgente>;

/** Lo que responde `planoDesdeCad`: el plano guardado y qué pasó con cada capa del dibujo. */
export const ResultadoPlanoCad = z.object({
  plano: Plano,
  capas: z.array(z.object({ nombre: z.string(), destino: DestinoCapaCad, elementos: z.int().min(0) })),
  avisos: z.array(z.string()),
  /** Pisos que dejó este CAD (más de uno si traía plantas lado a lado). */
  pisos: z.array(z.int()).default([]),
});
export type ResultadoPlanoCad = z.infer<typeof ResultadoPlanoCad>;

export const EntradaGenerarPlano = z.strictObject({ obra_id: Id, recintos: z.array(FilaRecinto).min(1) });
export type EntradaGenerarPlano = z.infer<typeof EntradaGenerarPlano>;

export const ErrorApi = z.object({
  error: z.object({
    codigo: z.enum([
      "entrada_invalida", // 400
      "sin_sesion", // 401
      "sin_permiso", // 403
      "no_existe", // 404: también si es de otra empresa
      "estado_invalido", // 409: por ejemplo, aprobar algo ya rechazado
      "agente_en_pausa", // 409
      "interno", // 500
    ]),
    mensaje: z.string().min(1),
  }),
});
export type ErrorApi = z.infer<typeof ErrorApi>;

const PorObra = z.strictObject({ obra_id: Id });
const todos = Rol.options;
const reportan: Rol[] = ["capataz", "prevencionista", "jefa_obra"];
const jefa: Rol[] = ["jefa_obra"];
/** Quiénes marcan llegadas y salidas. */
const marcan: Rol[] = ["jefa_obra", "capataz", "prevencionista", "oficina_tecnica"];
const plantilla: Rol[] = ["jefa_obra", "oficina_tecnica"];
const siguen: Rol[] = todos.filter((r) => r !== "bodeguero");

/**
 * Rutas de la API. En GET, `entrada` va en la query; en el resto, en el cuerpo JSON.
 * Todas piden `Authorization: Bearer <token>` y responden `ErrorApi` si fallan.
 */
export const API = {
  /** Responde el stream de mensajes del AI SDK, no JSON. */
  chat: { metodo: "POST", ruta: "/api/chat", roles: reportan, entrada: EntradaChat, salida: null },
  /** multipart/form-data con el campo `foto`. */
  subirFoto: { metodo: "POST", ruta: "/api/fotos", roles: reportan, entrada: null, salida: FotoSubida },
  proponer: { metodo: "POST", ruta: "/api/hallazgos", roles: reportan, entrada: EntradaProponer, salida: Hallazgo },
  listarHallazgos: { metodo: "GET", ruta: "/api/hallazgos", roles: todos, entrada: PorObra, salida: z.array(Hallazgo) },
  decidir: { metodo: "POST", ruta: "/api/hallazgos/:id/decision", roles: jefa, entrada: EntradaDecision, salida: Hallazgo },
  listarRegistro: { metodo: "GET", ruta: "/api/registro", roles: todos, entrada: PorObra, salida: z.array(Registro) },
  /**
   * 3.30 · Archivos de la obra y de toda la empresa, en carpetas y con buscador. Solo vienen los que la persona
   * puede abrir.
   */
  listarArchivos: { metodo: "GET", ruta: "/api/archivos", roles: todos, entrada: EntradaArchivos, salida: ListaArchivos },
  /** 3.30 · Un documento del agente: "hallazgo-<id>" o "dia-2026-12-19". */
  verDocumento: { metodo: "GET", ruta: "/api/documentos/:id", roles: todos, entrada: PorObra, salida: Documento },
  verAgente: { metodo: "GET", ruta: "/api/agente", roles: todos, entrada: PorObra, salida: EstadoAgente },
  pausarAgente: { metodo: "PUT", ruta: "/api/agente", roles: jefa, entrada: EntradaAgente, salida: EstadoAgente },
  /** 3.28 · Qué está haciendo el agente, quién está en la obra y los encargos. Bodega no lo ve. */
  verVivo: { metodo: "GET", ruta: "/api/agente/vivo", roles: siguen, entrada: PorObra, salida: VistaAgente },
  cambiarAutonomia: { metodo: "PUT", ruta: "/api/agente/autonomia", roles: jefa, entrada: EntradaAutonomia, salida: Listo },
  marcarAsistencia: {
    metodo: "POST",
    ruta: "/api/agente/asistencia",
    roles: marcan,
    entrada: EntradaAsistencia,
    salida: Listo,
  },
  /** 3.29 · Credencial del trabajador en la app de teléfono. Crear otra deja sin efecto la anterior. */
  crearCredencial: { metodo: "POST", ruta: "/api/credencial", roles: plantilla, entrada: EntradaCredencial, salida: CredencialNueva },
  anularCredencial: { metodo: "DELETE", ruta: "/api/credencial/:trabajador_id", roles: plantilla, entrada: null, salida: Listo },
  /** Sin sesión: la pide el celular del trabajador, que no tiene cuenta, con su código de un solo uso. */
  activarCredencial: { metodo: "POST", ruta: "/api/credencial/activar", roles: [] as Rol[], entrada: EntradaActivar, salida: CredencialActivada },
  /** Con la llave del celular en `Authorization`, no con una sesión. */
  verCredencial: { metodo: "GET", ruta: "/api/credencial", roles: [] as Rol[], entrada: null, salida: Credencial },
  /** Llegada o salida con el QR de la credencial. */
  escanearCredencial: { metodo: "POST", ruta: "/api/credencial/escanear", roles: marcan, entrada: EntradaEscaneo, salida: ResultadoEscaneo },
  decidirEncargo: { metodo: "POST", ruta: "/api/agente/encargos/:id", roles: jefa, entrada: EntradaEncargo, salida: Listo },
  /** Foto final de un encargo. Responde la imagen, no JSON. */
  fotoEncargo: { metodo: "GET", ruta: "/api/agente/encargos/:id/foto", roles: siguen, entrada: null, salida: null },
  /** El visto bueno de la jefa por WhatsApp, con su sesión. */
  responderAgente: { metodo: "POST", ruta: "/api/agente/respuesta", roles: jefa, entrada: EntradaRespuesta, salida: RespuestaAgente },
  /** Modelo de IA de la empresa del token. La llave nunca vuelve: solo `tiene_llave`. */
  verConfigIA: { metodo: "GET", ruta: "/api/agente/modelo", roles: jefa, entrada: null, salida: ConfigIA },
  guardarConfigIA: { metodo: "PUT", ruta: "/api/agente/modelo", roles: jefa, entrada: EntradaConfigIA, salida: ConfigIA },
  /** Vuelve a lo que dice el .env del servidor. */
  restaurarConfigIA: { metodo: "DELETE", ruta: "/api/agente/modelo", roles: jefa, entrada: null, salida: ConfigIA },
  /** Prueba una configuración sin guardarla. */
  probarConfigIA: { metodo: "POST", ruta: "/api/agente/modelo/prueba", roles: jefa, entrada: EntradaConfigIA, salida: PruebaIA },
  /**
   * WhatsApp de cada persona para reportar por el puente (services/whatsapp). Cada uno cambia el suyo;
   * la jefa de obra ve y corrige los de su empresa.
   */
  verWhatsApp: { metodo: "GET", ruta: "/api/whatsapp", roles: todos, entrada: null, salida: EstadoWhatsApp },
  guardarWhatsApp: { metodo: "PUT", ruta: "/api/whatsapp", roles: todos, entrada: EntradaWhatsApp, salida: EstadoWhatsApp },
  /** Número de WhatsApp de la empresa: ver el QR, vincularlo y desvincularlo. La empresa sale del token. */
  verVinculoWhatsApp: { metodo: "GET", ruta: "/api/whatsapp/vinculo", roles: ["jefa_obra"] as Rol[], entrada: null, salida: VinculoWhatsApp },
  vincularWhatsApp: { metodo: "POST", ruta: "/api/whatsapp/vinculo", roles: ["jefa_obra"] as Rol[], entrada: null, salida: VinculoWhatsApp },
  desvincularWhatsApp: { metodo: "DELETE", ruta: "/api/whatsapp/vinculo", roles: ["jefa_obra"] as Rol[], entrada: null, salida: VinculoWhatsApp },
  verPlano: { metodo: "GET", ruta: "/api/plano", roles: todos, entrada: PorObra, salida: Plano },
  generarPlano: {
    metodo: "POST",
    ruta: "/api/plano",
    roles: ["jefa_obra", "oficina_tecnica"] as Rol[],
    entrada: EntradaGenerarPlano,
    salida: Plano,
  },
  /**
   * 3.23 · Guarda el plano editado a mano en la app (recintos, muros, instalaciones). `empresa_id` sale del token;
   * `id` y `creado_en` los pone el servicio. El plano queda como no validado.
   */
  guardarPlano: { metodo: "PUT", ruta: "/api/plano", roles: ["jefa_obra", "oficina_tecnica"] as Rol[], entrada: Plano, salida: Plano },
  /** 3.23 · Convierte un plano CAD ya subido en el plano de la obra (o en uno de sus pisos). */
  planoDesdeCad: {
    metodo: "POST",
    ruta: "/api/plano/cad/:id/plano",
    roles: ["jefa_obra", "oficina_tecnica"] as Rol[],
    entrada: EntradaPlanoDesdeCad,
    salida: ResultadoPlanoCad,
  },
  /** Planos CAD de la obra (.dwg o .dxf), de la empresa del token. */
  listarDibujosCad: { metodo: "GET", ruta: "/api/plano/cad", roles: todos, entrada: PorObra, salida: z.array(ResumenDibujoCad) },
  verDibujoCad: { metodo: "GET", ruta: "/api/plano/cad/:id", roles: todos, entrada: PorObra, salida: DibujoCad },
  /** multipart/form-data con `archivo` (.dwg o .dxf, hasta `LIMITE_CAD_BYTES`) y `obra_id`. */
  subirDibujoCad: { metodo: "POST", ruta: "/api/plano/cad", roles: ["jefa_obra", "oficina_tecnica"] as Rol[], entrada: null, salida: ResumenDibujoCad },
  borrarDibujoCad: { metodo: "DELETE", ruta: "/api/plano/cad/:id", roles: ["jefa_obra", "oficina_tecnica"] as Rol[], entrada: PorObra, salida: ResumenDibujoCad },
} as const;
