import { DibujoCad, LIMITE_CAD_BYTES } from "@trenoma/contracts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { borrarDibujoCad, ErrorCadWeb, listarDibujosCad, revisarArchivoCad, subirDibujoCad, verDibujoCad } from "../src/lib/cad/api.ts";
import { largoEscalaCad, trazosADibujo } from "../src/lib/cad/dibujo.ts";

const ejemplo = DibujoCad.parse(JSON.parse(readFileSync(new URL("../src/ejemplos/dibujo-cad-ejemplo.json", import.meta.url), "utf8")));
const resumen = { ...ejemplo, capas: ejemplo.capas.map((c) => c.nombre) };

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
function responder(status: number, cuerpo: unknown) {
  const pedidos: { url: string; metodo: string; auth: string | null; cuerpo: unknown }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url, metodo: init?.method ?? "GET", auth: new Headers(init?.headers).get("Authorization"), cuerpo: init?.body });
    return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status });
  }) as typeof fetch;
  return pedidos;
}

test("el plano CAD de ejemplo cumple el contrato y trae sus capas", () => {
  assert.deepEqual(
    ejemplo.capas.map((c) => c.nombre),
    ["MUROS", "PUERTAS", "VENTANAS", "MOBILIARIO", "ELECTRICO", "TEXTOS", "COTAS", "EJES"],
  );
  assert.equal(ejemplo.capas.find((c) => c.nombre === "EJES")!.visible, false);
  assert.equal(ejemplo.en_metros, true);
});

test("listar, ver y borrar piden PLANO con el token y la obra, nunca la empresa", async () => {
  let pedidos = responder(200, [resumen]);
  assert.equal((await listarDibujosCad({ obraId: "obra 1", token: "jwt", base: "http://plano:4003/" }))[0]!.id, "cad-ejemplo");
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.url, p.auth]), [["GET", "http://plano:4003/api/plano/cad?obra_id=obra+1", "Bearer jwt"]]);

  pedidos = responder(200, ejemplo);
  assert.equal((await verDibujoCad({ obraId: "o", token: "jwt", base: "http://plano:4003", id: "a/b" })).capas.length, 8);
  assert.equal(pedidos[0]!.url, "http://plano:4003/api/plano/cad/a%2Fb?obra_id=o");

  pedidos = responder(200, resumen);
  await borrarDibujoCad({ obraId: "o", token: "jwt", base: "http://plano:4003", id: "x" });
  assert.equal(pedidos[0]!.metodo, "DELETE");
  assert.ok(!pedidos.some((p) => p.url.includes("empresa")));
});

test("subir reenvía el archivo y la obra en multipart", async () => {
  const pedidos = responder(200, resumen);
  const archivo = new File([new Uint8Array([48])], "planta.dxf");
  assert.equal((await subirDibujoCad({ obraId: "o-1", token: "jwt", base: "http://plano:4003", archivo })).nombre, "departamento-ejemplo.dxf");
  const form = pedidos[0]!.cuerpo as FormData;
  assert.equal(pedidos[0]!.metodo, "POST");
  assert.equal(form.get("obra_id"), "o-1");
  assert.equal((form.get("archivo") as File).name, "planta.dxf");
});

test("los errores del archivo llegan tal cual; los demás, con un mensaje de la app", async () => {
  responder(400, { error: { codigo: "entrada_invalida", mensaje: "Es un DXF binario. Guárdalo como DXF de texto." } });
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => e.message.startsWith("Es un DXF binario") && e.status === 400);
  responder(404, { error: { codigo: "no_existe", mensaje: "x" } });
  await assert.rejects(verDibujoCad({ obraId: "o", token: "t", base: "", id: "z" }), (e: ErrorCadWeb) => e.codigo === "no_existe" && /ya no está/.test(e.message));
  responder(200, [{ id: 1 }]);
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => e.codigo === "respuesta_invalida");
  globalThis.fetch = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => e.codigo === "red");
  // El 500 no llega como «respondió 500»: se dice qué probar.
  responder(500, { error: { codigo: "interno", mensaje: "RangeError" } });
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => e.codigo === "interno" && /no pudo procesar/.test(e.message));
  responder(500, "<html>caído</html>");
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => !/respondió/.test(e.message));
  // Toda llamada lleva tiempo máximo; si se cumple, se avisa claro.
  let conSenal = false;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    conSenal = init?.signal instanceof AbortSignal;
    throw new DOMException("tardó", "TimeoutError");
  }) as typeof fetch;
  await assert.rejects(listarDibujosCad({ obraId: "o", token: "t", base: "" }), (e: ErrorCadWeb) => e.codigo === "tiempo" && /tardó demasiado/.test(e.message));
  assert.ok(conSenal);
});

test("revisión en el navegador: extensión, vacío y tamaño", () => {
  assert.equal(revisarArchivoCad({ name: "Planta.DWG", size: 10 }, LIMITE_CAD_BYTES), null);
  assert.match(revisarArchivoCad({ name: "planta.pdf", size: 10 }, LIMITE_CAD_BYTES)!, /\.dwg o \.dxf/);
  assert.match(revisarArchivoCad({ name: "a.dxf", size: 0 }, LIMITE_CAD_BYTES)!, /vacío/);
  assert.match(revisarArchivoCad({ name: "a.dxf", size: LIMITE_CAD_BYTES + 1 }, LIMITE_CAD_BYTES)!, /15 MB/);
});

test("trazos en un solo path y barra de escala redonda", () => {
  assert.equal(trazosADibujo([[0, 0, 1, 1], [2], [3, 3, 4, 4, 5, 5]]), "M0 0 1 1M3 3 4 4 5 5");
  assert.deepEqual(largoEscalaCad(40), { metros: 2, px: 80, texto: "2 m" });
  assert.deepEqual(largoEscalaCad(1000), { metros: 0.1, px: 100, texto: "10 cm" });
  assert.equal(largoEscalaCad(0.01)!.texto, "10 km");
  assert.equal(largoEscalaCad(0), null);
});
