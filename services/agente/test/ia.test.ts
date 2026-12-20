import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { ConfigIA, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { generateText } from "ai";
import { crearApp } from "../src/app.ts";
import type { Alcance } from "../src/base.ts";
import { configDelEnv, crearModelo, crearServicioIA, normalizarUrl, type Configuracion } from "../src/ia.ts";
import { andes, biobio, crearBase, dice, jefa, jefaBiobio, modeloCon } from "./apoyo.ts";

const SECRETA = "sk-prueba-no-es-real-123";
const archivoNuevo = () => join(mkdtempSync(join(tmpdir(), "ia-")), "sub", "ia.json");
const carla = { id: jefa.token.sub, nombre: jefa.token.nombre };

/** Servicio falso con la API de chat de OpenAI. Guarda las cabeceras de cada pedido. */
async function servidorOpenAI({ llave = null as string | null, herramientas = true } = {}) {
  const pedidos: { ruta: string; headers: IncomingHttpHeaders }[] = [];
  const server = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d));
    req.on("end", () => {
      pedidos.push({ ruta: req.url ?? "", headers: req.headers });
      const json = (status: number, dato: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(dato));
      };
      if (llave && req.headers.authorization !== `Bearer ${llave}`) return json(401, { error: { message: "Incorrect API key" } });
      if (req.url === "/v1/models") return json(200, { object: "list", data: [{ id: "qwen3-vl:8b" }, { id: "llama3.2" }] });
      if (req.url !== "/v1/chat/completions") return json(404, { error: { message: "no existe" } });
      const conTools = herramientas && Boolean(JSON.parse(cuerpo).tools);
      const message = conTools
        ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "marcar", arguments: '{"palabra":"ok"}' } }] }
        : { role: "assistant", content: "listo" };
      json(200, {
        id: "x",
        object: "chat.completion",
        created: 1,
        model: "m",
        choices: [{ index: 0, message, finish_reason: conTools ? "tool_calls" : "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  after(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, pedidos };
}

test("el .env elige el proveedor: IA_PROVEEDOR, o gateway con MODELO_IA, u openai con IA_MODELO", () => {
  assert.deepEqual(configDelEnv({ MODELO_IA: "openai/gpt-4.1-mini", AI_GATEWAY_API_KEY: "k", IA_URL: "https://a.example/v1", IA_MODELO: "x" }), {
    proveedor: "gateway",
    url: null,
    modelo: "openai/gpt-4.1-mini",
    llave: "k",
  });
  assert.deepEqual(configDelEnv({ MODELO_IA: "", IA_URL: "https://a.example/v1/", IA_MODELO: "m" }), {
    proveedor: "openai",
    url: "https://a.example/v1",
    modelo: "m",
    llave: null,
  });
  assert.deepEqual(
    configDelEnv({ IA_PROVEEDOR: "openai", IA_URL: "https://api.groq.com/openai/v1/", IA_MODELO: "m", IA_API_KEY: "k", MODELO_IA: "otro" }),
    { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m", llave: "k" },
  );
  assert.equal(configDelEnv({ IA_PROVEEDOR: "openai", IA_MODELO: "m" }), null, "openai sin URL");
  assert.equal(configDelEnv({}), null);
  assert.equal(configDelEnv({ IA_PROVEEDOR: "ollama", OLLAMA_MODELO: "m" }), null, "el modelo local ya no es una opción");
  assert.equal(normalizarUrl("gateway", "https://x"), null);
});

test("la llave se guarda en el servidor y nunca sale; el archivo queda solo para el dueño", async () => {
  const archivo = archivoNuevo();
  const ia = crearServicioIA({ archivo, env: {}, ahora: () => new Date("2026-12-19T05:00:00Z") });
  assert.equal((await ia.ver("e-1")).origen, "sin_configurar");
  assert.equal(await ia.modeloPara("e-1"), null);

  const guardada = await ia.guardar("e-1", { proveedor: "openai", url: "https://api.groq.com/openai/v1/", modelo: "m", llave: SECRETA }, carla);
  ConfigIA.parse(guardada);
  assert.equal(guardada.tiene_llave, true);
  assert.equal(guardada.url, "https://api.groq.com/openai/v1");
  assert.deepEqual(guardada.actualizado_por, carla);
  assert.equal(JSON.stringify(guardada).includes(SECRETA), false);
  assert.equal(JSON.stringify(await ia.ver("e-1")).includes(SECRETA), false);

  assert.ok(readFileSync(archivo, "utf8").includes(SECRETA));
  // Windows no tiene estos permisos; el servicio corre en un contenedor Linux.
  if (process.platform !== "win32") assert.equal(statSync(archivo).mode & 0o077, 0, "nadie más que el dueño lee el archivo");
  // Otro proceso lee lo mismo.
  assert.equal((await crearServicioIA({ archivo, env: {} }).ver("e-1")).modelo, "m");
});

test("sin llave nueva se mantiene la guardada, salvo que cambien el proveedor o la URL", async () => {
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: {} });
  await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "m", llave: SECRETA }, carla);
  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "otro" }, carla)).tiene_llave, true);
  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "otro", llave: "" }, carla)).tiene_llave, true);
  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://malo.example/v1", modelo: "otro" }, carla)).tiene_llave, false);

  await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "m", llave: SECRETA }, carla);
  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "m", borrar_llave: true }, carla)).tiene_llave, false);
});

