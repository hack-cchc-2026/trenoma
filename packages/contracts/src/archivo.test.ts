import assert from "node:assert/strict";
import { test } from "node:test";
import { hallazgos, registro } from "./ejemplos.ts";
import { API, ArchivoObra, calzaBusqueda, diaChile, Documento, documentoDeHallazgo, documentoDelDia, documentosDe, idDocumento, leerIdDocumento, rutaLegible, ubicarArchivo } from "./index.ts";

const donde = (p: Partial<Parameters<typeof ubicarArchivo>[0]>) => rutaLegible(ubicarArchivo({ origen: "subido", nombre: "a.pdf", ...p }));

test("cada archivo tiene una sola carpeta: manda el trabajador, después el tipo de plano y después lo que escribió la persona", () => {
  const reyes = { id: "t-1", nombre: "J. Reyes" };
  assert.equal(donde({ carpeta: "Contratos", trabajador: reyes }), "Trabajadores › J. Reyes");
  assert.equal(donde({ nombre: "licencia.dwg", trabajador: reyes }), "Trabajadores › J. Reyes");
  assert.equal(donde({ nombre: "Piso 1.DWG" }), "Planos › CAD (DWG y DXF)");
  assert.equal(donde({ nombre: "torre.ifc" }), "Planos › Modelos BIM");
  assert.equal(donde({ carpeta: "planos aprobados" }), "Planos › Láminas y PDF");
  assert.equal(donde({ carpeta: "Planillas" }), "Documentos › De la empresa › Planillas");
  assert.equal(donde({}), "Documentos › De la empresa");
  assert.equal(donde({ origen: "foto" }), "Fotos de hallazgos");
  assert.equal(donde({ origen: "ia", clase: "diario" }), "Documentos › Del agente › Reportes diarios");
});

test("el buscador no exige tildes, plurales ni palabras como «de»", () => {
  assert.ok(calzaBusqueda("contratos de núñez", "Contrato C. Nunez.pdf"));
  assert.ok(calzaBusqueda("exámenes", "Examen de altura"));
  assert.ok(!calzaBusqueda("contrato vega", "Contrato C. Núñez"));
  assert.ok(calzaBusqueda("de", "Plan de izaje"));
});

test("hay un documento por hallazgo y uno por día, con la forma del contrato", () => {
  const docs = documentosDe(hallazgos);
  const dias = new Set(hallazgos.map((h) => `${h.obra_id}:${diaChile(h.creado_en)}`));
  assert.equal(docs.length, hallazgos.length + dias.size);
  for (const d of docs) ArchivoObra.parse(d);
  const propuesto = hallazgos.find((h) => h.estado === "propuesto")!;
  const suyo = docs.find((d) => d.id.endsWith(idDocumento(propuesto)))!;
  assert.match(suyo.nombre, /^Propuesta H-/);
  assert.equal(suyo.ruta.at(-1)!.id, "propuesta");
});

test("el documento dice si es propuesta, separa la normativa y trae la historia en orden", () => {
  for (const h of hallazgos) {
    const d = Documento.parse(documentoDeHallazgo(h, { registro: registro.filter((r) => r.hallazgo_id === h.id) }));
    assert.equal(d.es_propuesta, h.estado === "propuesto");
  }
  const h = { ...hallazgos[0]!, solucion_propuesta: "Cortar el agua. Normativa: DS 594, art. 37 (lo que exige)." };
  const secciones = documentoDeHallazgo(h).secciones;
  assert.equal(secciones.find((s) => s.titulo.startsWith("Solución"))!.texto, "Cortar el agua.");
  assert.equal(secciones.find((s) => s.titulo.startsWith("Normativa"))!.texto, "DS 594, art. 37 (lo que exige).");
});

test("el reporte diario junta solo lo de ese día en Chile, lo rojo primero", () => {
  const base = hallazgos[0]!;
  const lista = [
    { ...base, id: "a", codigo: "H-1", prioridad: "verde" as const, creado_en: "2026-12-19T12:00:00Z" },
    { ...base, id: "b", codigo: "H-2", prioridad: "rojo" as const, creado_en: "2026-12-20T02:30:00Z" }, // 23:30 del 19 en Chile
    { ...base, id: "c", codigo: "H-3", prioridad: "rojo" as const, creado_en: "2026-12-20T04:00:00Z" },
  ];
  const d = Documento.parse(documentoDelDia("2026-12-19", lista));
  assert.deepEqual(d.secciones.find((s) => s.titulo === "Qué se reportó")!.lista.map((x) => x.documento_id), ["hallazgo-b", "hallazgo-a"]);
  assert.equal(documentoDelDia("2026-12-18", lista), null);
});

test("ids de documento y entradas de la API", () => {
  assert.deepEqual(leerIdDocumento("hallazgo-h-1"), { hallazgo_id: "h-1" });
  assert.deepEqual(leerIdDocumento("dia-2026-12-19"), { dia: "2026-12-19" });
  for (const malo of ["dia-ayer", "dia-2026-13-40", "hallazgo-", "otro"]) assert.equal(leerIdDocumento(malo), null, malo);
  assert.ok(API.listarArchivos.entrada.safeParse({ obra_id: "o", texto: "x", carpeta: "planos" }).success);
  assert.ok(!API.listarArchivos.entrada.safeParse({ obra_id: "o", empresa_id: "e" }).success);
  assert.ok(!API.listarArchivos.entrada.safeParse({ obra_id: "o", carpeta: "secretos" }).success);
});
