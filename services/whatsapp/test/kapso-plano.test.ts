import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { INTERNO, ResultadoEnvio, type Plano, type Recinto } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
// El agente real (Postgres en memoria con esquema, RLS y seed, modelo simulado) con su agente de fondo y el dibujo del plano.
import { crearApp } from "../../agente/src/app.ts";
import { crearMotor } from "../../agente/src/vivo/motor.ts";
import { crearDibujarPlano } from "../../agente/src/vivo/plano.ts";
import { andes, crearBase, modeloCon } from "../../agente/test/apoyo.ts";
import { leerContactos } from "../src/contactos.ts";
import { crearHttp } from "../src/http.ts";
import { crearKapso, leerNumerosKapso } from "../src/kapso.ts";
import { crearNumeros } from "../src/numeros.ts";
import { crearPuente } from "../src/puente.ts";
import type { Supabase } from "../src/supabase.ts";

// «Mándale el plano del D-101-B a M. Rojas» por WhatsApp: Kapso → puente → agente → mandar_plano → puente → Kapso.
const { pg, base } = await crearBase();
const PEDRO = "56911111111";
const ROJAS = "56911110001";
const JWT = "jwt-de-pedro";
const SECRETO = "secreto-de-prueba";
const INTERNA = "clave-interna";
const ID_ANDES = "111111111111111";
await pg.exec(`update public.trabajador set telefono = '+56 9 1111 0001' where id = 'aaaaaaaa-0000-4000-8000-000000000403';`);

const rect = (codigo: string, nombre: string, x: number): Recinto => ({
  id: `rec-${codigo}`, codigo, nombre, nivel: 1, m2: 8, poligono: [{ x, y: 0 }, { x: x + 2, y: 0 }, { x: x + 2, y: 4 }, { x, y: 4 }],
});
const PLANO: Plano = {
  id: "plano-aromos", empresa_id: andes.token.empresa_id, obra_id: andes.obra_id, ancho: 6, largo: 4, validado: true, creado_en: "2026-12-19T12:00:00.000Z",
  niveles: [{ numero: 1, nombre: "Piso 1", cota: 0, altura: 2.4 }],
  recintos: [rect("D-101-E", "D-101 · Estar", 0), rect("D-101-B", "D-101 · Baño", 2), rect("D-102-B", "D-102 · Baño", 4)],
  capas: [],
};
const pedidosPlano: string[] = [];

test("«mándale el plano del D-101-B a M. Rojas» por Kapso deja la imagen del piso saliendo por Kapso a su celular", async () => {
  const llamadas: { url: string; cuerpo: Record<string, unknown> }[] = [];
  const pedirKapso = async (url: string, init: RequestInit) => {
    if (init.body instanceof FormData) {
      const archivo = init.body.get("file") as Blob;
      llamadas.push({ url, cuerpo: { subida: archivo.type, png: Buffer.from(await archivo.arrayBuffer()).subarray(1, 4).toString() } });
      return Response.json({ id: "media-plano" });
    }
    llamadas.push({ url, cuerpo: init.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("/conversations?")) return Response.json({ data: [{ kapso: { last_inbound_at: new Date().toISOString() } }] });
    return Response.json({ messages: [{ id: "wamid.salida" }] });
  };

  let http: ReturnType<typeof crearHttp>;
  const motor = crearMotor({
    base,
    respiroMs: 0,
    modeloPara: async () => null,
    // Como crearEnviar, pero hacia el puente de esta prueba.
    enviar: async (envio) => {
      const res = await http.request(INTERNO.enviar, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${INTERNA}` }, body: JSON.stringify(envio) });
      return ResultadoEnvio.parse(await res.json()).estado;
    },
    dibujarPlano: crearDibujarPlano(async (empresa_id, obra_id) => {
      pedidosPlano.push(empresa_id);
      return empresa_id === PLANO.empresa_id && obra_id === PLANO.obra_id ? PLANO : null;
    }),
  });
  const app = crearApp({
    base,
    motor,
    modelo: modeloCon(
      [{ herramienta: "mandar_plano", entrada: { para: "M. Rojas", codigo_recinto: "D-101-B", texto: null } }],
      "Listo, le mandé a M. Rojas el plano del D-101-B, en el piso 1.",
    ),
    autorizar: async (authorization, roles) => {
      if (authorization !== `Bearer ${JWT}`) throw new ErrorSesion("sin_sesion", "Inicia sesión");
      if (!roles.includes(andes.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return andes.token;
    },
  });
  const contactos = leerContactos(`${PEDRO}=pedro@andes-sur.example`);
  const supabase: Supabase = {
    usuarios: async () => [],
    sesion: async () => ({ jwt: JWT, token: andes.token }),
    obraPorDefecto: async () => andes.obra_id,
    subirFoto: async () => assert.fail("no hay foto"),
  };
  const kapso = crearKapso({
    apiKey: "llave-kapso",
    secreto: SECRETO,
    numeros: leerNumerosKapso(`${ID_ANDES}=${andes.token.empresa_id}`),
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
  http = crearHttp({
    autorizar: async () => andes.token,
    supabase,
    numeros: crearNumeros(`/tmp/numeros-kapso-plano-${process.pid}-${Math.random()}.json`),
    fijos: contactos,
    conexiones: {
      estado: () => ({ estado: "sin_vincular", numero: null, qr: null, aviso: null }),
      vincular: () => assert.fail("no usa QR"),
      desvincular: async () => assert.fail("no usa QR"),
      enviar: async () => assert.fail("no usa QR"),
    },
    secreto: INTERNA,
    kapso,
  });

  const cuerpo = JSON.stringify({
    message: { id: "wamid.pedido", from: PEDRO, type: "text", text: { body: "Mándale el plano del D-101-B a M. Rojas" }, kapso: { direction: "inbound" } },
    conversation: { phone_number: PEDRO },
    phone_number_id: ID_ANDES,
  });
  const res = await http.request("/api/whatsapp/kapso", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Event": "whatsapp.message.received", "X-Webhook-Signature": createHmac("sha256", SECRETO).update(cuerpo).digest("hex") },
    body: cuerpo,
  });
  assert.equal(res.status, 200);
  await kapso.terminar();

  // La imagen se subió al número de la empresa y salió a M. Rojas con su pie.
  const subida = llamadas.find((l) => l.url === `https://api.kapso.ai/meta/whatsapp/v24.0/${ID_ANDES}/media`);
  assert.deepEqual(subida?.cuerpo, { subida: "image/png", png: "PNG" });
  const imagen = llamadas.find((l) => l.cuerpo?.type === "image");
  assert.ok(imagen, JSON.stringify(llamadas.map((l) => l.url)));
  assert.equal(imagen!.cuerpo.to, ROJAS);
  assert.deepEqual(imagen!.cuerpo.image, { id: "media-plano", caption: "Pedro Soto te manda el plano de *D-101-B · Baño*, Piso 1." });
  // A Pedro le llega la respuesta del agente.
  const aPedro = llamadas.filter((l) => l.cuerpo?.type === "text" && l.cuerpo.to === PEDRO).map((l) => (l.cuerpo.text as { body: string }).body);
  assert.ok(aPedro.some((t) => t.includes("le mandé a M. Rojas el plano")), JSON.stringify(aPedro));
  // Solo se leyó el plano de la empresa de Pedro.
  assert.deepEqual([...new Set(pedidosPlano)], [andes.token.empresa_id]);
});
