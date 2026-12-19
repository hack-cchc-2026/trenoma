import assert from "node:assert/strict";
import { test } from "node:test";
import { API, ZonaMarcada } from "@trenoma/contracts";
import { plano } from "@trenoma/contracts/ejemplos";
import { fotoAntesDe } from "../src/lib/chat/mensajes.ts";
import { respuestaEjemplo } from "../src/lib/chat/ejemplo.ts";
import { etiquetaZona, pideZona, zonaDeRecinto } from "../src/lib/chat/zona.ts";

const bano = plano.recintos.find((r) => r.codigo === "D-204-B")!;

test("el recinto tocado pasa a zona, con su código y nombre sin repetir", () => {
  const zona = ZonaMarcada.parse(zonaDeRecinto(bano));
  assert.deepEqual(Object.keys(zona).sort(), ["codigo", "nivel", "nombre", "recinto_id"]);
  assert.equal(etiquetaZona(zona), "D-204-B · Baño");
  assert.equal(etiquetaZona({ codigo: "R-101", nombre: "R-101" }), "R-101");
  for (const r of plano.recintos) ZonaMarcada.parse(zonaDeRecinto(r));
});

test("el mapa sale cuando el agente terminó de pedir el lugar, y no en otros mensajes", () => {
  const con = (parte: object, role = "assistant") => ({ role, parts: [parte] }) as never;
  assert.ok(pideZona(con({ type: "tool-pedir_zona", state: "output-available" })));
  assert.ok(pideZona(con({ type: "dynamic-tool", toolName: "pedir_zona", state: "output-available" })));
  assert.ok(!pideZona(con({ type: "tool-pedir_zona", state: "input-available" })));
  assert.ok(!pideZona(con({ type: "tool-buscar_recintos", state: "output-available" })));
  assert.ok(!pideZona(con({ type: "tool-pedir_zona", state: "output-available" }, "user")));
  assert.ok(!pideZona(undefined));
});

test("si respondió tocando el mapa, la tarjeta muestra la foto del reporte", () => {
  const foto = { type: "file" as const, mediaType: "image/jpeg", url: "/reportar/foto/a" };
  const de = (role: "user" | "assistant", parts: object[], metadata = {}) => ({ role, parts, metadata }) as never;
  const chat = [de("user", [foto]), de("assistant", []), de("user", [{ type: "text", text: "Es en P-201" }], { solo_zona: true }), de("assistant", [])];
  assert.equal(fotoAntesDe(chat, 3), foto.url);
});

test("en el modo de ejemplo, lo marcado manda sobre la frase", () => {
  const { hallazgo } = respuestaEjemplo({
    texto: "Se pasa el agua en el D-202", fotoUrl: null, autor: { sub: "u", nombre: "Pedro", empresa_id: "e" }, obraId: "o",
    ahora: "2026-12-19T09:42:00-03:00", numero: 1, marcada: zonaDeRecinto(bano),
  });
  assert.equal(hallazgo.zona?.codigo, "D-204-B");
});

test("la entrada del chat conserva si hay mapa, y sigue sin aceptar la empresa", () => {
  assert.deepEqual(API.chat.entrada.parse({ obra_id: "o", messages: [{}], mapa: true, empresa_id: "x" }), { obra_id: "o", messages: [{}], mapa: true });
});
