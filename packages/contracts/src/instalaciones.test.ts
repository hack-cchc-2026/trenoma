import assert from "node:assert/strict";
import { test } from "node:test";
import { destinoCapaCadConocido, instalacionesPorRecinto, Plano, recintosDeElemento, tipoInstalacion, ubicarInstalaciones, type ElementoPlano, type Recinto } from "./index.ts";

test("tipo por nombre de capa, bloque o elemento IFC", () => {
  const t = (n: string | string[], f: "linea" | "equipo", e?: "electrica" | "sanitaria" | "clima" | "gas") => tipoInstalacion(n, f, e)?.tipo ?? null;
  assert.equal(t("E-ILUMINACIÓN", "equipo"), "Luminaria");
  assert.equal(t("E-ILUMINACIÓN", "linea"), "Circuito de alumbrado");
  assert.equal(t("ENCHUFES", "equipo"), "Enchufe");
  assert.equal(t("TDA-1", "equipo"), "Tablero eléctrico");
  assert.equal(t("Inodoro_Std", "equipo"), "WC");
  assert.equal(t("LAVAMANOS 50", "equipo"), "Lavamanos");
  assert.equal(t("SPLIT 12000 BTU", "equipo"), "Equipo de aire acondicionado");
  assert.equal(t("Rejilla retorno", "equipo"), "Rejilla o difusor");
  assert.equal(t("AF", "linea", "sanitaria"), "Agua fría");
  assert.equal(t("IS-AC", "linea", "sanitaria"), "Agua caliente");
  assert.equal(t("ALCANTARILLADO", "linea"), "Alcantarillado");
  assert.equal(t("AGUAS LLUVIA", "linea"), "Aguas lluvia");
  assert.equal(t("M-DUCTOS", "linea"), "Ducto");
  // El bloque gana sobre la capa.
  assert.equal(t(["WC-01", "SANITARIO"], "equipo"), "WC");
  // «Caja» sola no es eléctrica, salvo que la capa ya lo sea.
  assert.equal(t("CAJA", "equipo"), null);
  assert.equal(t("CAJA", "equipo", "electrica"), "Caja de derivación");
  assert.equal(t("MUROS", "linea"), null);
  // Gas: su propia especialidad.
  assert.deepEqual(tipoInstalacion("RED GAS", "linea"), { especialidad: "gas", tipo: "Red de gas" });
  assert.equal(t("GN Ø20", "linea", "gas"), "Gas natural");
  assert.equal(t("GLP", "linea"), "Gas licuado");
  assert.equal(t("MEDIDOR GAS", "equipo"), "Medidor de gas");
  assert.equal(t("COCINA 4 PLATOS", "equipo", "gas"), "Cocina a gas");
  // Una cocina sin especialidad no es de gas (puede ser un mueble o eléctrica).
  assert.equal(t("COCINA 4 PLATOS", "equipo"), null);
  assert.equal(t("LLAVE", "equipo", "gas"), "Llave de gas");
});

test("capas de gas en un CAD", () => {
  for (const n of ["GAS", "IG-RED", "RED GN", "Gas licuado", "I-GAS"]) assert.equal(destinoCapaCadConocido(n), "gas", n);
  // Lo que dice agua sigue en sanitaria.
  assert.equal(destinoCapaCadConocido("AGUA Y GAS"), "sanitaria");
  assert.equal(destinoCapaCadConocido("GASTOS"), null);
});

const rec = (id: string, x: number, y: number, w: number, h: number, nivel = 1): Recinto => ({
  id,
  codigo: id.toUpperCase(),
  nombre: id,
  nivel,
  m2: w * h,
  poligono: [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ],
});
const recintos = [rec("estar", 0, 0, 6, 5), rec("bano", 6, 0, 4, 5), rec("arriba", 0, 0, 10, 5, 2)];

