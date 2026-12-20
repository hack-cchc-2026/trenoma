/**
 * Canal de WhatsApp por Kapso (API oficial de WhatsApp, Cloud API). Reemplaza al QR de Baileys para las empresas
 * que tienen su número conectado en Kapso: Meta no bloquea el número por usar un cliente no oficial.
 *
 * - Entra: Kapso llama a `POST /api/whatsapp/kapso` con `whatsapp.message.received` (formato v2), firmado con
 *   HMAC-SHA256 del cuerpo (`X-Webhook-Signature`). Hay que responder 200 en menos de 10 s: el turno del agente
 *   corre después, aparte.
 * - Sale: `POST {KAPSO_URL}/meta/whatsapp/v24.0/{phone_number_id}/messages` con `X-API-Key`.
 * - Una imagen (el plano con el recinto marcado) se sube antes a `/{phone_number_id}/media` y sale por su id, con el
 *   texto de pie. Si el texto no cabe como pie, sale primero el texto y después la imagen.
 *
 * - Fuera de las 24 horas desde el último mensaje de la persona, Meta solo acepta una plantilla aprobada: ver `plantilla.ts`.
 *
 * Cada `phone_number_id` es de una sola empresa (`KAPSO_NUMEROS`) y tiene su propio puente: un número atiende solo
 * a su gente, igual que con Baileys. El resto (quién escribe, sesión, obra, foto, conversación) no cambia.
 *
 * Número compartido (`phone_number_id=*`): un solo número para varias empresas. Por cada mensaje se busca en qué
 * empresa está inscrito ese teléfono (`empresasDe`) y pasa al puente de esa empresa, que solo ve sus datos. Si el
 * teléfono está en más de una, no se adivina: se le pide que quede en una sola. Nada cruza entre empresas.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ImagenEnvio, VinculoWhatsApp } from "@trenoma/contracts";
import type { Receptor } from "./conexiones.ts";
import { normalizarTelefono } from "./contactos.ts";
import { BOTON, conPlantilla, crearPendientes, PLANTILLA } from "./plantilla.ts";
import { LIMITE_FOTO_BYTES, type Entrante } from "./puente.ts";

export interface NumeroKapso {
  /** El id del número en Kapso/Meta (`phone_number_id`). */
  id: string;
  /** `*`: número compartido, la empresa sale del teléfono de quien escribe. */
  empresa_id: string;
  /** Para mostrar en Ajustes: "56912345678". Opcional. */
  numero: string | null;
}

/** Número compartido entre empresas en `KAPSO_NUMEROS`. */
export const COMPARTIDO = "*";

