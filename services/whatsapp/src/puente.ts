import { randomUUID } from "node:crypto";
import type { Hallazgo, Prioridad } from "@trenoma/contracts";
import { hablarConAgente, type MensajeChat, type Pedir, type RespuestaAgente } from "./agente.ts";
import type { Contacto } from "./contactos.ts";
import type { Interno } from "./interno.ts";
import { SinCuenta, type Foto, type Supabase } from "./supabase.ts";

/** Un mensaje que llegó por WhatsApp, ya sin nada propio de Baileys. */
export interface Entrante {
  /** Solo dígitos, con código de país: "56912345678". */
  telefono: string;
  texto: string;
  foto: Foto | null;
  /** Algo que el agente no entiende todavía (audio, video, documento, sticker…). */
  otro: string | null;
  /** Mandó una foto pero no se pudo bajar: se le pide de nuevo, sin perder la frase. */
  fotoFallida?: boolean;
}

export interface OpcionesPuente {
  /** Empresa dueña del número que recibe. Quien sea de otra no pasa al agente. */
  empresa_id: string;
  /** Quién es el dueño de ese teléfono: lo registrado en Ajustes o, de respaldo, el .env. */
  buscar: (telefono: string) => Contacto | undefined;
  supabase: Supabase;
  /** Origen del agente, por ejemplo "http://agente:4001". */
  agenteUrl: string;
  /** Manda un texto por WhatsApp a ese teléfono. */
  enviar: (telefono: string, texto: string) => Promise<void>;
  /** Muestra "escribiendo…" mientras piensa el agente. Opcional. */
  escribiendo?: (telefono: string, activo: boolean) => Promise<void>;
  /** El agente de fondo (3.28): trabajadores sin cuenta y el visto bueno de la jefa. Opcional. */
  interno?: Interno;
  /** Para pruebas: llama al agente sin red. */
  pedir?: Pedir;
  /** Espera para juntar la foto y la frase que llegan en mensajes separados. */
  esperaMs?: number;
  /** Cada cuánto se repite "escribiendo…" mientras piensa el agente (WhatsApp lo apaga solo a los ~25 s). */
  latidoMs?: number;
  /** Si el agente pasa de este rato, se avisa una vez que se está revisando. */
  avisoMs?: number;
  ahora?: () => number;
}

export const LIMITE_FOTO_BYTES = 5 * 1024 * 1024;
const MAX_MENSAJES = 12;
const CONVERSACION_VENCE_MS = 60 * 60 * 1000;
const AVISO_NO_REGISTRADO_MS = 24 * 60 * 60 * 1000;
const MAX_PENDIENTES = 8;
const MAX_RESPUESTA = 3500;
/** Tope de espera por una foto que se está bajando: si no llega, el turno parte igual. */
const ESPERA_FOTO_MS = 35_000;

export const TEXTOS = {
  noRegistrado: "Este número no está en MODUAR para esta empresa. Pídele a tu jefa de obra que agregue tu celular.",
  soloTextoYFotos:
    'Todavía no puedo escuchar audios ni abrir otros archivos. Escríbeme en una frase qué pasó y dónde, por ejemplo: "filtración en el baño del 204", y si puedes, manda una foto.',
  fotoNoLlego: "No me llegó bien la foto. Mándala de nuevo, por favor.",
  noAnotado: "No pude anotar tu mensaje ahora. Mándalo de nuevo en un rato.",
  fotoPesada: "La foto es muy pesada. Mándala de nuevo como foto normal, no como documento.",
  nuevo: "Listo, empezamos un reporte nuevo. Mándame una foto y cuéntame qué pasó y dónde.",
  ayuda:
    "Soy el agente de MODUAR. Mándame una foto del problema y una frase con qué pasó y dónde " +
    '(por ejemplo "filtración en el baño del 204"). Propongo solución, cuadrilla y prioridad, y la jefa de obra lo aprueba. ' +
    'Escribe "nuevo" para empezar otro reporte.',
  sinSesion: "No pude abrir tu sesión en MODUAR. Avísale a la jefa de obra para que revise tu cuenta.",
  sinObra: "No encontré una obra para tu usuario. Avísale a la jefa de obra.",
  sinRespuesta: "No alcancé a responderte. Escríbeme de nuevo y retomo lo que me contaste.",
  tiempo: "Me demoré más de la cuenta y no alcancé a responderte. Escríbeme de nuevo y retomo lo que me contaste.",
  pausa: "El agente está en pausa en esta obra. Avísale directo a la jefa de obra.",
  sinPermiso: "Tu usuario no puede reportar con el agente. Habla con la jefa de obra.",
  sesionVencida: "No pude validar tu sesión en MODUAR. Escríbeme de nuevo en un rato; si sigue pasando, avísale a la jefa de obra.",
  falla: "El agente no pudo responder ahora. Intenta de nuevo en un rato.",
  revisando: "Lo estoy revisando. Te respondo en un rato, no hace falta que lo mandes de nuevo.",
} as const;