test("ubicar: equipos por su centro, líneas por los recintos que recorren", () => {
  const wc: ElementoPlano = { id: "wc", nivel: 1, base: 0, forma: "poligono", altura: 0.4, puntos: [{ x: 8, y: 1 }, { x: 8.4, y: 1 }, { x: 8.4, y: 1.6 }] };
  const cano: ElementoPlano = { id: "af", nivel: 1, base: 0.3, forma: "linea", puntos: [{ x: 1, y: 4 }, { x: 9, y: 4 }] };
  const enMuro: ElementoPlano = { id: "m", nivel: 1, base: 0, forma: "poligono", altura: 0.1, puntos: [{ x: 10.1, y: 2 }, { x: 10.3, y: 2 }, { x: 10.3, y: 2.2 }] };
  const lejos: ElementoPlano = { id: "l", nivel: 1, base: 0, forma: "poligono", altura: 0.1, puntos: [{ x: 20, y: 20 }, { x: 21, y: 20 }, { x: 21, y: 21 }] };
  assert.deepEqual(recintosDeElemento(wc, recintos), ["bano"]);
  assert.deepEqual(recintosDeElemento(cano, recintos), ["estar", "bano"]);
  assert.deepEqual(recintosDeElemento(enMuro, recintos), ["bano"]);
  assert.deepEqual(recintosDeElemento(lejos, recintos), []);
  // Mismo punto en el piso 2: va al recinto de ese piso.
  assert.deepEqual(recintosDeElemento({ ...wc, nivel: 2 }, recintos), ["arriba"]);
});

test("resumen por recinto, con metros y tipos", () => {
  const plano = Plano.parse({
    id: "p",
    empresa_id: "e",
    obra_id: "o",
    ancho: 10,
    largo: 5,
    niveles: [{ numero: 1, nombre: "Piso 1", cota: 0, altura: 2.4 }],
    recintos: recintos.slice(0, 2),
    capas: [
      {
        id: "sanitaria",
        elementos: [
          { id: "wc", nivel: 1, base: 0, forma: "poligono", altura: 0.4, tipo: "WC", puntos: [{ x: 8, y: 1 }, { x: 8.4, y: 1 }, { x: 8.4, y: 1.6 }] },
          { id: "af", nivel: 1, base: 0.3, forma: "linea", tipo: "Agua fría", puntos: [{ x: 1, y: 4 }, { x: 9, y: 4 }] },
        ],
      },
      { id: "electrica", elementos: [{ id: "c", nivel: 1, base: 2.3, forma: "linea", puntos: [{ x: 1, y: 1 }, { x: 3, y: 1 }] }] },
      { id: "arquitectura", elementos: [] },
    ],
    validado: false,
    creado_en: "2026-12-19T09:00:00-03:00",
  });
  const ubicado = ubicarInstalaciones(plano);
  assert.deepEqual(ubicado.capas[0]!.elementos.map((e) => e.recintos), [["bano"], ["estar", "bano"]]);
  assert.ok(Plano.safeParse(ubicado).success);
  const resumen = instalacionesPorRecinto(ubicado);
  const bano = resumen.get("bano")!;
  assert.equal(bano.length, 1);
  assert.deepEqual(bano[0]!.equipos, [{ tipo: "WC", cantidad: 1 }]);
  assert.deepEqual(bano[0]!.redes, [{ tipo: "Agua fría", metros: 3 }]);
  const estar = resumen.get("estar")!;
  assert.deepEqual(estar.map((s) => s.especialidad), ["electrica", "sanitaria"]);
  assert.deepEqual(estar[0]!.redes, [{ tipo: "Circuito eléctrico", metros: 2 }]);
  assert.deepEqual(estar[1]!.redes, [{ tipo: "Agua fría", metros: 5 }]);
});

test("planos de arquitectura de México y Chile: cancelería, equipos, proyecciones y equipos de cocina", () => {
  assert.equal(destinoCapaCadConocido("CR-A-CANCELERÍA"), "arquitectura");
  assert.equal(destinoCapaCadConocido("A-EQUIPOS"), "omitir");
  assert.equal(destinoCapaCadConocido("A-PROYECCIONES NIVEL 2"), "omitir");
  // Un equipo de clima sigue siendo de clima.
  assert.equal(destinoCapaCadConocido("M-EQUIPOS"), "clima");
  assert.equal(tipoInstalacion("tarja 3", "equipo")?.tipo, "Lavaplatos");
  assert.equal(tipoInstalacion("DISHWASH", "equipo")?.tipo, "Lavavajillas");
  assert.deepEqual(tipoInstalacion("freidora", "equipo"), { especialidad: "gas", tipo: "Equipo de cocción" });
  assert.deepEqual(tipoInstalacion("low boy", "equipo"), { especialidad: "electrica", tipo: "Equipo de refrigeración" });
  assert.equal(tipoInstalacion("REFRIGERANTE", "linea", "clima")?.tipo, "Cañería de refrigerante");
});