/** Lee `KAPSO_NUMEROS`: `phone_number_id=empresa_id` o `phone_number_id=empresa_id/56912345678`, separados por comas. `*` en vez de la empresa: número compartido. */
export function leerNumerosKapso(texto: string | undefined): NumeroKapso[] {
  const lista: NumeroKapso[] = [];
  for (const parte of (texto ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [id, resto] = parte.split("=").map((s) => s?.trim());
    const [empresa_id, numero] = (resto ?? "").split("/").map((s) => s.trim());
    if (!id || !/^\d+$/.test(id) || !empresa_id) {
      console.warn(`[kapso] KAPSO_NUMEROS: no entiendo «${parte}». Va como phone_number_id=empresa_id`);
      continue;
    }
    lista.push({ id, empresa_id, numero: numero ? numero.replace(/\D/g, "") || null : null });
  }
  return lista;
}

export interface OpcionesKapso {
  apiKey: string;
  /** El `secret_key` del webhook registrado en Kapso. */
  secreto: string;
  numeros: NumeroKapso[];
  /**
   * Número compartido: en qué empresas está inscrito ese teléfono (solo los ids). Sin esto, un número `*` no
   * atiende a nadie.
   */
  empresasDe?: (telefono: string) => Promise<string[]>;
  /** Crea el puente de una empresa con su forma de responder. */
  crearReceptor: (empresa_id: string, salida: { enviar: (telefono: string, texto: string) => Promise<void>; escribiendo: (telefono: string, activo: boolean) => Promise<void> }) => Receptor;
  /** Por defecto https://api.kapso.ai */
  url?: string;
  /** Para pruebas: llama a Kapso sin red. */
  pedir?: (url: string, init: RequestInit) => Promise<Response>;
  log?: (texto: string) => void;
  /** Dónde quedan los mensajes que esperan a que la persona responda la plantilla. Sin archivo, en memoria. */
  archivo?: string | null;
  ahora?: () => number;
}

/** Firma del cuerpo tal como llegó: HMAC-SHA256 en hex, sin prefijo. */
export function firmaValida(cuerpo: string, firma: string | null | undefined, secreto: string): boolean {
  if (typeof firma !== "string" || !secreto) return false;
  const esperada = Buffer.from(createHmac("sha256", secreto).update(cuerpo).digest("hex"), "utf8");
  const recibida = Buffer.from(firma.trim().replace(/^sha256=/, ""), "utf8");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

interface MensajeKapso {
  id?: string;
  type?: string;
  from?: string;
  text?: { body?: string };
  image?: { caption?: string };
  document?: { caption?: string };
  /** Toque del botón de una plantilla. */
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { id?: string; title?: string } };
  kapso?: {
    direction?: string;
    media_url?: string;
    media_data?: { url?: string; content_type?: string; byte_size?: number };
    message_type_data?: { caption?: string };
  };
}
interface CargaKapso {
  message?: MensajeKapso;
  conversation?: { phone_number?: string };
  phone_number_id?: string;
}

const RECORDADOS = 2000;
/** Meta cuenta 24 horas desde el último mensaje de la persona. Con un margen, para no llegar justo. */
const VENTANA_MS = 24 * 60 * 60_000 - 5 * 60_000;
/** Con una plantilla sin responder, lo demás se junta: no se manda otra hasta que pase este rato. */
const REPETIR_PLANTILLA_MS = 60 * 60_000;
/** Cada cuánto se vuelve a preguntar si Meta ya aprobó la plantilla. */
const REVISAR_PLANTILLA_MS = 60_000;
/** Meta corta el pie de una imagen en 1024 caracteres. */
const PIE_MAX = 1024;
const NADA_PENDIENTE = "Ya te mandé todo lo que tenías pendiente.";
const NO_REGISTRADO = "Este número no está en MODUAR. Pídele a tu jefa de obra que agregue tu celular.";
const EN_VARIAS = "Tu celular está inscrito en más de una empresa en MODUAR. Pídele a tu jefa de obra que lo deje en una sola.";
/** En un número compartido, un aviso al día por teléfono a quien no se puede atender. */
const AVISO_MS = 24 * 60 * 60_000;
/** Una foto mandada como documento también se acepta. */
const esImagen = (m: MensajeKapso) => m.type === "image" || (m.type === "document" && (m.kapso?.media_data?.content_type ?? "").startsWith("image/"));

export function crearKapso(opciones: OpcionesKapso) {
  const base = (opciones.url ?? "https://api.kapso.ai").replace(/\/$/, "");
  const pedir = opciones.pedir ?? fetch;
  const log = opciones.log ?? console.log;
  const vistos = new Set<string>();
  /** Último mensaje recibido de cada teléfono, para marcarlo leído y mostrar "escribiendo…". */
  const ultimos = new Map<string, string>();
  const enCurso = new Set<Promise<void>>();
  const ahora = opciones.ahora ?? Date.now;
  const pendientes = crearPendientes(opciones.archivo ?? null, ahora);
  /** Cuándo escribió cada teléfono por última vez, según lo que llegó desde que partió el puente. */
  const escribio = new Map<string, number>();

  function recordar(clave: string): boolean {
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    if (vistos.size > RECORDADOS) vistos.delete(vistos.values().next().value!);
    return true;
  }

  async function llamar(phone_number_id: string, cuerpo: object, esperaMs = 15_000): Promise<void> {
    const res = await pedir(`${base}/meta/whatsapp/v24.0/${phone_number_id}/messages`, {
      method: "POST",
      headers: { "X-API-Key": opciones.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...cuerpo }),
      signal: AbortSignal.timeout(esperaMs),
    });
    if (!res.ok) throw new Error(`Kapso respondió ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
  }

  async function consultar(ruta: string, cuerpo?: object, esperaMs = 4_000): Promise<Record<string, unknown>> {
    const res = await pedir(`${base}${ruta}`, {
      method: cuerpo ? "POST" : "GET",
      headers: { "X-API-Key": opciones.apiKey, ...(cuerpo && { "Content-Type": "application/json" }) },
      ...(cuerpo && { body: JSON.stringify(cuerpo) }),
      signal: AbortSignal.timeout(esperaMs),
    });
    if (!res.ok) throw new Error(`Kapso respondió ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    return (await res.json()) as Record<string, unknown>;
  }

  /**
   * Si se le puede mandar texto libre. null si Kapso no lo dice: fuera de plazo Meta acepta la llamada y rechaza
   * después (por webhook), así que no se puede dar por enviado.
   */
  async function ventanaAbierta(numero: NumeroKapso, telefono: string): Promise<boolean | null> {
    const abierta = (ms: number) => ms > ahora() - VENTANA_MS;
    if (abierta(escribio.get(`${numero.id}:${telefono}`) ?? 0)) return true;
    try {
      const { data } = await consultar(`/platform/v1/whatsapp/conversations?phone_number_id=${numero.id}&phone_number=${telefono}&per_page=20`);
      if (!Array.isArray(data)) return null;
      return (data as { kapso?: { last_inbound_at?: string | null } }[]).some((c) => abierta(Date.parse(c.kapso?.last_inbound_at ?? "") || 0));
    } catch (e) {
      log(`[kapso] no se supo si el plazo de 24 horas está abierto: ${(e as Error).message}`);
      return null;
    }
  }

  const plantillas = new Map<string, { lista: boolean; revisada: number; estado: string | null }>();
  /** Busca la plantilla en la cuenta del número y la crea si no está. Meta la aprueba después. */
  async function revisarPlantilla(numero: NumeroKapso): Promise<void> {
    const previa = plantillas.get(numero.id);
    plantillas.set(numero.id, { lista: previa?.lista ?? false, estado: previa?.estado ?? null, revisada: ahora() });
    const n = await consultar(`/platform/v1/whatsapp/phone_numbers/${numero.id}`);
    const cuenta = ((n.data ?? n) as { business_account_id?: string }).business_account_id;
    if (!cuenta) throw new Error("el número no dice a qué cuenta de WhatsApp pertenece");
    const ruta = `/meta/whatsapp/v24.0/${cuenta}/message_templates`;
    const { data } = await consultar(`${ruta}?name=${PLANTILLA.name}&limit=50`);
    if (!Array.isArray(data)) throw new Error("no se pudo leer la lista de plantillas");
    const actual = (data as { name?: string; language?: string; status?: string }[]).find((t) => t.name === PLANTILLA.name && t.language === PLANTILLA.language);
    // Crearla pasa por Meta y demora más que una consulta.
    const estado = String((actual ?? (await consultar(ruta, PLANTILLA, 30_000))).status ?? "PENDING").toUpperCase();
    if (estado !== previa?.estado) log(`[kapso] plantilla ${PLANTILLA.name}: ${actual ? "" : "recién creada, "}${estado}`);
    plantillas.set(numero.id, { lista: estado === "APPROVED", estado, revisada: ahora() });
  }
  async function plantillaLista(numero: NumeroKapso): Promise<boolean> {
    const p = plantillas.get(numero.id);
    if (!p?.lista && (!p || p.revisada <= ahora() - REVISAR_PLANTILLA_MS)) {
      const revision = revisarPlantilla(numero).catch((e) => log(`[kapso] no se pudo revisar la plantilla: ${(e as Error).message}`));
      // El agente espera la respuesta: si Kapso demora, sirve para el próximo aviso.
      let reloj: NodeJS.Timeout | undefined;
      await Promise.race([revision, new Promise<void>((listo) => (reloj = setTimeout(listo, 6_000)))]);
      clearTimeout(reloj);
    }
    return plantillas.get(numero.id)?.lista ?? false;
  }

  const enviarTexto = (numero: NumeroKapso, telefono: string, texto: string) =>
    llamar(numero.id, { recipient_type: "individual", to: telefono, type: "text", text: { body: texto, preview_url: false } });

  /** Sube la imagen a Kapso y devuelve su id para mandarla. */
  async function subirImagen(numero: NumeroKapso, imagen: ImagenEnvio): Promise<string> {
    const form = new FormData();
    form.set("messaging_product", "whatsapp");
    form.set("type", imagen.tipo);
    form.set("file", new Blob([Buffer.from(imagen.datos, "base64")], { type: imagen.tipo }), imagen.tipo === "image/png" ? "plano.png" : "plano.jpg");
    const res = await pedir(`${base}/meta/whatsapp/v24.0/${numero.id}/media`, {
      method: "POST",
      headers: { "X-API-Key": opciones.apiKey },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Kapso no recibió la imagen (${res.status}): ${(await res.text().catch(() => "")).slice(0, 300)}`);
    const { id } = (await res.json()) as { id?: unknown };
    if (typeof id !== "string" && typeof id !== "number") throw new Error("Kapso no devolvió el id de la imagen");
    return String(id);
  }

  async function enviarImagen(numero: NumeroKapso, telefono: string, media_id: string, texto: string): Promise<void> {
    const imagen = (pie?: string) => llamar(numero.id, { recipient_type: "individual", to: telefono, type: "image", image: { id: media_id, ...(pie && { caption: pie }) } });
    if (texto.length <= PIE_MAX) return imagen(texto);
    await enviarTexto(numero, telefono, texto);
    await imagen();
  }

  const entregando = new Map<string, Promise<number>>();
  /** Manda lo que esperaba a que la persona respondiera, en orden. Lo que falla queda para la próxima. */
  function entregarPendientes(numero: NumeroKapso, telefono: string): Promise<number> {
    const clave = `${numero.id}:${telefono}`;
    const actual = entregando.get(clave);
    if (actual) return actual;
    const p = (async () => {
      let n = 0;
      for (const item of pendientes.de(clave)) {
        if (item.imagen) await enviarImagen(numero, telefono, item.imagen, item.texto);
        else await enviarTexto(numero, telefono, item.texto);
        pendientes.quitar(clave, item);
        n++;
      }
      return n;
    })().finally(() => entregando.delete(clave));
    entregando.set(clave, p);
    return p;
  }

  const salidaDe = (numero: NumeroKapso) => ({
    enviar: (telefono: string, texto: string) => enviarTexto(numero, telefono, texto),
    // La Cloud API muestra "escribiendo…" al marcar leído el último mensaje; se apaga sola al responder.
    escribiendo: async (telefono: string, activo: boolean) => {
      const id = ultimos.get(`${numero.id}:${telefono}`);
      if (!activo || !id) return;
      await llamar(numero.id, { status: "read", message_id: id, typing_indicator: { type: "text" } }).catch((e) => log(`[kapso] sin "escribiendo": ${(e as Error).message}`));
    },
  });

  type Puente = { numero: NumeroKapso; receptor: Receptor };
  const puentes = new Map<string, Puente>();
  const compartidos = new Map<string, NumeroKapso>();
  for (const numero of opciones.numeros) {
    if (numero.empresa_id === COMPARTIDO) {
      compartidos.set(numero.id, numero);
      continue;
    }
    puentes.set(numero.id, { numero, receptor: opciones.crearReceptor(numero.empresa_id, salidaDe(numero)) });
  }
  if (compartidos.size > 0 && !opciones.empresasDe) log("[kapso] hay un número compartido (*) pero no hay cómo saber la empresa de cada teléfono: no atenderá a nadie");
  /** Puente de cada empresa en un número compartido, creado la primera vez que alguien de esa empresa escribe o recibe. */
  const deCompartido = new Map<string, Puente>();
  function puenteCompartido(numero: NumeroKapso, empresa_id: string): Puente {
    const clave = `${numero.id}:${empresa_id}`;
    let p = deCompartido.get(clave);
    if (!p) deCompartido.set(clave, (p = { numero, receptor: opciones.crearReceptor(empresa_id, salidaDe(numero)) }));
    return p;
  }
  /** El número por el que se le escribe a la gente de una empresa: el suyo o, si no tiene, el compartido. */
  const numeroDe = (empresa_id: string): NumeroKapso | undefined =>
    [...puentes.values()].find((x) => x.numero.empresa_id === empresa_id)?.numero ?? compartidos.values().next().value;
  const avisados = new Map<string, number>();
  async function avisarUnaVez(numero: NumeroKapso, telefono: string, texto: string) {
    const clave = `${numero.id}:${telefono}`;
    if ((avisados.get(clave) ?? -Infinity) > ahora() - AVISO_MS) return;
    avisados.set(clave, ahora());
    await enviarTexto(numero, telefono, texto).catch((e) => log(`[kapso] no salió el aviso: ${(e as Error).message}`));
  }

  async function bajarFoto(url: string, tipo: string | undefined, tamano: number | undefined): Promise<Entrante["foto"] | "pesada"> {
    if (tamano && tamano > LIMITE_FOTO_BYTES) return "pesada";
    // La llave de Kapso solo viaja a Kapso, no al almacenamiento de otro dominio; y sin seguir redirecciones con ella.
    const propia = new URL(url).host === new URL(base).host;
    const res = await pedir(url, { ...(propia && { headers: { "X-API-Key": opciones.apiKey }, redirect: "manual" as const }), signal: AbortSignal.timeout(30_000) });
    if (propia && res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      return bajarFoto(new URL(res.headers.get("location")!, url).toString(), tipo, tamano);
    }
    if (!res.ok) throw new Error(`no se pudo bajar la foto (${res.status})`);
    if (Number(res.headers.get("content-length") ?? 0) > LIMITE_FOTO_BYTES) return "pesada";
    const datos = Buffer.from(await res.arrayBuffer());
    if (datos.length > LIMITE_FOTO_BYTES) return "pesada";
    const tipoReal = (tipo ?? res.headers.get("content-type") ?? "").split(";")[0]!.trim();
    const mediaType = tipoReal === "image/png" || tipoReal === "image/webp" ? tipoReal : "image/jpeg";
    return { mediaType, datos };
  }

  /** Pasa un mensaje recibido al puente de su empresa. */
  async function atender(carga: CargaKapso): Promise<void> {
    const m = carga.message;
    const phone_number_id = carga.phone_number_id;
    if (!m || !phone_number_id) return;
    if (m.kapso?.direction && m.kapso.direction !== "inbound") return;
    const compartido = compartidos.get(phone_number_id);
    let puente = puentes.get(phone_number_id);
    if (!puente && !compartido) {
      log(`[kapso] mensaje para un número que no está en KAPSO_NUMEROS (${phone_number_id})`);
      return;
    }
    if (m.id && !recordar(`m:${m.id}`)) return;
    // Sin teléfono (solo id de usuario de WhatsApp) no se puede saber quién es: no pasa al agente.
    const telefono = normalizarTelefono(m.from ?? carga.conversation?.phone_number ?? "");
    if (!telefono) {
      log("[kapso] mensaje sin número de teléfono, se ignora");
      return;
    }
    if (m.id) ultimos.set(`${phone_number_id}:${telefono}`, m.id);
    escribio.set(`${phone_number_id}:${telefono}`, ahora());
    if (!puente && compartido) {
      // Solo ids de empresa: lo demás lo lee el puente de esa empresa, con la sesión de la persona o el agente de esa empresa.
      let empresas: string[];
      try {
        empresas = [...new Set((await opciones.empresasDe?.(telefono)) ?? [])];
      } catch (e) {
        log(`[kapso] no se supo de qué empresa es ${telefono.slice(0, -4)}····: ${(e as Error).message}`);
        return;
      }
      if (empresas.length !== 1) {
        log(`[kapso] número compartido: ${telefono.slice(0, -4)}···· está en ${empresas.length} empresas`);
        return avisarUnaVez(compartido, telefono, empresas.length === 0 ? NO_REGISTRADO : EN_VARIAS);
      }
      puente = puenteCompartido(compartido, empresas[0]!);
    }
    if (!puente) return;
    // Una foto tarda en bajar y la frase que la acompaña llega aparte: el puente la espera para un solo turno.
    const listo = esImagen(m) ? puente.receptor.esperando?.(telefono) : undefined;
    try {
      await atenderDe(puente, m, telefono);
    } finally {
      listo?.();
    }
  }

  async function atenderDe(puente: Puente, m: MensajeKapso, telefono: string): Promise<void> {

    // Cualquier mensaje abre el plazo: primero sale lo que estaba esperando, y después se atiende lo que escribió.
    let entregados = 0;
    let fallo = false;
    try {
      entregados = await entregarPendientes(puente.numero, telefono);
    } catch (e) {
      fallo = true;
      log(`[kapso] no salió un mensaje pendiente: ${(e as Error).message}`);
    }
    const toque = m.type === "button" ? m.button?.text : m.type === "interactive" ? m.interactive?.button_reply?.title : m.type === "text" ? m.text?.body : undefined;
    if (toque?.trim().toLowerCase() === BOTON.toLowerCase()) {
      // El botón ya hizo lo suyo: no es algo que deba leer el agente.
      if (entregados === 0 && !fallo) await enviarTexto(puente.numero, telefono, NADA_PENDIENTE);
      return;
    }

    const entrante: Entrante = { telefono, texto: "", foto: null, otro: null };
    if (m.type === "text") {
      entrante.texto = m.text?.body ?? "";
    } else if (esImagen(m)) {
      entrante.texto = m.kapso?.message_type_data?.caption ?? m.image?.caption ?? m.document?.caption ?? "";
      const url = m.kapso?.media_data?.url ?? m.kapso?.media_url;
      if (url) {
        try {
          const foto = await bajarFoto(url, m.kapso?.media_data?.content_type, m.kapso?.media_data?.byte_size);
          // Una foto demasiado pesada llega con datos de más y el puente responde que la mande de nuevo.
          entrante.foto = foto === "pesada" ? { mediaType: "image/jpeg", datos: Buffer.alloc(LIMITE_FOTO_BYTES + 1) } : foto;
        } catch (e) {
          log(`[kapso] ${(e as Error).message}`);
        }
      }
      // Que no crea que la mandó: se le pide de nuevo y la frase igual pasa.
      if (!entrante.foto) entrante.fotoFallida = true;
      if (!entrante.foto && !entrante.texto) entrante.otro = "imagen";
    } else {
      entrante.otro = m.type ?? "desconocido";
    }
    await puente.receptor.recibir(entrante);
  }

  return {
    /** Ruta del webhook: verifica la firma, responde al tiro y deja el trabajo corriendo aparte. */
    async webhook(cuerpo: string, cabeceras: { firma?: string | null; evento?: string | null; idempotencia?: string | null }): Promise<number> {
      if (!firmaValida(cuerpo, cabeceras.firma, opciones.secreto)) return 401;
      if (cabeceras.idempotencia && !recordar(`i:${cabeceras.idempotencia}`)) return 200;
      let json: { batch?: boolean; data?: CargaKapso[] } & CargaKapso;
      try {
        json = JSON.parse(cuerpo);
      } catch {
        return 400;
      }
      const evento = cabeceras.evento ?? "whatsapp.message.received";
      if (evento !== "whatsapp.message.received") return 200;
      const cargas = json.batch === true && Array.isArray(json.data) ? json.data : [json];
      const p = (async () => {
        for (const carga of cargas) await atender(carga).catch((e) => log(`[kapso] falla al atender: ${(e as Error).message}`));
      })();
      enCurso.add(p);
      void p.finally(() => enCurso.delete(p));
      return 200;
    },

    /** Deja lista la plantilla de cada número, para que Meta la apruebe antes de que haga falta. */
    async iniciar(): Promise<void> {
      for (const numero of [...[...puentes.values()].map((p) => p.numero), ...compartidos.values()]) await plantillaLista(numero);
    },

    /** El número de Kapso de una empresa, para Ajustes. */
    vinculo(empresa_id: string): VinculoWhatsApp | null {
      const numero = numeroDe(empresa_id);
      if (!numero) return null;
      return { estado: "conectado", numero: numero.numero, qr: null, aviso: null };
    },

    /**
     * Aviso que inicia el agente de fondo (3.28). null si la empresa no está en Kapso (sale por el QR).
     * Si esa persona no ha escrito en 24 h, sale la plantilla con un resumen y el mensaje completo espera a que
     * responda. Sin plantilla aprobada devuelve "sin_whatsapp": el agente le avisa a la jefa o busca a otra persona.
     * Con `imagen`, se sube primero y espera junto con el texto.
     */
    async enviar(empresa_id: string, telefono: string, texto: string, imagen?: ImagenEnvio): Promise<"enviado" | "fallido" | "sin_whatsapp" | null> {
      const numero = numeroDe(empresa_id);
      if (!numero) return null;
      const p = { numero };
      const clave = `${p.numero.id}:${telefono}`;
      try {
        const plazo = await ventanaAbierta(p.numero, telefono);
        // Sin saber el plazo, un "enviado" puede ser mentira: el agente reintenta o se lo pasa a otra persona.
        if (plazo === null) return "fallido";
        if (plazo) {
          await entregarPendientes(p.numero, telefono);
          if (imagen) await enviarImagen(p.numero, telefono, await subirImagen(p.numero, imagen), texto);
          else await enviarTexto(p.numero, telefono, texto);
          return "enviado";
        }
        if (!(await plantillaLista(p.numero))) {
          log("[kapso] no salió un aviso: pasaron 24 horas sin que la persona escriba y la plantilla no está aprobada");
          return "sin_whatsapp";
        }
        const item = pendientes.agregar(clave, texto, imagen && (await subirImagen(p.numero, imagen)));
        if (pendientes.plantillaEn(clave) > ahora() - REPETIR_PLANTILLA_MS) return "enviado";
        try {
          await llamar(p.numero.id, conPlantilla(telefono, texto), 8_000);
        } catch (e) {
          pendientes.quitar(clave, item);
          throw e;
        }
        pendientes.marcarPlantilla(clave);
        return "enviado";
      } catch (e) {
        log(`[kapso] no salió un aviso del agente: ${(e as Error).message}`);
        return "fallido";
      }
    },

    async terminar(): Promise<void> {
      await Promise.all(enCurso);
      await Promise.all([...puentes.values(), ...deCompartido.values()].map((p) => p.receptor.terminar()));
    },
  };
}

export type Kapso = ReturnType<typeof crearKapso>;