// Como en la app: color, forma y palabra (octágono, triángulo, círculo).
const PRIORIDAD: Record<Prioridad, string> = {
  rojo: "🛑 Prioridad: Rojo · Hoy",
  amarillo: "⚠️ Prioridad: Amarillo · Esta semana",
  verde: "🟢 Prioridad: Verde · Leve",
};

/** Resumen corto del hallazgo para WhatsApp: código, lugar, prioridad y a quién se asignó. */
export function resumirHallazgo(h: Hallazgo, obra?: string | null): string {
  const asignacion = h.asignacion ?? h.asignacion_propuesta;
  const lineas = [
    `📋 *${h.codigo} · ${h.tipo}*`,
    // Por WhatsApp no se elige obra: queda dicho en cuál quedó, para buscarlo ahí en la app.
    ...(obra ? [`🏗️ Obra: ${obra}`] : []),
    `📍 ${h.zona ? `${h.zona.codigo} · ${h.zona.nombre} (piso ${h.zona.nivel})` : "Sin ubicar en el plano"}`,
    PRIORIDAD[h.prioridad],
    `👷 ${asignacion ? [asignacion.cuadrilla.nombre, asignacion.trabajador?.nombre].filter(Boolean).join(" · ") : "Sin cuadrilla asignada"}`,
  ];
  if (h.estado === "propuesto") lineas.push("Queda como propuesta hasta que la jefa de obra la apruebe.");
  return lineas.join("\n");
}

/** El agente escribe Markdown; WhatsApp usa *negrita* y _cursiva_. */
export function aWhatsApp(texto: string): string {
  return texto
    .replace(/^(\s*)[*-]\s+/gm, "$1• ")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/__(.+?)__/g, "_$1_")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1: $2")
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .trim();
}

/** Un visto bueno es corto ("OK H-014"). Lo más largo va directo al chat. */
const MAX_VISTO = 40;

/** Fallas de paso: lo que contó la persona no se pierde y se retoma en el turno siguiente. */
const PASAJERAS = new Set(["tiempo", "vacio", "sin_conexion", "interno"]);

function textoDeError(r: Extract<RespuestaAgente, { ok: false }>): string {
  switch (r.codigo) {
    case "tiempo":
      return TEXTOS.tiempo;
    case "vacio":
      return TEXTOS.sinRespuesta;
    case "agente_en_pausa":
      return TEXTOS.pausa;
    case "sin_sesion":
      return TEXTOS.sesionVencida;
    case "sin_permiso":
      return TEXTOS.sinPermiso;
    case "estado_invalido":
    case "entrada_invalida":
    case "no_existe":
      return r.mensaje;
    default:
      return TEXTOS.falla;
  }
}

/** Deja la foto solo en el último mensaje que trae una, para no mandar megas en cada turno. */
export function podar(mensajes: MensajeChat[]): MensajeChat[] {
  const recientes = mensajes.slice(-MAX_MENSAJES);
  let ultimaConFoto = -1;
  recientes.forEach((m, i) => {
    if (m.parts.some((p) => p.type === "file")) ultimaConFoto = i;
  });
  return recientes.map((m, i) =>
    i === ultimaConFoto || !m.parts.some((p) => p.type === "file")
      ? m
      : { ...m, parts: [{ type: "text" as const, text: "(foto enviada antes)" }, ...m.parts.filter((p) => p.type === "text")] },
  );
}

interface Estado {
  mensajes: MensajeChat[];
  ultima: number;
  pendientes: Entrante[];
  timer: NodeJS.Timeout | null;
  cola: Promise<void>;
  /** Lo que la persona mandó y el agente no alcanzó a responder: va junto con su próximo mensaje. */
  arrastre: MensajeChat | null;
  /** Fotos que se están bajando: el turno no parte hasta que lleguen, para ir junto con la frase. */
  bajando: number;
  /** Sube con cada "nuevo": un turno que empezó antes no vuelve a escribir la conversación vieja. */
  version: number;
  /** La obra a la que se cambió la jefa por WhatsApp. null: la del .env o la más antigua. Vive hasta que el puente reinicia. */
  obra: string | null;
}