test("cada empresa tiene su configuración y el .env es el valor por defecto", async () => {
  const env = { IA_URL: "https://defecto.example/v1", IA_MODELO: "por-defecto" };
  const creados: Configuracion[] = [];
  const ia = crearServicioIA({ archivo: archivoNuevo(), env, crear: (c) => (creados.push(c), crearModelo(c)) });

  await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "m", llave: SECRETA }, carla);
  assert.equal((await ia.ver("e-2")).origen, "env");
  assert.equal((await ia.ver("e-2")).modelo, "por-defecto");

  await ia.modeloPara("e-2");
  assert.deepEqual(creados.at(-1), { proveedor: "openai", url: "https://defecto.example/v1", modelo: "por-defecto", llave: null });
  await ia.modeloPara("e-1");
  assert.equal(creados.at(-1)?.llave, SECRETA);

  const vuelta = await ia.restaurar("e-1");
  assert.equal(vuelta.origen, "env");
  assert.equal(vuelta.modelo, "por-defecto");
});

test("lo guardado con un proveedor que ya no existe vuelve al valor por defecto", async () => {
  const archivo = archivoNuevo();
  mkdirSync(dirname(archivo), { recursive: true });
  const vieja = { proveedor: "ollama", url: "http://localhost:11434", modelo: "m", llave: null, actualizado_por: carla, actualizado_en: "2026-12-19T05:00:00Z" };
  writeFileSync(archivo, JSON.stringify({ "e-1": vieja }));
  const ia = crearServicioIA({ archivo, env: {} });
  assert.equal(ConfigIA.parse(await ia.ver("e-1")).origen, "sin_configurar");
  assert.equal(await ia.modeloPara("e-1"), null);
});

test("un archivo dañado se aparta y Ajustes sigue sirviendo para elegir el modelo de nuevo", async () => {
  const archivo = archivoNuevo();
  mkdirSync(dirname(archivo), { recursive: true });
  writeFileSync(archivo, '{"e-1": {"proveedor": "openai", ');
  const ia = crearServicioIA({ archivo, env: {} });
  assert.equal(ConfigIA.parse(await ia.ver("e-1")).origen, "sin_configurar");
  assert.equal(await ia.modeloPara("e-1"), null);
  await ia.guardar("e-1", { proveedor: "openai", url: "https://ia.example/v1", modelo: "m", llave: SECRETA }, carla);
  assert.equal(ConfigIA.parse(await crearServicioIA({ archivo, env: {} }).ver("e-1")).modelo, "m");
  assert.ok(readdirSync(dirname(archivo)).some((f) => f.startsWith("ia.json.danado-")), "el dañado queda para revisarlo");
});

test("la llave del .env sirve solo para su mismo servicio", async () => {
  const env = { IA_PROVEEDOR: "openai", IA_URL: "https://a.example/v1", IA_MODELO: "m", IA_API_KEY: SECRETA };
  const creados: Configuracion[] = [];
  const ia = crearServicioIA({ archivo: archivoNuevo(), env, crear: (c) => (creados.push(c), crearModelo(c)) });

  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1/", modelo: "otro" }, carla)).tiene_llave, true);
  await ia.modeloPara("e-1");
  assert.equal(creados.at(-1)?.llave, SECRETA);

  assert.equal((await ia.guardar("e-1", { proveedor: "openai", url: "https://malo.example/v1", modelo: "otro" }, carla)).tiene_llave, false);
  await ia.modeloPara("e-1");
  assert.equal(creados.at(-1)?.llave, null);
});

