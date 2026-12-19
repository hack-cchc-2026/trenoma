/** Topes contra planos que botaban el servicio: bloques en matriz anidados y arreglos enormes. */
import { describe, expect, it } from "vitest";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { leerDxf, MAX_INSERCIONES, MAX_PUNTOS } from "../src/cad/dxf.ts";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { maximo, minimo } from "../src/util.ts";
import { Dxf } from "./dxf-sintetico.ts";

const datos = { empresa_id: "emp-andes", obra_id: "obra-1", nombre: "p.dxf", subido_por: { id: "u", nombre: "U" } };
const puntos = (d: ReturnType<typeof leerDxf>) => d.capas.reduce((s, c) => s + c.trazos.reduce((a, t) => a + t.length / 2, 0), 0);

describe("bloques en matriz anidados", () => {
  it("una matriz de 40×40 dentro de otra de 40×40 se corta en el tope y avisa, sin leer los 5 millones de tramos", () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS");
    d.bloque("A", [0, 0], (b) => b.linea("0", 0, 0, 0.1, 0).linea("0", 0.1, 0, 0.1, 0.1));
    d.bloque("B", [0, 0], (b) => b.matriz("0", "A", 0, 0, 40, 40, 0.2, 0.2));
    d.matriz("MUROS", "B", 0, 0, 40, 40, 10, 10);
    const inicio = performance.now();
    const leido = leerDxf(d.toString());
    expect(performance.now() - inicio).toBeLessThan(4000);
    expect(puntos(leido)).toBeLessThanOrEqual(MAX_PUNTOS);
    expect(leido.avisos.some((a) => a.startsWith("El plano es muy grande"))).toBe(true);
  });

  it("muchas copias de un bloque chico paran en MAX_INSERCIONES con un aviso legible", () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS");
    d.bloque("A", [0, 0], (b) => b.linea("0", 0, 0, 0.01, 0));
    d.bloque("B", [0, 0], (b) => b.matriz("0", "A", 0, 0, 100, 100, 0.02, 0.02));
    d.matriz("MUROS", "B", 0, 0, 100, 100, 3, 3);
    const leido = leerDxf(d.toString());
    expect(puntos(leido)).toBeLessThanOrEqual(2 * MAX_INSERCIONES);
    expect(leido.avisos.some((a) => a.includes("repite demasiados bloques"))).toBe(true);
  });

  it("avisa los bloques anidados a más de 8 niveles en vez de botarlos en silencio", () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS");
    d.bloque("N0", [0, 0], (b) => b.linea("0", 0, 0, 1, 0));
    for (let i = 1; i <= 10; i++) d.bloque(`N${i}`, [0, 0], (b) => b.insertar("0", `N${i - 1}`, 0, 0).linea("0", 0, i, 1, i));
    d.insertar("MUROS", "N10", 0, 0);
    const leido = leerDxf(d.toString());
    expect(leido.avisos.some((a) => /anidado.*más de 8 niveles/.test(a))).toBe(true);
  });
});

describe("mínimo y máximo sin reventar la pila", () => {
  it("funcionan con 300.000 valores, donde Math.min(...) lanza RangeError", () => {
    const vs = Array.from({ length: 300_000 }, (_, i) => i - 1000);
    expect(() => Math.min(...vs)).toThrow(RangeError);
    expect(minimo(vs)).toBe(-1000);
    expect(maximo(vs)).toBe(298_999);
    expect(minimo([])).toBe(Infinity);
    expect(maximo([])).toBe(-Infinity);
    expect(minimo([1, Number.NaN])).toBeNaN();
  });

  it("«Pasar al plano» con más de 130.000 puntos en los muros no se cae", async () => {
    // 2.500 pilares redondos y una grilla de piezas de 4 × 4 m: unos 162.000 puntos en MUROS.
    const d = new Dxf({ insunits: 6 }).capa("MUROS");
    for (let i = 0; i < 50; i++) for (let j = 0; j < 50; j++) d.circulo("MUROS", i + 0.5, j + 0.5, 0.15);
    for (let i = 0; i <= 40; i += 4) d.linea("MUROS", i, 0, i, 40).linea("MUROS", 0, i, 40, i);
    const dibujo = await leerArchivoCad(new TextEncoder().encode(d.toString()), datos);
    expect(dibujo.capas.find((c) => c.nombre === "MUROS")!.trazos.reduce((a, t) => a + t.length / 2, 0)).toBeGreaterThan(130_000);
    const r = planoDesdeCad(dibujo, { obra_id: "obra-1", nivel: 1, altura: 2.5, capas: {}, reemplazar: true });
    expect(r.plano.recintos.length).toBeGreaterThan(50);
  }, 30_000);
});

describe("lo que el lector no dibuja", () => {
  it("avisa ATTRIB, MLINE y HATCH, que dxf-parser bota sin decir nada", () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS");
    const cruda = (tipo: string, capa: string, pares: [number, string | number][]) =>
      (d as unknown as { ent(t: string, c: string, p: [number, string | number][]): Dxf }).ent(tipo, capa, pares);
    d.linea("MUROS", 0, 0, 5, 0);
    cruda("MLINE", "MUROS", [[10, 0], [20, 0], [30, 0], [11, 0], [21, 0], [31, 0], [11, 5], [21, 0], [31, 0]]);
    cruda("HATCH", "MUROS", [[10, 0], [20, 0], [30, 0], [2, "SOLID"]]);
    cruda("ATTRIB", "MUROS", [[10, 1], [20, 1], [30, 0], [40, 0.2], [1, "COCINA"], [2, "NOMBRE"]]);
    const leido = leerDxf(d.toString());
    const aviso = leido.avisos.find((a) => a.startsWith("No se dibujan"));
    expect(aviso).toContain("MLINE (1)");
    expect(aviso).toContain("HATCH (1)");
    expect(aviso).toContain("ATTRIB (1)");
    expect(aviso).toContain("EXPLODE");
  });

  it("el giro de MTEXT (código 50) va en radianes", () => {
    const d = new Dxf({ insunits: 6 }).capa("TEXTOS");
    d.linea("TEXTOS", 0, 0, 5, 5);
    (d as unknown as { ent(t: string, c: string, p: [number, string | number][]): Dxf }).ent("MTEXT", "TEXTOS", [[10, 1], [20, 1], [30, 0], [40, 0.2], [50, Math.PI / 2], [1, "BAÑO"]]);
    const t = leerDxf(d.toString()).capas.find((c) => c.nombre === "TEXTOS")!.textos[0]!;
    // En pantalla el eje y va hacia abajo: 90° contra el reloj queda como -90.
    expect(t.angulo).toBeCloseTo(-90, 3);
  });
});
