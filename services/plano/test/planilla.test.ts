import { readFileSync } from "node:fs";
import { filasRecintos } from "@trenoma/contracts/ejemplos";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { aFilasContrato, aNivel, aNumero, ErrorPlanilla, filasDesdeContrato, leerPlanilla } from "../src/planilla.ts";

const ej = (n: string) => new Uint8Array(readFileSync(new URL(`../ejemplos/${n}`, import.meta.url)));
const csv = (s: string) => new TextEncoder().encode(s);
const xlsx = (filas: unknown[][], origin = "A1") => {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.sheet_add_aoa({} as XLSX.WorkSheet, filas, { origin }), "H");
  return new Uint8Array(XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer);
};
const detalles = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorPlanilla);
    return (e as ErrorPlanilla).detalles.join("\n");
  }
  throw new Error("se esperaba ErrorPlanilla");
};

describe("leerPlanilla", () => {
  it("lee el xlsx de ejemplo saltando la fila de título", () => {
    const r = leerPlanilla(ej("planilla-ejemplo.xlsx"));
    expect(r.hoja).toBe("Recintos");
    expect(r.filas).toHaveLength(18);
    expect(r.filas[0]).toMatchObject({ codigo: "D-101-E", nombre: "D-101 · Estar-comedor", nivel: 1, m2: 30, x: 0, y: 0, ancho: 6, largo: 5, fila: 4 });
  });

  it("lee CSV con punto y coma, coma decimal y tildes, y arma códigos", () => {
    const r = leerPlanilla(ej("planilla-solo-m2.csv"));
    expect(r.hoja).toBeNull();
    expect(r.filas.find((f) => f.nombre === "Hall de acceso")).toMatchObject({ m2: 24.5, codigo: "P1-HALL-DE-ACCESO" });
    expect(r.filas.find((f) => f.nombre === "Sala de máquinas")).toMatchObject({ nivel: -1, codigo: "PS1-SALA-DE-MAQUINAS" });
  });

  it("reconoce encabezados con otros nombres", () => {
    const r = leerPlanilla(csv('Nombre,Superficie m²,Nivel,Zona\nBodega,"12,5",Piso 2,B-1\n'));
    expect(r.filas[0]).toMatchObject({ nombre: "Bodega", m2: 12.5, nivel: 2, codigo: "B-1" });
  });

  it("calcula m² desde ancho y largo, y avisa si no calzan", () => {
    expect(leerPlanilla(csv("recinto,ancho,largo\nA,3,4\n")).filas[0]!.m2).toBe(12);
    expect(leerPlanilla(csv("recinto,m2,ancho,largo\nA,20,3,3\n")).avisos[0]).toMatch(/9 m²/);
  });

  it("explica qué filas fallan, con el número de fila de Excel", () => {
    const d = detalles(() => leerPlanilla(csv("recinto,m2\nA,10\nB,\nC,abc\n,4\nD,-2\n")));
    expect(d).toContain("Fila 3 (B)");
    expect(d).toContain('"abc" no es un número');
    expect(d).toContain("Fila 5: falta el nombre");
    expect(d).toContain("Fila 6 (D): m2 debe ser mayor que 0");
    expect(detalles(() => leerPlanilla(xlsx([["Recinto", "m2"], ["A", 1], [], ["B", null]], "B3")))).toContain("Fila 6 (B)");
  });

  it("rechaza una planilla sin columnas reconocibles", () => {
    expect(() => leerPlanilla(csv("foo,bar\n1,2\n"))).toThrow(/recinto/);
  });

  it("busca la hoja correcta y avisa si la pedida no existe", () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Portada"]]), "Portada");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Recinto", "M2"], ["Sala", 20]]), "Datos");
    const buf = new Uint8Array(XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer);
    expect(leerPlanilla(buf).hoja).toBe("Datos");
    expect(() => leerPlanilla(buf, { hoja: "Nada" })).toThrow(/No existe la hoja/);
  });

  it("no repite códigos", () => {
    const r = leerPlanilla(csv("codigo,recinto,m2\nX,A,1\nX,B,1\n,Baño,1\n,Baño,1\n"));
    expect(r.filas.map((f) => f.codigo)).toEqual(["X", "X-2", "P1-BANO", "P1-BANO-2"]);
    expect(r.avisos.join()).toMatch(/"X" está repetido/);
  });

  it("entrega filas válidas para el contrato", () => {
    const r = leerPlanilla(ej("planilla-ejemplo.xlsx"));
    expect(aFilasContrato(r.filas)[0]).toEqual({ codigo: "D-101-E", nombre: "D-101 · Estar-comedor", nivel: 1, m2: 30 });
  });
});

describe("filasDesdeContrato", () => {
  it("acepta las filas de ejemplo del contrato y rechaza códigos repetidos", () => {
    expect(filasDesdeContrato(filasRecintos)).toHaveLength(filasRecintos.length);
    expect(() => filasDesdeContrato([filasRecintos[0]!, filasRecintos[0]!])).toThrow(/repetidos/);
  });
});

describe("conversiones", () => {
  it("números y niveles", () => {
    expect(aNumero("12,5")).toBe(12.5);
    expect(aNumero("1.234,5")).toBe(1234.5);
    expect(aNumero("30 m²")).toBe(30);
    expect(aNumero("")).toBeNull();
    expect(aNumero("x")).toBeNaN();
    expect(aNivel("Piso 3")).toBe(3);
    expect(aNivel("Sótano 1")).toBe(-1);
    expect(aNivel(null)).toBeNull();
  });
});
