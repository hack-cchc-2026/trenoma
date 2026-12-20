import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { beforeEach, test } from "node:test";
import { ErrorSesion } from "@trenoma/login";
// La app real del agente, con Postgres en memoria (esquema, RLS y seed) y un modelo simulado.
import { crearApp } from "../../agente/src/app.ts";
import { andes, crearBase, modeloCon } from "../../agente/test/apoyo.ts";
import { leerContactos } from "../src/contactos.ts";
import { crearHttp } from "../src/http.ts";
import { crearKapso, firmaValida, leerNumerosKapso } from "../src/kapso.ts";
import { crearNumeros } from "../src/numeros.ts";
import { crearPuente, TEXTOS } from "../src/puente.ts";
import type { Sesion, Supabase } from "../src/supabase.ts";

const { pg, base } = await crearBase();
const PEDRO = "56911111111";
const JWT = "jwt-de-pedro";
const SECRETO = "secreto-de-prueba";
const ID_ANDES = "111111111111111";
const ID_BIOBIO = "222222222222222";
const FOTO_URL = "https://api.kapso.ai/media/foto-1";
const contactos = leerContactos(`${PEDRO}=pedro@andes-sur.example`);

beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo cascade; update public.obra set agente_pausado = false where agente_pausado;");
});

const reporteCompleto = () =>
  modeloCon(
    [{ herramienta: "buscar_recintos", entrada: { texto: "204 bano", nivel: null } }],
    [{ herramienta: "ver_cuadrillas", entrada: { especialidad: "sanitaria" } }],
    [
      {
        herramienta: "proponer_hallazgo",
        entrada: {
          frase: "Filtración en el baño del 204",
          foto: 1,
          tipo: "Filtración",
          codigo_recinto: "D-204-B",
          codigo_partida: "3.2.1",
          prioridad: "amarillo",
          solucion: "Reponer la impermeabilización del baño",
          cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000302",
          trabajador_id: "aaaaaaaa-0000-4000-8000-000000000403",
        },
      },
    ],
    "Propuse reparar la filtración del baño del 204.",
  );

function supabaseFalso() {
  const fotos: string[] = [];
  const sesion: Sesion = { jwt: JWT, token: andes.token };
  const s: Supabase = {
    async usuarios() {
      return [];
    },
    async sesion(correo) {
      if (correo !== "pedro@andes-sur.example") throw new Error("sin cuenta");
      return sesion;
    },
    async obraPorDefecto() {
      return andes.obra_id;
    },
    async subirFoto(_s, obra_id) {
      const ruta = `${andes.token.empresa_id}/${obra_id}/0f0e0d0c-0000-4000-8000-00000000000${fotos.length + 1}.jpg`;
      fotos.push(ruta);
      return ruta;
    },
  };
  return { supabase: s, fotos };
}

