import { readFileSync } from "node:fs";
import { Plano, type Punto } from "@trenoma/contracts";
import { filasRecintos } from "@trenoma/contracts/ejemplos";
import { describe, expect, it } from "vitest";
import { seSolapan, squarify } from "../src/disposicion.ts";
import { centro, generarPlano, zonaDeRecinto } from "../src/generador.ts";
import { calcularMuros } from "../src/muros.ts";
import { filasDesdeContrato, leerPlanilla, type FilaPlanilla } from "../src/planilla.ts";

const ej = (n: string) => new Uint8Array(readFileSync(new URL(`../ejemplos/${n}`, import.meta.url)));
const rectDe = (p: Punto[]) => ({ x: p[0]!.x, y: p[0]!.y, w: p[1]!.x - p[0]!.x, h: p[2]!.y - p[1]!.y });
const ids = { empresa_id: "emp-andes", obra_id: "obra-aromos" };
const fila = (f: Partial<FilaPlanilla> & { nombre: string }, i: number): FilaPlanilla => ({
  codigo: `C${i}`, nivel: 1, m2: 1, fila: i, ancho: null, largo: null, x: null, y: null, altura: null, ...f,
});

describe("generarPlano", () => {
  const { plano, avisos } = generarPlano(leerPlanilla(ej("planilla-ejemplo.xlsx")).filas, ids);

  it("cumple el contrato Plano", () => {
    expect(Plano.safeParse(plano).success).toBe(true);
    expect(plano).toMatchObject({ ...ids, validado: false });
    expect(plano.capas.map((c) => c.id)).toEqual(["arquitectura", "estructura", "electrica", "sanitaria", "clima", "gas"]);
    expect(avisos).toEqual([]);
  });

  it("respeta las coordenadas, desplazadas medio muro para partir en 0", () => {
    const estar = plano.recintos.find((r) => r.codigo === "D-101-E")!;
    expect(estar).toMatchObject({ id: "rec-d-101-e", nivel: 1, m2: 30 });
    expect(estar.poligono).toEqual([{ x: 0.1, y: 0.1 }, { x: 6.1, y: 0.1 }, { x: 6.1, y: 5.1 }, { x: 0.1, y: 5.1 }]);
    expect(plano.ancho).toBe(12.2);
    expect(plano.largo).toBe(8.7);
    const todos = [...plano.recintos.flatMap((r) => r.poligono), ...plano.capas.flatMap((c) => c.elementos.flatMap((e) => e.puntos))];
    expect(Math.min(...todos.map((p) => p.x))).toBe(0);
    expect(Math.max(...todos.map((p) => p.x))).toBe(plano.ancho);
  });

  it("apila los niveles y los muros tienen la altura del piso", () => {
    expect(plano.niveles).toEqual([
      { numero: 1, nombre: "Piso 1", cota: 0, altura: 2.4 },
      { numero: 2, nombre: "Piso 2", cota: 2.4, altura: 2.4 },
    ]);
    const muro = plano.capas.find((c) => c.id === "estructura")!.elementos.find((e) => e.nivel === 2)!;
    expect(muro).toMatchObject({ forma: "poligono", base: 0, altura: 2.4 });
  });

  it("genera el plano desde las filas de ejemplo del contrato (solo m²)", () => {
    const r = generarPlano(filasDesdeContrato(filasRecintos), ids);
    expect(Plano.safeParse(r.plano).success).toBe(true);
    expect(r.plano.recintos).toHaveLength(filasRecintos.length);
    expect(r.plano.niveles.map((n) => n.numero)).toEqual([1, 2]);
  });

  it("con solo m² conserva la superficie y no superpone recintos", () => {
    const { filas } = leerPlanilla(ej("planilla-solo-m2.csv"));
    const p = generarPlano(filas, ids).plano;
    for (const r of p.recintos) {
      const { w, h } = rectDe(r.poligono);
      expect(Math.abs(w * h - r.m2)).toBeLessThan(0.02);
      expect(Math.max(w / h, h / w)).toBeLessThan(5);
    }
    for (const nivel of [-1, 1]) {
      const rs = p.recintos.filter((r) => r.nivel === nivel).map((r) => rectDe(r.poligono));
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) expect(seSolapan(rs[i]!, rs[j]!, 0.002)).toBe(false);
    }
    expect(p.niveles.find((n) => n.numero === -1)!.cota).toBe(-2.5);
  });

  it("con solo m², cada piso queda con su propio tamaño, a la misma escala y desde la misma esquina", () => {
    const { filas } = leerPlanilla(ej("planilla-solo-m2.csv"));
    const p = generarPlano(filas, ids).plano;
    const caja = (nivel: number) => {
      const pts = p.recintos.filter((r) => r.nivel === nivel).flatMap((r) => r.poligono);
      const xs = pts.map((q) => q.x);
      const ys = pts.map((q) => q.y);
      return { x: Math.min(...xs), y: Math.min(...ys), ancho: Math.max(...xs) - Math.min(...xs), largo: Math.max(...ys) - Math.min(...ys) };
    };
    const sub = caja(-1);
    const piso1 = caja(1);
    // Subterráneo 175 m² y Piso 1 106 m²: cada uno ocupa sus metros, sin estirarse al tamaño del otro.
    expect(sub.ancho * sub.largo).toBeCloseTo(175, 0);
    expect(piso1.ancho * piso1.largo).toBeCloseTo(106, 0);
    expect(piso1.ancho).toBeLessThan(sub.ancho);
    // Misma esquina: el piso de abajo, de referencia, calza con el de arriba.
    expect([piso1.x, piso1.y]).toEqual([sub.x, sub.y]);
    // El plano mide lo que mide el piso más grande.
    expect(p.ancho).toBeCloseTo(sub.ancho + 0.2, 2);
  });

  it("mezcla recintos con coordenadas, con medidas y con solo m²", () => {
    const p = generarPlano(
      [
        fila({ nombre: "A", x: 0, y: 0, ancho: 4, largo: 4, m2: 16 }, 1),
        fila({ nombre: "B", ancho: 3, largo: 2, m2: 6 }, 2),
        fila({ nombre: "C", m2: 9 }, 3),
      ],
      ids,
    ).plano;
    const [a, b, c] = p.recintos.map((r) => rectDe(r.poligono));
    expect(b!.x).toBeGreaterThanOrEqual(a!.x + 4 + 2);
    expect(c!.x).toBeGreaterThanOrEqual(b!.x + 3);
  });

  it("avisa cuando las coordenadas se superponen o faltan pisos", () => {
    const r = generarPlano(
      [fila({ nombre: "A", x: 0, y: 0, ancho: 4, largo: 4 }, 1), fila({ nombre: "B", x: 2, y: 2, ancho: 4, largo: 4 }, 2), fila({ nombre: "C", nivel: 4 }, 3)],
      ids,
    );
    expect(r.avisos.join()).toMatch(/se superponen/);
    expect(r.avisos.join()).toMatch(/entre Piso 1 y Piso 4/);
  });
});

