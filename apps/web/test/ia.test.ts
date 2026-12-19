import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { ConfigIA } from "@trenoma/contracts";
import { enviarConfigIA, ErrorIA, pedirConfigIA, probarConfigIA, SIN_RED_IA } from "../src/lib/ia/api.ts";
import { cambiarProveedor, entradaDe, formularioDe, mantieneLlave } from "../src/lib/ia/formulario.ts";
import { SECCIONES } from "../src/lib/secciones.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const pedido = { token: "jwt", base: "http://agente:4002/" };
const responder = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const config: ConfigIA = {
  proveedor: "openai",
  url: "https://api.groq.com/openai/v1",
  modelo: "llama-4-scout",
  tiene_llave: true,
  origen: "pantalla",
  actualizado_por: { id: "u-1", nombre: "Carla Muñoz" },
  actualizado_en: "2026-12-19T04:00:00Z",
};

test("Ajustes es de todos (WhatsApp), pero el modelo de IA es solo de la jefa de obra", async () => {
  const { API, Rol } = await import("@trenoma/contracts");
  assert.deepEqual(SECCIONES.find((s) => s.ruta === "/ajustes")?.roles, Rol.options);
  assert.deepEqual(API.guardarConfigIA.roles, ["jefa_obra"]);
});

test("el formulario arma la entrada del contrato: sin llave vacía y sin URL en gateway", () => {
  const f = formularioDe(config);
  assert.deepEqual(entradaDe(f), { entrada: { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "llama-4-scout" } });
  assert.deepEqual(entradaDe({ ...f, llave: "  sk-nueva " }), {
    entrada: { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "llama-4-scout", llave: "sk-nueva" },
  });
  assert.deepEqual(entradaDe({ proveedor: "gateway", url: "https://algo", modelo: "openai/gpt-4.1-mini", llave: "", borrarLlave: false }), {
    entrada: { proveedor: "gateway", modelo: "openai/gpt-4.1-mini" },
  });
  // Ollama no lleva llave aunque quede escrita de antes.
  assert.deepEqual(entradaDe({ proveedor: "ollama", url: "http://192.168.1.20:11434", modelo: "qwen3-vl:8b", llave: "x", borrarLlave: false }), {
    entrada: { proveedor: "ollama", url: "http://192.168.1.20:11434", modelo: "qwen3-vl:8b" },
  });
  assert.deepEqual(entradaDe({ ...f, modelo: " " }), { error: "Falta el modelo" });
  assert.ok("error" in entradaDe({ ...f, url: "ftp://x" }));
});

test("la llave guardada se mantiene solo con el mismo servicio", () => {
  const f = formularioDe(config);
  assert.equal(mantieneLlave(f, config), true);
  assert.equal(mantieneLlave({ ...f, url: "https://api.groq.com/openai/v1/" }, config), true);
  assert.equal(mantieneLlave({ ...f, url: "https://otro.example/v1" }, config), false);
  assert.equal(mantieneLlave({ ...f, borrarLlave: true }, config), false);
  const ollama = cambiarProveedor(f, "ollama", config);
  assert.deepEqual(ollama, { proveedor: "ollama", url: "http://localhost:11434", modelo: "", llave: "", borrarLlave: false });
  assert.deepEqual(cambiarProveedor(ollama, "openai", config), formularioDe(config), "volver al proveedor guardado recupera sus datos");
});

test("pide y guarda con el token, sin empresa_id, y la respuesta no trae llave", async () => {
  const pedidos: { url: string; method: string; auth: string; body: unknown }[] = [];
  globalThis.fetch = (async (u: string, init: RequestInit) => {
    pedidos.push({ url: u, method: init.method ?? "", auth: new Headers(init.headers).get("Authorization") ?? "", body: init.body ? JSON.parse(String(init.body)) : null });
    return responder(200, { ...config, llave: "sk-no-deberia" });
  }) as typeof fetch;

  const leida = await pedirConfigIA(pedido);
  assert.equal("llave" in leida, false);
  await enviarConfigIA(pedido, { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m", llave: "sk-nueva" });
  assert.deepEqual(
    pedidos.map(({ url, method, auth }) => [url, method, auth]),
    [
      ["http://agente:4002/api/agente/modelo", "GET", "Bearer jwt"],
      ["http://agente:4002/api/agente/modelo", "PUT", "Bearer jwt"],
    ],
  );
  assert.deepEqual(pedidos[1]!.body, { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m", llave: "sk-nueva" });
});

test("explica los errores del agente", async () => {
  globalThis.fetch = (async () => responder(403, { error: { codigo: "sin_permiso", mensaje: "x" } })) as typeof fetch;
  await assert.rejects(pedirConfigIA(pedido), (e: Error) => e instanceof ErrorIA && /jefa de obra/.test(e.message));

  globalThis.fetch = (async () => responder(400, { error: { codigo: "entrada_invalida", mensaje: "Falta la URL" } })) as typeof fetch;
  await assert.rejects(probarConfigIA(pedido, { proveedor: "openai", url: "https://x.example/v1", modelo: "m" }), { message: "Falta la URL." });

  globalThis.fetch = (async () => {
    throw new Error("sin red");
  }) as typeof fetch;
  await assert.rejects(pedirConfigIA(pedido), { message: SIN_RED_IA });
});
