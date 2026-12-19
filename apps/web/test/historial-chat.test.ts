import assert from "node:assert/strict";
import { test } from "node:test";
import { claveHistorial, guardarEn, leerLista, MAX_CHATS, MAX_FOTO_CHARS } from "../src/lib/chat/historial.ts";
import type { MensajeObra } from "../src/lib/chat/mensajes.ts";

const usuario = (texto: string, extra: MensajeObra["parts"] = []): MensajeObra => ({ id: `u-${texto}`, role: "user", parts: [{ type: "text", text: texto }, ...extra] });
const agente = (codigo: string): MensajeObra =>
  ({ id: `a-${codigo}`, role: "assistant", parts: [{ type: "text", text: "Listo" }, { type: "data-hallazgo", data: { codigo } }] }) as unknown as MensajeObra;

test("guarda un chat con título, hallazgos y lo deja primero", () => {
  const lista = guardarEn([], "c1", [usuario("Se pasa el agua en el baño del D-204"), agente("H-101")], "reportar", new Date("2026-12-20T01:00:00Z"));
  assert.equal(lista.length, 1);
  assert.equal(lista[0]!.titulo, "Se pasa el agua en el baño del D-204");
  assert.deepEqual(lista[0]!.hallazgos, ["H-101"]);
  const otra = guardarEn(lista, "c2", [usuario("Falta casco en el piso 2")], "burbuja");
  assert.deepEqual(otra.map((c) => c.id), ["c2", "c1"]);
  // Actualizar conserva fecha de creación y origen.
  const de_nuevo = guardarEn(otra, "c1", [usuario("Se pasa el agua en el baño del D-204"), agente("H-101"), usuario("¿Quién lo arregla?")], "burbuja");
  assert.equal(de_nuevo[0]!.id, "c1");
  assert.equal(de_nuevo[0]!.origen, "reportar");
  assert.equal(de_nuevo[0]!.creado_en, "2026-12-20T01:00:00.000Z");
});

test("no guarda chats vacíos, tiene tope y saca fotos incrustadas pesadas", () => {
  assert.equal(guardarEn([], "c", [], "reportar").length, 0);
  let lista = guardarEn([], "x", [usuario("a")], "reportar");
  for (let i = 0; i < MAX_CHATS + 5; i++) lista = guardarEn(lista, `c${i}`, [usuario(`r${i}`)], "reportar");
  assert.equal(lista.length, MAX_CHATS);
  const pesada = { type: "file" as const, mediaType: "image/jpeg", url: `data:image/jpeg;base64,${"A".repeat(MAX_FOTO_CHARS)}` };
  const liviana = { type: "file" as const, mediaType: "image/jpeg", url: "https://ejemplo.cl/foto.jpg" };
  const [chat] = guardarEn([], "f", [usuario("foto", [pesada, liviana])], "reportar");
  assert.deepEqual(chat!.mensajes[0]!.parts.map((p) => p.type), ["text", "file"]);
});

test("lee lo guardado aunque venga dañado y separa por persona y obra", () => {
  assert.deepEqual(leerLista("no es json"), []);
  assert.deepEqual(leerLista('[{"id":1}]'), []);
  assert.notEqual(claveHistorial("u1", "o1"), claveHistorial("u2", "o1"));
  assert.notEqual(claveHistorial("u1", "o1"), claveHistorial("u1", "o2"));
});
