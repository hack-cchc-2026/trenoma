import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ErrorSesion } from "@trenoma/login";
import type { WAMessage } from "@whiskeysockets/baileys";
// La app real del agente, con Postgres en memoria (esquema, RLS y seed) y un modelo simulado.
import { crearApp } from "../../agente/src/app.ts";
import { andes, crearBase, jefa, modeloCon } from "../../agente/test/apoyo.ts";
import type { MensajeChat } from "../src/agente.ts";
import { leerContactos, normalizarTelefono } from "../src/contactos.ts";
import { aWhatsApp, crearPuente, podar, TEXTOS, type Entrante } from "../src/puente.ts";
import { SinCuenta, type Foto, type Sesion, type Supabase } from "../src/supabase.ts";
import { leerMensaje } from "../src/whatsapp.ts";

const { pg, base } = await crearBase();
const PEDRO = "56911111111";
const DESCONOCIDO = "56999999999";
const JWT = "jwt-de-pedro";
const contactos = leerContactos(`${PEDRO}=pedro@andes-sur.example`);
const buscar = (t: string) => contactos.get(t);

beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo cascade; update public.obra set agente_pausado = false where agente_pausado;");
});

const PROPUESTA = {
  frase: "Filtración en el baño del 204",
  foto: 1,
  tipo: "Filtración",
  codigo_recinto: "D-204-B",
  codigo_partida: "3.2.1",
  prioridad: "amarillo" as const,
  solucion: "Reponer la impermeabilización del baño",
  cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000302",
  trabajador_id: "aaaaaaaa-0000-4000-8000-000000000403",
};
const reporteCompleto = () =>
  modeloCon(
    [
      { herramienta: "buscar_recintos", entrada: { texto: "204 bano", nivel: null } },
      { herramienta: "buscar_partidas", entrada: { texto: "impermeabilizacion", especialidad: null } },
    ],
    [{ herramienta: "ver_cuadrillas", entrada: { especialidad: "sanitaria" } }],
    [{ herramienta: "proponer_hallazgo", entrada: PROPUESTA }],
    "Propuse **reparar** la filtración del baño del 204.",
  );

const foto = (): Foto => ({ mediaType: "image/jpeg", datos: Buffer.from("foto-de-prueba") });

/** Supabase simulado: entrega la sesión de Pedro (capataz de Andes Sur) y guarda las fotos en memoria. */
function supabaseFalso(opciones: { falla?: boolean } = {}) {
  const fotos: string[] = [];
  const sesion: Sesion = { jwt: JWT, token: andes.token };
  const s: Supabase = {
    async usuarios() {
      return [];
    },
    async sesion(correo) {
      if (opciones.falla || correo !== "pedro@andes-sur.example") throw new SinCuenta("sin cuenta");
      return sesion;
    },
    async obraPorDefecto() {
      return andes.obra_id;
    },
    async nombreObra() {
      return "Torre de prueba";
    },
    async subirFoto(_s, obra_id, _f) {
      const ruta = `${andes.token.empresa_id}/${obra_id}/0f0e0d0c-0000-4000-8000-00000000000${fotos.length + 1}.jpg`;
      fotos.push(ruta);
      return ruta;
    },
  };
  return { supabase: s, fotos };
}