test("probar: lista los modelos, responde y usa herramientas, con la llave en la cabecera", async () => {
  const falso = await servidorOpenAI({ llave: SECRETA });
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: {} });

  const bien = await ia.probar("e-1", { proveedor: "openai", url: `${falso.url}/v1`, modelo: "qwen3-vl:8b", llave: SECRETA });
  assert.equal(bien.ok, true, bien.mensaje);
  assert.equal(bien.herramientas, true);
  assert.deepEqual(bien.modelos, ["llama3.2", "qwen3-vl:8b"]);
  assert.ok(falso.pedidos.every((p) => p.headers.authorization === `Bearer ${SECRETA}`));

  const mala = await ia.probar("e-1", { proveedor: "openai", url: `${falso.url}/v1`, modelo: "m", llave: "otra" });
  assert.equal(mala.ok, false);
  assert.match(mala.mensaje, /rechazó la llave/);
  assert.equal(mala.mensaje.includes("otra"), false);
});

test("probar sin llave: no manda la cabecera y avisa si el modelo no usa herramientas", async () => {
  const falso = await servidorOpenAI({ herramientas: false });
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: {} });
  const r = await ia.probar("e-1", { proveedor: "openai", url: `${falso.url}/v1`, modelo: "llama3.2" });
  assert.equal(r.ok, false);
  assert.equal(r.herramientas, false);
  assert.match(r.mensaje, /tool calling/);
  assert.ok(falso.pedidos.length >= 2);
  assert.ok(falso.pedidos.every((p) => p.ruta.startsWith("/v1/") && p.headers.authorization === undefined));
});

test("con sitios permitidos, ni probar ni guardar ni el chat llaman a otra parte", async () => {
  const archivo = archivoNuevo();
  const env = { IA_SITIOS_PERMITIDOS: "api.groq.com, openrouter.ai", IA_MODELO: "m", IA_URL: "http://10.0.0.5:8000/v1" };
  // Guardada antes de poner la lista.
  await crearServicioIA({ archivo, env: {} }).guardar("e-1", { proveedor: "openai", url: "http://10.0.0.1:8000/v1", modelo: "m" }, { id: "u", nombre: "U" });
  const ia = crearServicioIA({ archivo, env });
  assert.equal(await ia.modeloPara("e-1"), null);
  for (const url of [
    "http://10.0.0.1:8000/v1",
    "http://api.groq.com/v1",
    "https://api.groq.com:8443/v1",
    "https://api.groq.com.otro.example/v1",
    "https://api.groq.com@10.0.0.1/v1",
  ]) {
    const entrada = { proveedor: "openai" as const, url, modelo: "m" };
    await assert.rejects(ia.probar("e-2", entrada), /solo acepta modelos/, url);
    await assert.rejects(ia.guardar("e-2", entrada, { id: "u", nombre: "U" }), /solo acepta modelos/, url);
  }
  await assert.rejects(ia.probar("e-2", { proveedor: "openai", url: "http://localhost:11434/v1", modelo: "m" }), /solo acepta modelos/);
  assert.equal((await ia.guardar("e-2", { proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m" }, { id: "u", nombre: "U" })).modelo, "m");
  // El del .env sigue sirviendo aunque sea interno.
  assert.ok(await ia.modeloPara("e-3"));
});

test("probar con un servicio apagado lo dice en palabras simples", async () => {
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: {} });
  const r = await ia.probar("e-1", { proveedor: "openai", url: "http://127.0.0.1:9/v1", modelo: "x" });
  assert.equal(r.ok, false);
  assert.match(r.mensaje, /No se pudo conectar/);
});

test("probar no manda la llave guardada a una URL nueva", async () => {
  const falso = await servidorOpenAI();
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: {} });
  await ia.guardar("e-1", { proveedor: "openai", url: "https://a.example/v1", modelo: "m", llave: SECRETA }, carla);
  await ia.probar("e-1", { proveedor: "openai", url: `${falso.url}/v1`, modelo: "m" });
  assert.ok(falso.pedidos.length > 0);
  assert.ok(falso.pedidos.every((p) => p.headers.authorization === undefined));
});

// Rutas

const { base } = await crearBase();
const appCon = (ia: ReturnType<typeof crearServicioIA>, quien: Alcance) =>
  crearApp({
    base,
    ia,
    autorizar: async (_, roles) => {
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return quien.token as Token;
    },
  });
const pedir = (ia: ReturnType<typeof crearServicioIA>, quien: Alcance, method: string, ruta: string, cuerpo?: unknown) =>
  appCon(ia, quien).request(ruta, {
    method,
    headers: { "content-type": "application/json" },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });

