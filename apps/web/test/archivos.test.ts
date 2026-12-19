import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EntradaArchivo,
  filtrarArchivos,
  nombreSeguro,
  pesoLegible,
  SIN_FILTRO,
  tipoLegible,
  veTodo,
  type ArchivoVista,
} from "../src/lib/archivos/reglas.ts";

const archivo = (id: string, parte: Partial<ArchivoVista>): ArchivoVista => ({
  id,
  origen: "subido",
  nombre: `${id}.pdf`,
  tipo: "PDF",
  peso: 1000,
  carpeta: "General",
  obra: null,
  subido_por: { id: "usr-carla", nombre: "Carla Muñoz" },
  creado_en: "2026-12-01T10:00:00Z",
  trabajador: null,
  compartido_con: [],
  puede_editar: true,
  enlace: null,
  ...parte,
});

test("ven todo la jefa, el administrador de contrato y quien administra las cuentas", () => {
  assert.equal(veTodo("jefa_obra", false), true);
  assert.equal(veTodo("administrador_contrato", false), true);
  assert.equal(veTodo("oficina_tecnica", true), true);
  assert.equal(veTodo("oficina_tecnica", false), false);
  assert.equal(veTodo("capataz", false), false);
});

test("el nombre para Storage no lleva tildes ni signos y conserva la extensión", () => {
  assert.equal(nombreSeguro("Contrato Núñez (firmado).pdf"), "Contrato-Nunez-firmado-.pdf");
  assert.equal(nombreSeguro("../../etc/passwd"), "etc-passwd");
  assert.equal(nombreSeguro("¿?"), "archivo");
  const largo = nombreSeguro(`${"a".repeat(150)}.xlsx`);
  assert.equal(largo.length, 100);
  assert.ok(largo.endsWith(".xlsx"));
});

test("tipo en palabras de obra y peso legible", () => {
  assert.equal(tipoLegible("plano.DWG"), "Plano CAD");
  assert.equal(tipoLegible("acta.pdf"), "PDF");
  assert.equal(tipoLegible("foto", "image/heic"), "Imagen");
  assert.equal(tipoLegible("presupuesto.xlsx"), "Planilla");
  assert.equal(tipoLegible("raro.xyz"), "Archivo");
  assert.equal(pesoLegible(500), "500 B");
  assert.equal(pesoLegible(2048), "2 KB");
  assert.equal(pesoLegible(1.5 * 1024 * 1024), "1,5 MB");
  assert.equal(pesoLegible(null), "—");
});

test("la entrada corta en 25 MB y no acepta campos de más", () => {
  const base = { nombre: "acta.pdf", carpeta: "Actas", obra_id: null, trabajador_id: null, tipo: "application/pdf", peso: 1000 };
  assert.equal(EntradaArchivo.safeParse(base).success, true);
  assert.equal(EntradaArchivo.safeParse({ ...base, peso: 26 * 1024 * 1024 }).success, false);
  assert.equal(EntradaArchivo.safeParse({ ...base, nombre: "  " }).success, false);
  assert.equal(EntradaArchivo.safeParse({ ...base, empresa_id: "otra" }).success, false);
  assert.equal(EntradaArchivo.safeParse({ ...base, subido_por: "otro" }).success, false);
});

test("los filtros combinan búsqueda, origen, carpeta, construcción y trabajador; lo más nuevo primero", () => {
  const lista = [
    archivo("a", { carpeta: "Contratos", trabajador: { id: "tra-reyes", nombre: "J. Reyes" }, creado_en: "2026-12-02T10:00:00Z" }),
    archivo("b", { origen: "foto", tipo: "Imagen", carpeta: "Fotos de hallazgos", obra: { id: "o1", nombre: "Los Aromos" } }),
    archivo("c", { nombre: "Charla de seguridad.pdf", carpeta: "Seguridad", creado_en: "2026-12-03T10:00:00Z" }),
  ];
  assert.deepEqual(filtrarArchivos(lista, SIN_FILTRO).map((a) => a.id), ["c", "a", "b"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, texto: "reyes" }).map((a) => a.id), ["a"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, texto: "CHARLA" }).map((a) => a.id), ["c"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, origen: "foto" }).map((a) => a.id), ["b"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, obra: "empresa" }).map((a) => a.id), ["c", "a"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, obra: "o1" }).map((a) => a.id), ["b"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, carpeta: "Contratos" }).map((a) => a.id), ["a"]);
  assert.deepEqual(filtrarArchivos(lista, { ...SIN_FILTRO, trabajador: "tra-reyes" }).map((a) => a.id), ["a"]);
});
