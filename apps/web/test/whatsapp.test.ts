import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { EstadoWhatsApp } from "@trenoma/contracts";
import { celularLegible, enviarWhatsApp, ErrorWhatsApp, pedirWhatsApp, SIN_RED_WHATSAPP } from "../src/lib/whatsapp/api.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const pedido = { token: "jwt", base: "http://whatsapp:4004/" };
const responder = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const estado: EstadoWhatsApp = {
  conectado: true,
  numero_agente: "56900000000",
  mio: { usuario: { id: "u-1", nombre: "Pedro Soto" }, rol: "capataz", telefono: "56911111111", fijo: false, actualizado_por: null, actualizado_en: null },
  equipo: null,
};

test("el número se muestra como +56 9 XXXX XXXX", () => {
  assert.equal(celularLegible("56912345678"), "+56 9 1234 5678");
  assert.equal(celularLegible(null), "");
});

test("lee y guarda el WhatsApp con el token de la sesión", async () => {
  const pedidos: Request[] = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push(new Request(url, init));
    return responder(200, estado);
  };
  assert.deepEqual(await pedirWhatsApp(pedido), estado);
  assert.deepEqual(await enviarWhatsApp(pedido, { telefono: "+56 9 1111 1111" }), estado);
  assert.equal(pedidos[0]!.url, "http://whatsapp:4004/api/whatsapp");
  assert.equal(pedidos[1]!.method, "PUT");
  assert.equal(pedidos[1]!.headers.get("authorization"), "Bearer jwt");
  assert.deepEqual(await pedidos[1]!.json(), { telefono: "+56 9 1111 1111" });
});

test("los errores del puente llegan con su mensaje, y sin puente se dice qué revisar", async () => {
  globalThis.fetch = async () => responder(409, { error: { codigo: "estado_invalido", mensaje: "Ese número ya es de Carla Muñoz" } });
  await assert.rejects(enviarWhatsApp(pedido, { telefono: "56911111111" }), new ErrorWhatsApp("Ese número ya es de Carla Muñoz."));
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(pedirWhatsApp(pedido), new ErrorWhatsApp(SIN_RED_WHATSAPP));
});