/** Kapso con dos números (uno por empresa), el agente real y la API de Kapso simulada. */
function armar(modelo = reporteCompleto(), opciones: { demoraFoto?: number; fotoFalla?: boolean } = {}) {
  const app = crearApp({
    base,
    modelo,
    autorizar: async (authorization, roles) => {
      if (authorization !== `Bearer ${JWT}`) throw new ErrorSesion("sin_sesion", "Inicia sesión");
      if (!roles.includes(andes.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return andes.token;
    },
  });
  const { supabase, fotos } = supabaseFalso();
  const kapsoLlamadas: { url: string; headers: Record<string, string>; cuerpo: Record<string, unknown> | null }[] = [];
  const pedirKapso = async (url: string, init: RequestInit) => {
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    if (init.body instanceof FormData) {
      kapsoLlamadas.push({ url, headers, cuerpo: { subida: (init.body.get("file") as Blob).type } });
      return Response.json({ id: "media-1" });
    }
    kapsoLlamadas.push({ url, headers, cuerpo: init.body ? JSON.parse(String(init.body)) : null });
    if (url === FOTO_URL && opciones.demoraFoto) await new Promise((r) => setTimeout(r, opciones.demoraFoto));
    if (url === FOTO_URL && opciones.fotoFalla) return new Response("no", { status: 500 });
    // Pedro escribió hace poco: el plazo de 24 horas está abierto.
    if (url.includes("/conversations?")) return Response.json({ data: [{ kapso: { last_inbound_at: new Date().toISOString() } }] });
    if (url === FOTO_URL) return new Response(Buffer.from("foto-de-prueba"), { headers: { "Content-Type": "image/jpeg" } });
    return Response.json({ messages: [{ id: "wamid.salida" }] });
  };
  const kapso = crearKapso({
    apiKey: "llave-kapso",
    secreto: SECRETO,
    numeros: leerNumerosKapso(`${ID_ANDES}=${andes.token.empresa_id}/56900000001, ${ID_BIOBIO}=bbbbbbbb-0000-4000-8000-000000000001`),
    pedir: pedirKapso,
    log: () => {},
    crearReceptor: (empresa_id, salida) =>
      crearPuente({
        empresa_id,
        buscar: (t) => contactos.get(t),
        supabase,
        agenteUrl: "http://agente",
        esperaMs: 10,
        enviar: salida.enviar,
        escribiendo: salida.escribiendo,
        pedir: async (url, init) => app.request(new URL(url).pathname, init),
      }),
  });
  const http = crearHttp({
    autorizar: async () => andes.token,
    supabase,
    numeros: crearNumeros(`/tmp/numeros-kapso-${process.pid}-${Math.random()}.json`),
    fijos: contactos,
    conexiones: {
      estado: () => ({ estado: "sin_vincular", numero: null, qr: null, aviso: null }),
      vincular: () => assert.fail("no usa QR"),
      desvincular: async () => assert.fail("no usa QR"),
      enviar: async () => assert.fail("no usa QR"),
    },
    secreto: "clave-interna",
    kapso,
  });
  const enviados = () => kapsoLlamadas.filter((l) => (l.cuerpo as { type?: string } | null)?.type === "text");
  return { kapso, http, kapsoLlamadas, enviados, fotos };
}

const firmar = (cuerpo: string) => createHmac("sha256", SECRETO).update(cuerpo).digest("hex");
function webhook(http: ReturnType<typeof armar>["http"], carga: object, opciones: { firma?: string; idem?: string; evento?: string } = {}) {
  const cuerpo = JSON.stringify(carga);
  return http.request("/api/whatsapp/kapso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-Event": opciones.evento ?? "whatsapp.message.received",
      "X-Webhook-Signature": opciones.firma ?? firmar(cuerpo),
      "X-Idempotency-Key": opciones.idem ?? crypto.randomUUID(),
    },
    body: cuerpo,
  });
}
const recibido = (mensaje: object, phone_number_id = ID_ANDES) => ({
  message: { id: `wamid.${crypto.randomUUID()}`, timestamp: "1730092800", from: PEDRO, ...mensaje, kapso: { direction: "inbound", ...(mensaje as { kapso?: object }).kapso } },
  conversation: { id: "conv_1", phone_number: PEDRO, phone_number_id },
  is_new_conversation: true,
  phone_number_id,
});
const conFoto = (caption: string) =>
  recibido({
    type: "image",
    image: { caption },
    kapso: { has_media: true, media_url: FOTO_URL, media_data: { url: FOTO_URL, content_type: "image/jpeg", byte_size: 14 }, message_type_data: { caption } },
  });

test("KAPSO_NUMEROS se lee como phone_number_id=empresa_id[/número]", () => {
  assert.deepEqual(leerNumerosKapso("123=emp-a/+56 9 1111 2222, 456=emp-b, malo"), [
    { id: "123", empresa_id: "emp-a", numero: "56911112222" },
    { id: "456", empresa_id: "emp-b", numero: null },
  ]);
  assert.ok(firmaValida("{}", createHmac("sha256", "s").update("{}").digest("hex"), "s"));
  assert.ok(!firmaValida("{}", "abc", "s"));
});

