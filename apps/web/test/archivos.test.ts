import assert from "node:assert/strict";
import { test } from "node:test";
import { ubicarArchivo } from "@trenoma/contracts";
import { archivosDeRespuesta, archivosHallados, sinMarkdown } from "../src/lib/chat/archivos.ts";
import {
  archivosEn,
  buscarArchivos,
  buscarCarpetas,
  claveDeRuta,
  datosDeCarpeta,
  deObra,
  EntradaArchivo,
  nombreSeguro,
  pesoLegible,
  rutaDeClave,
  subcarpetas,
  tipoLegible,
  veTodo,
  type ArchivoVista,
} from "../src/lib/archivos/reglas.ts";

const archivo = (id: string, parte: Partial<ArchivoVista>): ArchivoVista => ({
  ruta: ubicarArchivo({ origen: "subido", nombre: `${id}.pdf`, ...parte }),
  hallazgo: null,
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

const REYES = { id: "tra-reyes", nombre: "J. Reyes" };
const VEGA = { id: "tra vega/1", nombre: "L. Vega" };
const lista = [
  archivo("a", { carpeta: "Contratos", trabajador: REYES, creado_en: "2026-12-02T10:00:00Z" }),
  archivo("b", { origen: "foto", tipo: "Imagen", obra: { id: "o1", nombre: "Los Aromos" } }),
  archivo("c", { nombre: "Charla.pdf", carpeta: "Seguridad", creado_en: "2026-12-03T10:00:00Z" }),
  archivo("d", { carpeta: "Planos" }),
  archivo("e", {}),
];
const ids = (l: ArchivoVista[]) => l.map((a) => a.id);
const nombres = (l: ReturnType<typeof subcarpetas>) => l.map((c) => `${c.ruta.at(-1)!.nombre} ${c.total}`);

test("la entrada muestra siempre las mismas carpetas, con cuántos archivos tienen", () => {
  assert.deepEqual(nombres(subcarpetas(lista, [], [])), ["Trabajadores 1", "Documentos 2", "Planos 1", "Fotos de hallazgos 1"]);
  assert.deepEqual(ids(archivosEn(lista, [])), []);
});

test("cada trabajador tiene su carpeta aunque esté vacía, y cada archivo aparece en un solo lugar", () => {
  const gente = [VEGA, REYES];
  const [trabajadores, documentos] = subcarpetas(lista, [], gente);
  assert.deepEqual(nombres(subcarpetas(lista, trabajadores!.ruta, gente)), ["J. Reyes 1", "L. Vega 0"]);
  const empresa = subcarpetas(lista, documentos!.ruta, gente)[0]!;
  assert.deepEqual(nombres(subcarpetas(lista, empresa.ruta, gente)), ["Seguridad 1"]);
  assert.deepEqual(ids(archivosEn(lista, empresa.ruta)), ["e"]);
  const vistos: string[] = [];
  const recorrer = (ruta: ArchivoVista["ruta"]) => {
    vistos.push(...ids(archivosEn(lista, ruta)));
    for (const c of subcarpetas(lista, ruta, gente)) recorrer(c.ruta);
  };
  recorrer([]);
  assert.deepEqual(vistos.sort(), ["a", "b", "c", "d", "e"]);
});

test("la dirección guarda la carpeta, y si ya no existe abre la anterior", () => {
  const gente = [VEGA];
  const ruta = [{ id: "trabajadores", nombre: "Trabajadores" }, VEGA];
  assert.deepEqual(rutaDeClave(claveDeRuta(ruta), lista, gente), ruta);
  assert.deepEqual(rutaDeClave("trabajadores/otro", lista, gente), [ruta[0]]);
  assert.deepEqual(rutaDeClave("%E0%A4%A", lista, gente), []);
  assert.deepEqual(rutaDeClave(null, lista, gente), []);
});

test("el buscador mira en todas las carpetas y encuentra también las carpetas", () => {
  assert.deepEqual(ids(buscarArchivos(lista, "reyes")), ["a"]);
  assert.deepEqual(ids(buscarArchivos(lista, "CHARLAS de seguridad")), ["c"]);
  assert.deepEqual(ids(buscarArchivos(lista, "aromos")), ["b"]);
  assert.deepEqual(nombres(buscarCarpetas(lista, "vega", [VEGA])), ["L. Vega 0"]);
  assert.deepEqual(ids(deObra(lista, "o1")), ["b"]);
  assert.deepEqual(ids(deObra(lista, "empresa")), ["a", "c", "d", "e"]);
});

test("subir parte con la carpeta abierta", () => {
  const de = (clave: string) => datosDeCarpeta(rutaDeClave(clave, lista, [REYES]));
  assert.deepEqual(de("trabajadores/tra-reyes"), { carpeta: "General", trabajador_id: "tra-reyes" });
  assert.deepEqual(de("planos/cad"), { carpeta: "Planos", trabajador_id: null });
  assert.deepEqual(de("documentos/empresa/Seguridad"), { carpeta: "Seguridad", trabajador_id: null });
  assert.deepEqual(de("documentos/ia/informe"), { carpeta: "General", trabajador_id: null });
});

test("el chat solo enlaza archivos de la app", () => {
  const con = (enlace: string) => archivosHallados({ archivos: [{ nombre: "x", carpeta: "y", enlace }] }).length;
  for (const bueno of ["/db?archivo=1", "/plano/cad?obra=1&id=2", "/db/documento/hallazgo-1?obra=2"]) assert.equal(con(bueno), 1, bueno);
  for (const malo of ["https://otro.example/db?x", "//otro.example?x", "javascript:alert(1)", "/ajustes?x", "/db/documento/../../x?y"]) assert.equal(con(malo), 0, malo);
  assert.deepEqual(archivosHallados({ error: "x" }), []);
});

test("con varias búsquedas, el chat deja abrir los archivos que nombra la respuesta", () => {
  const hallado = (nombre: string, n: number) => ({ nombre, carpeta: "c", enlace: `/db?archivo=${n}` });
  const busquedas = [{ archivos: [hallado("Informe H-001 · Terminación dañada", 1), hallado("Otro", 2)] }, { archivos: [hallado("planta.dwg", 3), hallado("Otro", 2)] }];
  const nombres = (texto: string) => archivosDeRespuesta(busquedas, texto).map((a) => a.nombre);
  // Así contestó Gemini en la obra de prueba: antes solo salía el botón de la segunda búsqueda.
  assert.deepEqual(nombres('Está el *"Informe H-001 · Terminación dañada"* y el plano **`planta.dwg`**.'), ["Informe H-001 · Terminación dañada", "planta.dwg"]);
  assert.deepEqual(nombres("Encontré tres archivos"), ["Informe H-001 · Terminación dañada", "Otro", "planta.dwg"]);
  assert.deepEqual(archivosDeRespuesta([], "nada"), []);
});

test("el chat muestra la respuesta sin marcas de Markdown", () => {
  assert.equal(sinMarkdown('Está en **Documentos › Del agente** (con el nombre *"Informe"*).'), 'Está en Documentos › Del agente (con el nombre "Informe").');
  assert.equal(sinMarkdown("## Planos\n* **`a_1.dwg`**\n* b"), "Planos\n- a_1.dwg\n- b");
  assert.equal(sinMarkdown("Son 2 * 3 * 4 m y el R-101"), "Son 2 * 3 * 4 m y el R-101");
});
