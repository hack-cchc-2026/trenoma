import assert from "node:assert/strict";
import { test } from "node:test";
import { Plano } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { agregarNivel, agregarRecinto, ajustar, borrar, buscar, cambiarCapa, cambiarRecinto, dibujar, problemas, siguienteCodigo } from "../src/lib/plano/edicion.ts";

const base = (): Plano => Plano.parse(ejemplos.plano);
const nivel = () => base().niveles[0]!.numero;

test("agrega un recinto con código libre y m² calculados, y agranda el plano si se sale", () => {
  const p = base();
  const r = agregarRecinto(p, nivel(), [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2 }, { x: 0, y: 2 }], { nombre: "Bodega" })!;
  assert.equal(r.recinto.m2, 6);
  assert.equal(r.recinto.nombre, "Bodega");
  assert.ok(!p.recintos.some((x) => x.codigo === r.recinto.codigo));
  assert.equal(Plano.safeParse(r.plano).success, true);
  const lejos = agregarRecinto(p, nivel(), [{ x: 0, y: 0 }, { x: p.ancho + 10, y: 0 }, { x: p.ancho + 10, y: 1 }])!;
  assert.equal(lejos.plano.ancho, p.ancho + 10);
  assert.equal(agregarRecinto(p, nivel(), [{ x: 0, y: 0 }, { x: 1, y: 0 }]), null);
});

test("dibuja muros, pilares, cañerías, canales eléctricos y ductos en su capa", () => {
  let p = base();
  const n = nivel();
  p = dibujar(p, n, "muro", [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }])!;
  p = dibujar(p, n, "pilar", [{ x: 1, y: 1 }])!;
  p = dibujar(p, n, "sanitaria", [{ x: 0, y: 1 }, { x: 2, y: 1 }])!;
  p = dibujar(p, n, "electrica", [{ x: 0, y: 2 }, { x: 2, y: 2 }])!;
  p = dibujar(p, n, "clima", [{ x: 0, y: 3 }, { x: 2, y: 3 }])!;
  assert.equal(Plano.safeParse(p).success, true);
  const ultima = (capa: string) => p.capas.find((c) => c.id === capa)!.elementos.at(-1)!;
  assert.equal(ultima("arquitectura").forma, "poligono");
  assert.equal(ultima("estructura").forma, "poligono");
  assert.deepEqual([ultima("sanitaria").base, ultima("electrica").base, ultima("clima").base], [0.3, 2.3, 2.55]);
  assert.equal(dibujar(p, n, "sanitaria", [{ x: 0, y: 1 }]), null);
});

test("cambia de capa, renombra y borra, sin dejar el plano sin recintos", () => {
  let p = dibujar(base(), nivel(), "sanitaria", [{ x: 0, y: 1 }, { x: 2, y: 1 }])!;
  const linea = p.capas.find((c) => c.id === "sanitaria")!.elementos.at(-1)!;
  p = cambiarCapa(p, linea.id, "electrica");
  assert.deepEqual(buscar(p, linea.id), { tipo: "elemento", capa: "electrica", elemento: { ...linea, base: 2.3 } });
  p = borrar(p, linea.id)!;
  assert.equal(buscar(p, linea.id), null);
  const r = p.recintos[0]!;
  p = cambiarRecinto(p, r.id, { nombre: "Baño de visitas", codigo: " " });
  assert.equal(p.recintos[0]!.nombre, "Baño de visitas");
  assert.equal(p.recintos[0]!.codigo, r.codigo);
  const solo = { ...p, recintos: [p.recintos[0]!] };
  assert.equal(borrar(solo, solo.recintos[0]!.id), null);
});

test("agrega pisos arriba y abajo, y avisa códigos repetidos", () => {
  const p = base();
  const arriba = agregarNivel(p, "arriba");
  const max = Math.max(...p.niveles.map((n) => n.numero));
  assert.equal(arriba.nivel, max + 1);
  const abajo = agregarNivel({ ...p, niveles: [{ numero: 1, nombre: "Piso 1", cota: 0, altura: 2.5 }] }, "abajo");
  assert.equal(abajo.nivel, -1);
  assert.equal(abajo.plano.niveles[0]!.cota, -2.5);
  assert.equal(siguienteCodigo(p, 9), "R-901");
  const repetido = { ...p, recintos: [p.recintos[0]!, { ...p.recintos[0]!, id: "otro" }] };
  assert.equal(problemas(repetido).length, 1);
  assert.deepEqual(ajustar({ x: 1.234, y: 0.06 }, 0.1), { x: 1.2, y: 0.1 });
});