/**
 * El puente: recibe mensajes de WhatsApp de personas registradas, los pasa al agente con la sesión
 * de cada una, y responde el texto del agente y el resumen de cada hallazgo propuesto.
 */
export function crearPuente(opciones: OpcionesPuente) {
  const { buscar, supabase, enviar } = opciones;
  const esperaMs = opciones.esperaMs ?? 2500;
  const latidoMs = opciones.latidoMs ?? 20_000;
  const avisoMs = opciones.avisoMs ?? 12_000;
  const ahora = opciones.ahora ?? Date.now;
  const estados = new Map<string, Estado>();
  const avisados = new Map<string, number>();
  const enCurso = new Set<Promise<void>>();

  const estadoDe = (telefono: string): Estado => {
    let e = estados.get(telefono);
    if (!e) estados.set(telefono, (e = { mensajes: [], ultima: 0, pendientes: [], timer: null, cola: Promise.resolve(), arrastre: null, bajando: 0, version: 0, obra: null }));
    return e;
  };

  const responder = (telefono: string, texto: string) =>
    enviar(telefono, texto.length > MAX_RESPUESTA ? `${texto.slice(0, MAX_RESPUESTA)}…` : texto).catch((e) =>
      console.error(`[whatsapp] no se pudo responder a ${telefono}:`, e),
    );

  /** Una sola respuesta al día por número: nada de mensajes seguidos a quien no está en la lista. */
  async function avisarNoRegistrado(telefono: string) {
    const ultimo = avisados.get(telefono);
    if (ultimo !== undefined && ahora() - ultimo < AVISO_NO_REGISTRADO_MS) return;
    avisados.set(telefono, ahora());
    console.log(`[whatsapp] mensaje de un número no registrado (${telefono.slice(0, -4)}····)`);
    return responder(telefono, TEXTOS.noRegistrado);
  }

  const colas = new Map<string, Promise<void>>();
  /** Trabajadores que el agente de fondo ya reconoció: si después falla, a ellos sí se les avisa. */
  const conocidos = new Set<string>();
  /** Sin cuenta: si es trabajador de la empresa, contesta el agente de fondo. De a un mensaje por persona. */
  async function sinCuenta({ telefono, texto, foto }: Entrante) {
    if (!opciones.interno) return avisarNoRegistrado(telefono);
    if (foto && foto.datos.length > LIMITE_FOTO_BYTES) return responder(telefono, TEXTOS.fotoPesada);
    let respuesta: string | null;
    try {
      respuesta = await opciones.interno.deTrabajador(opciones.empresa_id, telefono, texto, foto);
    } catch (e) {
      console.error("[whatsapp] el agente de fondo no respondió:", (e as Error).message);
      // A un desconocido no se le contesta por una falla nuestra; a un trabajador ya reconocido, sí.
      if (conocidos.has(telefono)) return responder(telefono, TEXTOS.noAnotado);
      return;
    }
    if (respuesta === null) return avisarNoRegistrado(telefono);
    conocidos.add(telefono);
    return responder(telefono, respuesta);
  }

  /** Lo que mandó no llegó al agente: queda para su próximo mensaje, como en las fallas pasajeras. */
  function guardarArrastre(estado: Estado, fotos: Foto[], textos: string[]) {
    const antes = estado.arrastre;
    estado.arrastre = {
      id: randomUUID(),
      role: "user",
      parts: [
        ...(antes?.parts ?? []),
        ...fotos.map((f) => ({ type: "file" as const, mediaType: f.mediaType, url: `data:${f.mediaType};base64,${f.datos.toString("base64")}` })),
        ...(textos.length ? [{ type: "text" as const, text: textos.join("\n") }] : []),
      ],
      ...(antes?.metadata ? { metadata: antes.metadata } : {}),
    };
    estado.ultima = ahora();
  }

  async function turno(contacto: Contacto, estado: Estado) {
    const lote = estado.pendientes.splice(0);
    if (lote.length === 0) return;
    const version = estado.version;
    const { telefono } = contacto;

    const fotos = lote.flatMap((e) => (e.foto ? [e.foto] : []));
    const textos = lote.map((e) => e.texto.trim()).filter(Boolean);
    const grandes = fotos.filter((f) => f.datos.length > LIMITE_FOTO_BYTES);
    if (grandes.length > 0) await responder(telefono, TEXTOS.fotoPesada);
    const validas = fotos.filter((f) => f.datos.length <= LIMITE_FOTO_BYTES).slice(0, 3);
    if (validas.length === 0 && textos.length === 0) return;

    let sesion;
    try {
      sesion = await supabase.sesion(contacto.correo);
    } catch (e) {
      console.error(`[whatsapp] sin sesión para ${contacto.correo}:`, (e as Error).message);
      if (e instanceof SinCuenta) return responder(telefono, TEXTOS.sinSesion);
      // Supabase caído o lento: no es culpa de la cuenta, y lo que contó se retoma en el próximo mensaje.
      guardarArrastre(estado, validas, textos);
      return responder(telefono, TEXTOS.falla);
    }
    // La empresa la dice la sesión, no la lista de números: alguien pudo cambiar de empresa.
    if (sesion.token.empresa_id !== opciones.empresa_id) return avisarNoRegistrado(telefono);
    if (opciones.interno && sesion.token.rol === "jefa_obra" && fotos.length === 0 && textos.length === 1 && textos[0]!.length <= MAX_VISTO) {
      const conversando = estado.mensajes.length > 0 && ahora() - estado.ultima <= CONVERSACION_VENCE_MS;
      const visto = await opciones.interno.deJefa(sesion.jwt, textos[0]!, conversando).catch((e) => {
        console.error("[whatsapp] el agente de fondo no respondió:", (e as Error).message);
        return null;
      });
      if (visto !== null) return responder(telefono, visto);
    }
    // El agente valida con el token de la persona que esa obra sea de su empresa: un id ajeno no pasa.
    const obra_id = estado.obra ?? contacto.obra_id ?? (await supabase.obraPorDefecto(sesion).catch(() => null));
    if (!obra_id) return responder(telefono, TEXTOS.sinObra);

    // La primera foto queda en Storage, como en la app, para que el hallazgo la muestre.
    const foto_id = validas[0] ? await supabase.subirFoto(sesion, obra_id, validas[0]).catch(() => null) : null;
    if (validas[0] && !foto_id) console.warn(`[whatsapp] no se pudo subir la foto de ${telefono.slice(0, -4)}···· a Storage: el hallazgo queda sin foto`);

    if (ahora() - estado.ultima > CONVERSACION_VENCE_MS) {
      estado.mensajes = [];
      estado.arrastre = null;
    }
    // Si el turno anterior quedó sin respuesta, lo que dijo entonces va adelante de lo nuevo, en un solo mensaje.
    const antes = estado.arrastre;
    estado.arrastre = null;
    const foto_final = foto_id ?? antes?.metadata?.foto_id;
    const mensaje: MensajeChat = {
      id: randomUUID(),
      role: "user",
      parts: [
        ...(antes?.parts ?? []),
        ...validas.map((f) => ({ type: "file" as const, mediaType: f.mediaType, url: `data:${f.mediaType};base64,${f.datos.toString("base64")}` })),
        ...(textos.length ? [{ type: "text" as const, text: textos.join("\n") }] : []),
      ],
      ...(foto_final ? { metadata: { foto_id: foto_final } } : {}),
    };
    const historial = podar([...estado.mensajes, mensaje]);

    // Hasta 2 minutos pensando: "escribiendo…" se repite y, si demora, un aviso corto para que no reenvíe.
    const escribir = () => opciones.escribiendo?.(telefono, true).catch(() => {});
    await escribir();
    const latido = setInterval(escribir, latidoMs);
    const aviso = setTimeout(() => void responder(telefono, TEXTOS.revisando), avisoMs);
    let r: RespuestaAgente;
    try {
      r = await hablarConAgente({ url: opciones.agenteUrl, jwt: sesion.jwt, obra_id, mensajes: historial, pedir: opciones.pedir });
    } finally {
      clearInterval(latido);
      clearTimeout(aviso);
    }
    await opciones.escribiendo?.(telefono, false).catch(() => {});

    if (!r.ok) {
      console.warn(`[whatsapp] el agente respondió ${r.codigo} a ${telefono}: ${r.mensaje}`);
      if (PASAJERAS.has(r.codigo) && estado.version === version) {
        estado.arrastre = mensaje;
        estado.ultima = ahora();
        // Ya escribió algo más: el próximo turno responde todo junto. Un aviso de falla ahora llegaría
        // desfasado, como si contestara al mensaje nuevo.
        if (estado.pendientes.length > 0) return;
      }
      return responder(telefono, textoDeError(r));
    }
    // Se cambió de obra: los próximos mensajes van a esa.
    if (r.obra_id && estado.version === version) estado.obra = r.obra_id;
    const obra = r.hallazgos.length > 0 ? await supabase.nombreObra?.(sesion, obra_id).catch(() => null) : null;
    // Si es muy larga se corta el texto del agente, nunca el resumen (código, lugar, prioridad, cuadrilla).
    const resumenes = r.hallazgos.map((h) => resumirHallazgo(h, obra)).join("\n\n");
    const espacio = MAX_RESPUESTA - resumenes.length - 3;
    let cuerpo = aWhatsApp(r.texto);
    if (cuerpo.length > espacio) cuerpo = espacio > 20 ? `${cuerpo.slice(0, espacio - 1).trimEnd()}…` : "";
    const respuesta = [cuerpo, resumenes].filter(Boolean).join("\n\n");
    // Si escribió "nuevo" mientras pensaba el agente, esta respuesta sale pero no revive la conversación anterior.
    if (estado.version === version) {
      estado.mensajes = podar([...historial, { id: randomUUID(), role: "assistant", parts: [{ type: "text", text: respuesta }] }]);
      estado.ultima = ahora();
    }
    await responder(telefono, respuesta);
  }

  function programar(contacto: Contacto, estado: Estado) {
    if (estado.timer) clearTimeout(estado.timer);
    estado.timer = setTimeout(() => {
      estado.timer = null;
      // Viene una foto en camino: cuando llegue se vuelve a programar y sale todo en un turno.
      if (estado.bajando > 0) return;
      // Un turno a la vez por persona: lo que llegue mientras piensa el agente va en el siguiente.
      const p = (estado.cola = estado.cola.then(() => turno(contacto, estado)).catch((e) => console.error("[whatsapp] falla en el turno:", e)));
      enCurso.add(p);
      void p.finally(() => enCurso.delete(p));
    }, esperaMs);
  }

  return {
    /** Recibe un mensaje. No espera la respuesta del agente. */
    async recibir(entrante: Entrante): Promise<void> {
      const contacto = buscar(entrante.telefono);
      if (!contacto) {
        const { telefono } = entrante;
        const p = (colas.get(telefono) ?? Promise.resolve()).then(() => sinCuenta(entrante)).catch((e) => console.error("[whatsapp] falla con un trabajador:", e));
        colas.set(telefono, p);
        enCurso.add(p);
        await p;
        enCurso.delete(p);
        if (colas.get(telefono) === p) colas.delete(telefono);
        return;
      }

      const comando = entrante.texto.trim().toLowerCase().replace(/^\//, "");
      const estado = estadoDe(contacto.telefono);
      if (!entrante.foto && (comando === "nuevo" || comando === "reiniciar")) {
        estado.mensajes = [];
        estado.pendientes = [];
        estado.arrastre = null;
        estado.version++;
        return responder(contacto.telefono, TEXTOS.nuevo);
      }
      if (!entrante.foto && (comando === "ayuda" || comando === "hola")) {
        return responder(contacto.telefono, TEXTOS.ayuda);
      }
      if (entrante.fotoFallida) {
        await responder(contacto.telefono, TEXTOS.fotoNoLlego);
        if (!entrante.texto.trim()) return;
      }
      if (!entrante.foto && !entrante.texto.trim()) {
        if (entrante.otro) return responder(contacto.telefono, TEXTOS.soloTextoYFotos);
        return;
      }
      if (estado.pendientes.length >= MAX_PENDIENTES) return;
      estado.pendientes.push(entrante);
      programar(contacto, estado);
    },

    /**
     * Viene una foto de ese teléfono y se está bajando. La frase que llegue mientras tanto la espera, para que
     * foto y frase salgan en un solo turno. Hay que llamar lo que devuelve cuando la foto ya pasó por `recibir`.
     */
    esperando(telefono: string): () => void {
      const contacto = buscar(telefono);
      if (!contacto) return () => {};
      const estado = estadoDe(contacto.telefono);
      estado.bajando++;
      if (estado.timer) {
        clearTimeout(estado.timer);
        estado.timer = null;
      }
      let listo = false;
      const terminar = () => {
        if (listo) return;
        listo = true;
        clearTimeout(tope);
        estado.bajando--;
        if (estado.bajando === 0 && estado.pendientes.length > 0 && !estado.timer) programar(contacto, estado);
      };
      const tope = setTimeout(terminar, ESPERA_FOTO_MS);
      tope.unref?.();
      return terminar;
    },

    /** Para pruebas y para apagar con calma: espera los turnos en curso. */
    async terminar(): Promise<void> {
      while (true) {
        const timers = [...estados.values()].some((e) => e.timer);
        if (!timers && enCurso.size === 0) return;
        await new Promise((r) => setTimeout(r, Math.max(5, esperaMs)));
        await Promise.all(enCurso);
      }
    },
  };
}