test("rutas: solo la jefa ve y cambia el modelo, cada una el de su empresa, y la llave no vuelve", async () => {
  const ia = crearServicioIA({ archivo: archivoNuevo(), env: { IA_URL: "https://defecto.example/v1", IA_MODELO: "por-defecto" } });
  const entrada = { proveedor: "openai", url: "https://a.example/v1", modelo: "m", llave: SECRETA };

  assert.equal((await pedir(ia, andes, "GET", "/api/agente/modelo")).status, 403);
  assert.equal((await pedir(ia, andes, "PUT", "/api/agente/modelo", entrada)).status, 403);

  const puesto = await pedir(ia, jefa, "PUT", "/api/agente/modelo", entrada);
  assert.equal(puesto.status, 200);
  const texto = await puesto.text();
  assert.equal(texto.includes(SECRETA), false);
  assert.equal(ConfigIA.parse(JSON.parse(texto)).origen, "pantalla");

  const otra = ConfigIA.parse(await (await pedir(ia, jefaBiobio, "GET", "/api/agente/modelo")).json());
  assert.equal(otra.origen, "env");
  assert.equal(otra.modelo, "por-defecto");

  const mala = await pedir(ia, jefa, "PUT", "/api/agente/modelo", { proveedor: "openai", modelo: "x" });
  assert.equal(mala.status, 400);
  assert.match(await mala.text(), /Falta la URL/);
  assert.equal((await pedir(ia, jefa, "PUT", "/api/agente/modelo", { ...entrada, empresa_id: biobio.token.empresa_id })).status, 400);

  const restaurada = ConfigIA.parse(await (await pedir(ia, jefa, "DELETE", "/api/agente/modelo")).json());
  assert.equal(restaurada.origen, "env");
});

test("el chat usa el modelo de la empresa de quien escribe", async () => {
  const usados: string[] = [];
  const ia = crearServicioIA({
    archivo: archivoNuevo(),
    env: {},
    crear: (c) => (usados.push(c.modelo), modeloCon("listo")),
  });
  const chat = (quien: Alcance) =>
    pedir(ia, quien, "POST", "/api/chat", { obra_id: quien.obra_id, messages: [dice("Hay una grieta en el pasillo")] });

  const sinModelo = await chat(andes);
  assert.equal(sinModelo.status, 409);
  assert.match(await sinModelo.text(), /Falta elegir el modelo/);

  await ia.guardar(andes.token.empresa_id, { proveedor: "openai", url: "https://a.example/v1", modelo: "de-andes" }, carla);
  const r = await chat(andes);
  assert.equal(r.status, 200);
  await r.text();
  assert.deepEqual(usados, ["de-andes"]);
  assert.equal((await chat(biobio)).status, 409, "Biobío no usa el modelo de Andes");
});

test("a MiMo se le apaga el razonamiento, también al seguir un chat con herramientas; a los demás no se les agrega nada", async (t) => {
  const cuerpos: { url: string; llave: string | null; cuerpo: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL, opciones: RequestInit) => {
    cuerpos.push({ url: String(url), llave: new Headers(opciones.headers).get("authorization"), cuerpo: JSON.parse(String(opciones.body)) });
    return Response.json({ id: "1", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: "listo" }, finish_reason: "stop" }] });
  });
  const pedir = (url: string) =>
    generateText({
      model: crearModelo({ proveedor: "openai", url, modelo: "mimo-v2.6-flash", llave: SECRETA }),
      messages: [
        { role: "user", content: "¿Qué hay pendiente?" },
        { role: "assistant", content: [{ type: "tool-call", toolCallId: "a", toolName: "ver", input: {} }] },
        { role: "tool", content: [{ type: "tool-result", toolCallId: "a", toolName: "ver", output: { type: "json", value: [] } }] },
        { role: "user", content: "¿Y ayer?" },
      ],
    });

  assert.equal((await pedir("https://api.xiaomimimo.com/v1")).text, "listo");
  assert.equal(cuerpos[0]!.url, "https://api.xiaomimimo.com/v1/chat/completions");
  assert.equal(cuerpos[0]!.llave, `Bearer ${SECRETA}`);
  assert.deepEqual(cuerpos[0]!.cuerpo.thinking, { type: "disabled" });
  assert.equal(cuerpos[0]!.cuerpo.model, "mimo-v2.6-flash");

  await pedir("https://api.xiaomimimo.com.otro.example/v1");
  assert.equal("thinking" in cuerpos[1]!.cuerpo, false);
});