/** El puente conectado a la app del agente sin red. Devuelve lo enviado por WhatsApp y lo que recibió el agente. */
function armar(modelo = reporteCompleto(), opciones: { falla?: boolean; empresa_id?: string } = {}) {
  const enviados: { telefono: string; texto: string }[] = [];
  const pedidos: { obra_id: string; messages: MensajeChat[] }[] = [];
  const app = crearApp({
    base,
    modelo,
    autorizar: async (authorization, roles) => {
      if (authorization !== `Bearer ${JWT}`) throw new ErrorSesion("sin_sesion", "Inicia sesión");
      if (!roles.includes(andes.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return andes.token;
    },
  });
  const { supabase, fotos } = supabaseFalso(opciones);
  const puente = crearPuente({
    empresa_id: opciones.empresa_id ?? andes.token.empresa_id,
    buscar,
    supabase,
    agenteUrl: "http://agente",
    esperaMs: 10,
    enviar: async (telefono, texto) => void enviados.push({ telefono, texto }),
    pedir: async (url, init) => {
      pedidos.push(JSON.parse(String(init.body)));
      return app.request(new URL(url).pathname, init);
    },
  });
  const recibir = async (e: Partial<Entrante>) => puente.recibir({ telefono: PEDRO, texto: "", foto: null, otro: null, ...e });
  return { puente, recibir, enviados, pedidos, fotos, modelo };
}

const hallazgos = async () => (await pg.query<Record<string, unknown>>("select * from public.hallazgo")).rows;

test("los contactos se leen como telefono=correo o telefono=correo/obra", () => {
  const c = leerContactos("+56 9 1111 1111 = Pedro@Andes-Sur.example,\n56922222222=carla@andes-sur.example/obra-1");
  assert.deepEqual(c.get("56911111111"), { telefono: "56911111111", correo: "pedro@andes-sur.example", obra_id: null });
  assert.equal(c.get("56922222222")?.obra_id, "obra-1");
  assert.equal(leerContactos("").size, 0);
  assert.throws(() => leerContactos("56911111111"), /formato/);
  assert.equal(normalizarTelefono("+56 (9) 1234-5678"), "56912345678");
});

test("foto con frase por WhatsApp termina en un hallazgo propuesto y un resumen de vuelta", async () => {
  const { puente, recibir, enviados, pedidos, fotos } = armar();
  await recibir({ texto: "Filtración en el baño del 204", foto: foto() });
  await puente.terminar();

  // El agente recibe lo mismo que manda /reportar: foto como data:, frase, ruta de la foto y obra de la persona.
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0]!.obra_id, andes.obra_id);
  const [mensaje] = pedidos[0]!.messages;
  assert.equal(mensaje!.role, "user");
  assert.deepEqual(mensaje!.metadata, { foto_id: fotos[0] });
  assert.deepEqual(
    mensaje!.parts.map((p) => p.type),
    ["file", "text"],
  );
  assert.match((mensaje!.parts[0] as { url: string }).url, /^data:image\/jpeg;base64,/);

  // Queda guardado a nombre de Pedro, con su foto, como propuesta.
  const [h, ...otros] = await hallazgos();
  assert.equal(otros.length, 0);
  assert.equal(h!.estado, "propuesto");
  assert.equal(h!.reportado_por, andes.token.sub);
  assert.equal(h!.foto_url, fotos[0]);

  // Una sola respuesta, con el texto del agente (negrita de WhatsApp) y el resumen.
  assert.equal(enviados.length, 1);
  const { telefono, texto } = enviados[0]!;
  assert.equal(telefono, PEDRO);
  assert.match(texto, /Propuse \*reparar\* la filtración/);
  assert.match(texto, /H-001 · Filtración/);
  assert.match(texto, /🏗️ Obra: Torre de prueba/, "dice en qué obra quedó");
  assert.match(texto, /D-204-B · .*\(piso 2\)/);
  assert.match(texto, /⚠️ Prioridad: Amarillo · Esta semana/);
  assert.match(texto, /Cuadrilla Sanitaria 1 · M\. Rojas/);
  assert.match(texto, /jefa de obra la apruebe/);
});

test("la foto y la frase en mensajes seguidos van al agente en un solo turno", async () => {
  const { puente, recibir, pedidos, enviados } = armar(modeloCon("¿En qué piso?"));
  await recibir({ foto: foto() });
  await recibir({ texto: "se pasa el agua" });
  await puente.terminar();
  assert.equal(pedidos.length, 1);
  assert.deepEqual(
    pedidos[0]!.messages[0]!.parts.map((p) => p.type),
    ["file", "text"],
  );
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0]!.texto, "¿En qué piso?");
});