test("una foto con frase por Kapso termina en un hallazgo y la respuesta sale por la API oficial", async () => {
  const { kapso, http, kapsoLlamadas, enviados, fotos } = armar();
  const res = await webhook(http, conFoto("Filtración en el baño del 204"));
  assert.equal(res.status, 200);
  await kapso.terminar();

  // La foto se baja de Kapso con la llave y se guarda en Storage como en la app.
  assert.deepEqual(kapsoLlamadas[0], { url: FOTO_URL, headers: { "X-API-Key": "llave-kapso" }, cuerpo: null });
  const [h, ...otros] = (await pg.query<Record<string, unknown>>("select * from public.hallazgo")).rows;
  assert.equal(otros.length, 0);
  assert.equal(h!.estado, "propuesto");
  assert.equal(h!.foto_url, fotos[0]);

  // Una sola respuesta, al número de Pedro, por el número de la empresa.
  const [salida, ...mas] = enviados();
  assert.equal(mas.length, 0);
  assert.equal(salida!.url, `https://api.kapso.ai/meta/whatsapp/v24.0/${ID_ANDES}/messages`);
  assert.equal(salida!.headers["X-API-Key"], "llave-kapso");
  const cuerpo = salida!.cuerpo as { messaging_product: string; to: string; text: { body: string } };
  assert.equal(cuerpo.messaging_product, "whatsapp");
  assert.equal(cuerpo.to, PEDRO);
  assert.match(cuerpo.text.body, /H-001 · Filtración/);
  assert.match(cuerpo.text.body, /Cuadrilla Sanitaria 1 · M\. Rojas/);
  // Mientras pensaba, marcó leído con "escribiendo…".
  assert.ok(kapsoLlamadas.some((l) => (l.cuerpo as { typing_indicator?: unknown } | null)?.typing_indicator));
});

test("foto lenta y frase aparte por Kapso salen en un solo turno, con la foto", async () => {
  const { kapso, http, enviados, fotos } = armar(reporteCompleto(), { demoraFoto: 80 });
  await webhook(http, conFoto(""));
  await webhook(http, recibido({ type: "text", text: { body: "Filtración en el baño del 204" } }));
  await kapso.terminar();
  assert.equal(fotos.length, 1, "la foto llegó al hallazgo");
  assert.equal(enviados().length, 1, "una sola respuesta");
  assert.equal((await pg.query("select 1 from public.hallazgo")).rows.length, 1);
});

test("la llave de Kapso no viaja a una foto de otro dominio", async () => {
  const { kapso, http, kapsoLlamadas } = armar(modeloCon("¿Dónde?"));
  const externa = "https://almacen.example/foto-1";
  await webhook(http, recibido({ type: "image", image: { caption: "grieta" }, kapso: { media_url: externa, media_data: { url: externa, content_type: "image/jpeg", byte_size: 14 } } }));
  await kapso.terminar();
  const pedido = kapsoLlamadas.find((l) => l.url === externa);
  assert.ok(pedido, "se pidió la foto");
  assert.equal(pedido!.headers["X-API-Key"], undefined);
});

test("sin firma válida no entra nada, y una entrega repetida se atiende una sola vez", async () => {
  const { kapso, http, enviados } = armar(modeloCon("¿En qué piso?"));
  const malo = await webhook(http, recibido({ type: "text", text: { body: "filtración" } }), { firma: "0".repeat(64) });
  assert.equal(malo.status, 401);

  const carga = recibido({ type: "text", text: { body: "filtración" } });
  assert.equal((await webhook(http, carga, { idem: "entrega-1" })).status, 200);
  assert.equal((await webhook(http, carga, { idem: "entrega-1" })).status, 200);
  assert.equal((await webhook(http, carga, { idem: "entrega-2" })).status, 200); // mismo wamid, reintento con otra llave
  await kapso.terminar();
  assert.deepEqual(enviados().map((e) => (e.cuerpo as { text: { body: string } }).text.body), ["¿En qué piso?"]);
});

