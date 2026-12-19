/**
 * Crea las planillas de ejemplo (datos ficticios) y los planos que generan.
 * Uso: pnpm --filter @trenoma/plano ejemplos
 */
import { readFileSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { generarPlano } from "../src/generador.ts";
import { leerPlanilla } from "../src/planilla.ts";

const dir = new URL("../ejemplos/", import.meta.url);

// Departamento tipo de 12 × 8,5 m, repetido en piso 1 y piso 2. Todo ficticio.
const depto: [string, string, number, number, number, number][] = [
  // sufijo, recinto, x, y, ancho, largo
  ["E", "Estar-comedor", 0, 0, 6, 5],
  ["C", "Cocina", 6, 0, 3, 3],
  ["L", "Logia", 9, 0, 3, 3],
  ["B1", "Baño 1", 6, 3, 2.5, 2],
  ["P", "Pasillo", 8.5, 3, 3.5, 2],
  ["D1", "Dormitorio 1", 0, 5, 4.5, 3.5],
  ["D2", "Dormitorio 2", 4.5, 5, 3.5, 3.5],
  ["B2", "Baño 2", 8, 5, 2, 3.5],
  ["CL", "Closet y bodega", 10, 5, 2, 3.5],
];

const encabezado = ["Código", "Recinto", "Piso", "Superficie (m²)", "Ancho", "Largo", "X", "Y", "Altura"];
const filas: (string | number)[][] = [];
for (const piso of [1, 2]) {
  for (const [suf, recinto, x, y, w, h] of depto) {
    filas.push([`D-${piso}01-${suf}`, `D-${piso}01 · ${recinto}`, piso, w * h, w, h, x, y, 2.4]);
  }
}
const hoja = XLSX.utils.aoa_to_sheet([
  ["Planilla de recintos · Edificio Los Aromos (FICTICIO) · datos de prueba para el Hack CChC 2026"],
  [],
  encabezado,
  ...filas,
]);
hoja["!cols"] = [12, 28, 6, 16, 8, 8, 6, 6, 8].map((wch) => ({ wch }));
const libro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(libro, hoja, "Recintos");
writeFileSync(new URL("planilla-ejemplo.xlsx", dir), XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer);
writeFileSync(new URL("planilla-ejemplo.csv", dir), [encabezado, ...filas].map((f) => f.join(",")).join("\n") + "\n");

// Planilla mínima, como suele llegar: solo recinto, m² y piso, con ; y coma decimal (Excel en Chile).
const soloM2 = [
  ["Recinto", "m2", "Piso"],
  ["Hall de acceso", "24,5", "1"],
  ["Conserjería", "8", "1"],
  ["Sala de basura", "6", "1"],
  ["Bicicletero", "12", "1"],
  ["Sala de bombas", "10,5", "1"],
  ["Local comercial", "45", "1"],
  ["Bodegas", "40", "-1"],
  ["Sala de máquinas", "15", "-1"],
  ["Estacionamientos", "120", "-1"],
];
writeFileSync(new URL("planilla-solo-m2.csv", dir), soloM2.map((f) => f.join(";")).join("\n") + "\n");

for (const [archivo, salida] of [
  ["planilla-ejemplo.xlsx", "plano-ejemplo.json"],
  ["planilla-solo-m2.csv", "plano-solo-m2.json"],
] as const) {
  const lectura = leerPlanilla(new Uint8Array(readFileSync(new URL(archivo, dir))));
  const { plano } = generarPlano(lectura.filas, {
    id: `pla-${salida.replace(".json", "")}`,
    ahora: new Date("2026-12-19T09:00:00-03:00"),
    empresa_id: "emp-andes",
    obra_id: "obra-aromos",
  });
  writeFileSync(new URL(salida, dir), JSON.stringify(plano, null, 2) + "\n");
  console.log(`${salida}: ${plano.recintos.length} recintos, ${plano.capas.map((c) => `${c.id}=${c.elementos.length}`).join(", ")}`);
}