test("las preguntas de seguimiento llevan la conversación, con la foto una sola vez", async () => {
  const { puente, recibir, pedidos } = armar(modeloCon("¿En qué piso?", "Anotado", "Ok"));
  await recibir({ texto: "filtración", foto: foto() });
  await puente.terminar();
  await recibir({ texto: "piso 2, baño del 204" });
  await puente.terminar();

  const segundo = pedidos[1]!.messages;
  assert.deepEqual(
    segundo.map((m) => m.role),
    ["user", "assistant", "user"],
  );
  assert.equal((segundo[1]!.parts[0] as { text: string }).text, "¿En qué piso?");
  assert.ok(segundo[0]!.parts.some((p) => p.type === "file"), "la foto sigue en la conversación");

  // Con una foto nueva, la anterior se cambia por un aviso.
  await recibir({ texto: "otra", foto: foto() });
  await puente.terminar();
  const tercero = pedidos[2]!.messages;
  assert.equal(tercero.filter((m) => m.parts.some((p) => p.type === "file")).length, 1);
  assert.ok(tercero.at(-1)!.parts.some((p) => p.type === "file"));

  // "nuevo" borra la conversación.
  await recibir({ texto: "nuevo" });
  await recibir({ texto: "hola de nuevo, se cayó una plancha" });
  await puente.terminar();
  assert.equal(pedidos[3]!.messages.length, 1);
});

test("un número que no está registrado recibe un aviso al día y no llega al agente", async () => {
  const { puente, enviados, pedidos } = armar();
  for (let i = 0; i < 3; i++) await puente.recibir({ telefono: DESCONOCIDO, texto: "hola", foto: foto(), otro: null });
  await puente.terminar();
  assert.equal(pedidos.length, 0);
  assert.deepEqual(enviados, [{ telefono: DESCONOCIDO, texto: TEXTOS.noRegistrado }]);
});

test("audios, sesión caída y agente en pausa reciben una respuesta corta", async () => {
  {
    const { puente, recibir, enviados, pedidos } = armar();
    await recibir({ otro: "audio" });
    await puente.terminar();
    assert.equal(pedidos.length, 0);
    assert.equal(enviados[0]!.texto, TEXTOS.soloTextoYFotos);
  }
  {
    const { puente, recibir, enviados, pedidos } = armar(undefined, { falla: true });
    await recibir({ texto: "filtración en el 204" });
    await puente.terminar();
    assert.equal(pedidos.length, 0);
    assert.equal(enviados[0]!.texto, TEXTOS.sinSesion);
  }
  {
    await pg.query("update public.obra set agente_pausado = true where id = $1", [andes.obra_id]);
    const { puente, recibir, enviados, modelo } = armar();
    await recibir({ texto: "filtración en el 204" });
    await puente.terminar();
    assert.equal(modelo.doStreamCalls.length, 0);
    assert.equal(enviados[0]!.texto, TEXTOS.pausa);
    assert.equal((await hallazgos()).length, 0);
  }
});

test("podar deja la foto solo en el último mensaje que trae una", () => {
  const conFoto = (id: string): MensajeChat => ({
    id,
    role: "user",
    parts: [
      { type: "file", mediaType: "image/jpeg", url: "data:image/jpeg;base64,AAAA" },
      { type: "text", text: id },
    ],
  });
  const r = podar([conFoto("a"), { id: "b", role: "assistant", parts: [{ type: "text", text: "ok" }] }, conFoto("c")]);
  assert.deepEqual(r[0]!.parts, [
    { type: "text", text: "(foto enviada antes)" },
    { type: "text", text: "a" },
  ]);
  assert.equal(r[2]!.parts[0]!.type, "file");
});