describe("squarify", () => {
  it("llena el contenedor sin huecos", () => {
    const res = squarify([6, 6, 4, 3, 2, 2, 1].map((a, i) => ({ item: i, area: a })), { x: 0, y: 0, w: 6, h: 4 });
    expect(res.reduce((s, r) => s + r.rect.w * r.rect.h, 0)).toBeCloseTo(24, 9);
  });
});

describe("muros", () => {
  it("dos recintos vecinos comparten un solo muro interior", () => {
    const muros = calcularMuros([{ x: 0, y: 0, w: 4, h: 3 }, { x: 4, y: 0, w: 2, h: 3 }]);
    const interiores = muros.filter((m) => m.tipo === "interior");
    expect(interiores).toHaveLength(1);
    expect(interiores[0]).toMatchObject({ orientacion: "v", linea: 4, desde: 0, hasta: 3, espesor: 0.12 });
    expect(muros.filter((m) => m.tipo === "exterior")).toHaveLength(4);
    expect(muros.find((m) => m.orientacion === "h" && m.linea === 0)).toMatchObject({ desde: 0, hasta: 6 });
  });

  it("un muro compartido solo en parte se divide en interior y exterior", () => {
    const muros = calcularMuros([{ x: 0, y: 0, w: 4, h: 4 }, { x: 4, y: 0, w: 2, h: 2 }]);
    expect(muros.filter((m) => m.orientacion === "v" && m.linea === 4).map((m) => [m.tipo, m.desde, m.hasta])).toEqual([
      ["interior", 0, 2],
      ["exterior", 2, 4],
    ]);
  });
});

describe("zonaDeRecinto", () => {
  const { plano } = generarPlano(leerPlanilla(ej("planilla-ejemplo.xlsx")).filas, ids);
  it("arma la Zona del hallazgo desde el código del recinto", () => {
    expect(zonaDeRecinto(plano, "d-201-b1")).toEqual({ recinto_id: "rec-d-201-b1", codigo: "D-201-B1", nombre: "D-201 · Baño 1", nivel: 2, punto: null });
    expect(zonaDeRecinto(plano, "NO-EXISTE")).toBeNull();
    expect(centro(plano.recintos[0]!.poligono)).toEqual({ x: 3.1, y: 2.6 });
  });
});
