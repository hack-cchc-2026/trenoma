import assert from "node:assert/strict";
import { test } from "node:test";
import { Plano } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { agregarNivel, agregarRecinto, ajustar, borrar, buscar, cambiarCapa, cambiarRecinto, dibujar, intercambiarNiveles, problemas, siguienteCodigo, unirPoligonos, unirRecintos } from "../src/lib/plano/edicion.ts";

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

test("une dos recintos vecinos separados por un muro, y no une recintos lejanos ni de otro piso", () => {
  const p0 = base();
  const n = nivel();
  const rect = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const a = agregarRecinto(p0, n, rect(0, 0, 3, 4), { nombre: "Estar" })!;
  const b = agregarRecinto(a.plano, n, rect(3.15, 0, 2, 4), { nombre: "Comedor" })!; // muro de 15 cm
  const unido = unirRecintos(b.plano, a.recinto.id, b.recinto.id)!;
  const r = unido.recintos.find((x) => x.id === a.recinto.id)!;
  assert.equal(unido.recintos.some((x) => x.id === b.recinto.id), false);
  assert.equal(r.nombre, "Estar");
  assert.ok(Math.abs(r.m2 - 5.15 * 4) < 0.25, `m² ${r.m2}`);
  assert.ok(r.poligono.length <= 6, `quedó con ${r.poligono.length} puntos`);
  assert.equal(Plano.safeParse(unido).success, true);
  // Lejos: no se une.
  const c = agregarRecinto(b.plano, n, rect(10, 0, 2, 2))!;
  assert.equal(unirRecintos(c.plano, a.recinto.id, c.recinto.id), null);
  // Otro piso: no se une.
  const arriba = agregarNivel(b.plano, "arriba");
  const d = agregarRecinto(arriba.plano, arriba.nivel, rect(3.15, 0, 2, 4))!;
  assert.equal(unirRecintos(d.plano, a.recinto.id, d.recinto.id), null);
});

test("une recintos en L sin perder la forma", () => {
  const forma = unirPoligonos(
    [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }],
    [{ x: 0, y: 2.1 }, { x: 2, y: 2.1 }, { x: 2, y: 5 }, { x: 0, y: 5 }],
  )!;
  const a = forma.reduce((s, p, i) => s + p.x * forma[(i + 1) % forma.length]!.y - forma[(i + 1) % forma.length]!.x * p.y, 0) / 2;
  assert.ok(Math.abs(Math.abs(a) - (8 + 0.2 + 2 * 2.9)) < 0.2, `área ${a}`);
  assert.ok(forma.length >= 6 && forma.length <= 8, `${forma.length} puntos`);
});

test("intercambia lo de dos pisos y deja sus cotas", () => {
  const p0 = base();
  const n = nivel();
  const arriba = agregarNivel(p0, "arriba");
  const conMuro = dibujar(arriba.plano, arriba.nivel, "muro", [{ x: 0, y: 0 }, { x: 2, y: 0 }])!;
  const abajo = conMuro.recintos.filter((r) => r.nivel === n).length;
  const p = intercambiarNiveles(conMuro, n, arriba.nivel);
  assert.equal(p.recintos.filter((r) => r.nivel === arriba.nivel).length, abajo);
  assert.equal(p.recintos.filter((r) => r.nivel === n).length, 0);
  assert.ok(p.capas.flatMap((c) => c.elementos).some((e) => e.nivel === n));
  assert.deepEqual(p.niveles, conMuro.niveles);
  assert.equal(intercambiarNiveles(p, n, 77), p);
});