test("de un mensaje de Baileys se toma el texto, la foto o el tipo de lo que no se entiende", async () => {
  const descargar = async () => Buffer.from("jpg");
  const msg = (message: WAMessage["message"]) => ({ key: { remoteJid: `${PEDRO}@s.whatsapp.net` }, message }) as WAMessage;

  assert.deepEqual(await leerMensaje(msg({ conversation: "hola" }), descargar), { texto: "hola", foto: null, otro: null });
  assert.deepEqual(await leerMensaje(msg({ extendedTextMessage: { text: "piso 2" } }), descargar), { texto: "piso 2", foto: null, otro: null });
  assert.deepEqual(await leerMensaje(msg({ imageMessage: { caption: "filtración", mimetype: "image/jpeg" } }), descargar), {
    texto: "filtración",
    foto: { mediaType: "image/jpeg", datos: Buffer.from("jpg") },
    otro: null,
  });
  // Las fotos de "ver una vez" vienen envueltas.
  const unaVez = await leerMensaje(msg({ viewOnceMessage: { message: { imageMessage: { mimetype: "image/jpeg" } } } }), descargar);
  assert.equal(unaVez?.foto?.mediaType, "image/jpeg");
  assert.equal((await leerMensaje(msg({ audioMessage: {} }), descargar))?.otro, "audio");
  assert.equal(await leerMensaje(msg({ reactionMessage: { text: "👍" } }), descargar), null);
});

test("alguien de otra empresa que escribe a este número no llega al agente", async () => {
  // Pedro está en la lista fija del .env, pero este número es de otra empresa: lo frena su sesión.
  const { recibir, puente, enviados, pedidos, fotos } = armar(reporteCompleto(), { empresa_id: "bbbbbbbb-0000-4000-8000-000000000001" });
  await recibir({ texto: "Filtración en el baño del 204", foto: foto() });
  await puente.terminar();
  assert.deepEqual(enviados.map((e) => e.texto), [TEXTOS.noRegistrado]);
  assert.equal(pedidos.length, 0);
  assert.equal(fotos.length, 0, "tampoco sube la foto");
  assert.equal((await hallazgos()).length, 0);
});

/** Un agente falso que responde, en orden, cada stream de la lista; "lento" espera antes de contestar. */
function agenteGuionado(guion: ({ partes: object[]; lento?: number } | "timeout")[]) {
  const pedidos: { messages: MensajeChat[] }[] = [];
  let i = 0;
  const pedir = async (_url: string, init: RequestInit) => {
    pedidos.push(JSON.parse(String(init.body)));
    const paso = guion[i++] ?? { partes: [] };
    if (paso === "timeout") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    if (paso.lento) await new Promise((r) => setTimeout(r, paso.lento));
    const cuerpo = [...paso.partes.map((p) => `data: ${JSON.stringify(p)}\n\n`), "data: [DONE]\n\n"].join("");
    return new Response(cuerpo, { headers: { "Content-Type": "text/event-stream" } });
  };
  const enviados: string[] = [];
  const puente = crearPuente({
    empresa_id: andes.token.empresa_id,
    buscar,
    supabase: supabaseFalso().supabase,
    agenteUrl: "http://agente",
    esperaMs: 10,
    enviar: async (_t, texto) => void enviados.push(texto),
    pedir,
  });
  const recibir = (texto: string) => puente.recibir({ telefono: PEDRO, texto, foto: null, otro: null });
  return { puente, recibir, enviados, pedidos };
}
const texto = (t: string) => [{ type: "text-delta", id: "1", delta: t }, { type: "text-end", id: "1" }];
const textos = (m: MensajeChat) => m.parts.flatMap((p) => (p.type === "text" ? [p.text] : []));

test("si el agente no alcanza a responder y la persona ya escribió otra cosa, no se manda un aviso desfasado", async () => {
  const { puente, recibir, enviados, pedidos } = agenteGuionado([
    { partes: [{ type: "start" }, { type: "abort" }], lento: 60 },
    { partes: texto("Anotado: pasillo principal. ¿Creo el reporte?") },
  ]);
  await recibir("Pasillo principal");
  await new Promise((r) => setTimeout(r, 30)); // el agente está pensando
  await recibir("¿Creaste el reporte?");
  await puente.terminar();

  // Una sola respuesta, la de verdad, y el segundo turno lleva lo que quedó sin responder.
  assert.deepEqual(enviados, ["Anotado: pasillo principal. ¿Creo el reporte?"]);
  assert.equal(pedidos.length, 2);
  assert.deepEqual(textos(pedidos[1]!.messages.at(-1)!), ["Pasillo principal", "¿Creaste el reporte?"]);
});