test("el número de otra empresa no atiende a Pedro, y estados o audios no llegan al agente", async () => {
  const { kapso, http, enviados } = armar();
  await webhook(http, conFoto("Filtración en el baño del 204"), {});
  // Pedro escribe al número de Biobío: su sesión es de Andes Sur, así que no pasa.
  await webhook(http, recibido({ type: "text", text: { body: "hola agente" } }, ID_BIOBIO));
  await webhook(http, recibido({ type: "text", text: { body: "otra cosa" } }), { evento: "whatsapp.message.delivered" });
  await kapso.terminar();
  const porNumero = (id: string) => enviados().filter((e) => e.url.includes(`/${id}/`)).map((e) => (e.cuerpo as { text: { body: string } }).text.body);
  assert.equal(porNumero(ID_ANDES).length, 1);
  assert.deepEqual(porNumero(ID_BIOBIO), [TEXTOS.noRegistrado]);

  const { kapso: k2, http: h2, enviados: e2 } = armar();
  await webhook(h2, recibido({ type: "audio", kapso: { has_media: true } }));
  await k2.terminar();
  assert.deepEqual(e2().map((e) => (e.cuerpo as { text: { body: string } }).text.body), [TEXTOS.soloTextoYFotos]);
});

test("en Ajustes, la empresa con Kapso sale conectada con su número y no ofrece QR", async () => {
  const { http } = armar();
  const v = await (await http.request("/api/whatsapp/vinculo", { headers: { Authorization: "Bearer x" } })).json();
  assert.deepEqual(v, { estado: "conectado", numero: "56900000001", qr: null, aviso: null });
  const desvincular = await http.request("/api/whatsapp/vinculo", { method: "DELETE", headers: { Authorization: "Bearer x" } });
  assert.equal(desvincular.status, 409);
});

test("los avisos del agente de fondo salen por Kapso en la empresa que lo usa", async () => {
  const { http, enviados } = armar();
  const res = await http.request("/interno/enviar", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer clave-interna" },
    body: JSON.stringify({ empresa_id: andes.token.empresa_id, telefono: PEDRO, texto: "Te asigné el H-014" }),
  });
  assert.deepEqual(await res.json(), { estado: "enviado" });
  const [salida] = enviados();
  assert.equal(salida!.url, `https://api.kapso.ai/meta/whatsapp/v24.0/${ID_ANDES}/messages`);
  assert.equal((salida!.cuerpo as { text: { body: string } }).text.body, "Te asigné el H-014");
});

test("el plano que pide el agente sale por Kapso como imagen con su pie", async () => {
  const { http, kapsoLlamadas } = armar();
  const res = await http.request("/interno/enviar", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer clave-interna" },
    body: JSON.stringify({
      empresa_id: andes.token.empresa_id,
      telefono: PEDRO,
      texto: "Plano de D-101-B1 · Baño 1, Piso 1",
      imagen: { tipo: "image/png", datos: Buffer.from("png").toString("base64") },
    }),
  });
  assert.deepEqual(await res.json(), { estado: "enviado" });
  const subida = kapsoLlamadas.find((l) => l.url.endsWith(`/${ID_ANDES}/media`));
  assert.deepEqual(subida?.cuerpo, { subida: "image/png" });
  assert.equal(subida?.headers["X-API-Key"], "llave-kapso");
  const imagen = kapsoLlamadas.find((l) => (l.cuerpo as { type?: string } | null)?.type === "image");
  assert.equal(imagen!.url, `https://api.kapso.ai/meta/whatsapp/v24.0/${ID_ANDES}/messages`);
  assert.deepEqual((imagen!.cuerpo as { to: string; image: object }).image, { id: "media-1", caption: "Plano de D-101-B1 · Baño 1, Piso 1" });
  assert.equal((imagen!.cuerpo as { to: string }).to, PEDRO);
});