test("si el agente se demora y nadie escribe más, avisa una vez y retoma lo dicho en el próximo mensaje", async () => {
  const { puente, recibir, enviados, pedidos } = agenteGuionado(["timeout", { partes: [] }, { partes: texto("Listo") }]);
  await recibir("Pasillo principal");
  await puente.terminar();
  assert.deepEqual(enviados, [TEXTOS.tiempo]);

  // Respuesta vacía: otro aviso, porque es la respuesta a un mensaje nuevo, no uno que salta solo.
  await recibir("hola?");
  await puente.terminar();
  assert.deepEqual(enviados, [TEXTOS.tiempo, TEXTOS.sinRespuesta]);

  await recibir("¿creaste el reporte?");
  await puente.terminar();
  assert.deepEqual(enviados.at(-1), "Listo");
  assert.deepEqual(textos(pedidos[2]!.messages.at(-1)!), ["Pasillo principal", "hola?", "¿creaste el reporte?"]);
  // Sin mensajes nuevos no sale nada más.
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(enviados.length, 3);
});

test("si el agente demora, repite escribiendo y avisa una sola vez que lo está revisando", async () => {
  const escribiendo: boolean[] = [];
  const enviados: string[] = [];
  const puente = crearPuente({
    empresa_id: andes.token.empresa_id,
    buscar,
    supabase: supabaseFalso().supabase,
    agenteUrl: "http://agente",
    esperaMs: 5,
    latidoMs: 20,
    avisoMs: 30,
    enviar: async (_t, texto) => void enviados.push(texto),
    escribiendo: async (_t, activo) => void escribiendo.push(activo),
    pedir: async () => {
      await new Promise((r) => setTimeout(r, 110));
      return new Response(`data: ${JSON.stringify({ type: "text-delta", id: "1", delta: "Listo" })}\n\ndata: ${JSON.stringify({ type: "text-end", id: "1" })}\n\ndata: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  await puente.recibir({ telefono: PEDRO, texto: "Pasillo principal", foto: null, otro: null });
  await puente.terminar();
  assert.ok(escribiendo.filter(Boolean).length >= 3, `escribiendo se repite (${escribiendo.length})`);
  assert.deepEqual(enviados, [TEXTOS.revisando, "Listo"]);
});

test("aWhatsApp deja listas, enlaces y código legibles en WhatsApp", () => {
  assert.equal(
    aWhatsApp("## Plan\n* **Hoy**: sellar\n- Mañana: `revisar`\nVer [plano](https://ejemplo.cl/p)"),
    "Plan\n• *Hoy*: sellar\n• Mañana: revisar\nVer plano: https://ejemplo.cl/p",
  );
});

test("una respuesta muy larga corta el texto del agente, no el resumen del hallazgo", async () => {
  const largo = modeloCon(
    [{ herramienta: "buscar_recintos", entrada: { texto: "204 bano", nivel: null } }],
    [{ herramienta: "proponer_hallazgo", entrada: PROPUESTA }],
    "a".repeat(5000),
  );
  const { puente, recibir, enviados } = armar(largo);
  await recibir({ texto: "Filtración en el baño del 204", foto: foto() });
  await puente.terminar();
  const [r] = enviados;
  assert.ok(r!.texto.length <= 3500, `largo ${r!.texto.length}`);
  assert.match(r!.texto, /Prioridad: Amarillo/);
  assert.match(r!.texto, /jefa de obra la apruebe/);
});

test("si Supabase falla al abrir la sesión, no culpa a la cuenta y retoma lo dicho después", async () => {
  let cae = true;
  const pedidos: { messages: MensajeChat[] }[] = [];
  const enviados: string[] = [];
  const base = supabaseFalso().supabase;
  const puente = crearPuente({
    empresa_id: andes.token.empresa_id,
    buscar,
    supabase: { ...base, sesion: async (c) => (cae ? Promise.reject(new Error("fetch failed")) : base.sesion(c)) },
    agenteUrl: "http://agente",
    esperaMs: 5,
    enviar: async (_t, texto) => void enviados.push(texto),
    pedir: async (_u, init) => {
      pedidos.push(JSON.parse(String(init.body)));
      return new Response(`data: ${JSON.stringify({ type: "text-delta", id: "1", delta: "Ok" })}\n\ndata: ${JSON.stringify({ type: "text-end", id: "1" })}\n\ndata: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  await puente.recibir({ telefono: PEDRO, texto: "Pasillo principal", foto: null, otro: null });
  await puente.terminar();
  assert.deepEqual(enviados, [TEXTOS.falla]);
  cae = false;
  await puente.recibir({ telefono: PEDRO, texto: "¿lo anotaste?", foto: null, otro: null });
  await puente.terminar();
  assert.deepEqual(textos(pedidos[0]!.messages.at(-1)!), ["Pasillo principal", "¿lo anotaste?"]);
});

test("una foto que no se pudo bajar se pide de nuevo y la frase igual pasa", async () => {
  const { puente, recibir, enviados, pedidos } = armar(modeloCon("¿En qué piso?"));
  await recibir({ texto: "Filtración en el baño", fotoFallida: true });
  await puente.terminar();
  assert.equal(enviados[0]!.texto, TEXTOS.fotoNoLlego);
  assert.equal(pedidos.length, 1);
});

test("«nuevo» mientras el agente piensa sí empieza de cero", async () => {
  const { puente, recibir, enviados, pedidos } = agenteGuionado([{ partes: texto("Anotado"), lento: 60 }, { partes: texto("Cuéntame") }]);
  await recibir("Pasillo principal");
  await new Promise((r) => setTimeout(r, 30));
  await recibir("nuevo");
  await puente.terminar();
  await recibir("Filtración en el 204");
  await puente.terminar();
  assert.deepEqual(enviados, [TEXTOS.nuevo, "Anotado", "Cuéntame"]);
  assert.equal(pedidos[1]!.messages.length, 1, "la conversación anterior no vuelve");
});

test("si la jefa se cambia de obra por WhatsApp, los mensajes siguientes van a esa obra", async () => {
  const OTRA = "aaaaaaaa-0000-4000-8000-000000000903";
  await pg.exec(`insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('${OTRA}', '${jefa.token.empresa_id}', 'Torre Norte', 'aaaaaaaa-0000-4000-8000-000000000003') on conflict do nothing`);
  const CARLA = "56922222222";
  const pedidos: { obra_id: string }[] = [];
  const enviados: string[] = [];
  const app = crearApp({
    base,
    modelo: modeloCon([{ herramienta: "cambiar_obra", entrada: { nombre: "Torre Norte" } }], "Listo, seguimos en Torre Norte.", "En Torre Norte no hay nada por aprobar."),
    autorizar: async () => jefa.token,
  });
  const { supabase } = supabaseFalso();
  const puente = crearPuente({
    empresa_id: jefa.token.empresa_id,
    buscar: (t) => (t === CARLA ? { telefono: CARLA, correo: "carla@andes-sur.example", obra_id: null } : undefined),
    supabase: { ...supabase, sesion: async () => ({ jwt: "jwt-de-carla", token: jefa.token }) },
    agenteUrl: "http://agente",
    esperaMs: 10,
    enviar: async (_t, texto) => void enviados.push(texto),
    pedir: async (url, init) => {
      pedidos.push(JSON.parse(String(init.body)));
      return app.request(new URL(url).pathname, init);
    },
  });
  await puente.recibir({ telefono: CARLA, texto: "Cámbiame a Torre Norte", foto: null, otro: null });
  // Espera la primera respuesta: si no, los dos mensajes van juntos en un solo turno.
  for (let i = 0; i < 200 && enviados.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
  await puente.recibir({ telefono: CARLA, texto: "¿Qué hay por aprobar?", foto: null, otro: null });
  await puente.terminar();

  assert.deepEqual(pedidos.map((p) => p.obra_id), [jefa.obra_id, OTRA]);
  assert.match(enviados[0]!, /Torre Norte/);
});
