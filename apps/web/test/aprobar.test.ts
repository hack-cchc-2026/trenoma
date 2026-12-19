import { cuadrillas, hallazgos } from "@trenoma/contracts/ejemplos";
import type { Encargo, Hallazgo } from "@trenoma/contracts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { crearVistaEjemplo, sincronizarEjemplo } from "../src/lib/agente/ejemplo.ts";
import { armarCambio } from "../src/lib/hallazgos/decidir.ts";
import { propuestasDe } from "../src/lib/hallazgos/propuestas.ts";
import { filtrarReportes, reportesDe, SIN_FILTRO_REPORTES } from "../src/lib/hallazgos/reportes.ts";

const buscar = (codigo: string) => hallazgos.find((h) => h.codigo === codigo)!;
const baranda = buscar("H-031"); // rojo, propuesto, para J. Reyes
const ventana = buscar("H-032"); // amarillo, propuesto, sin cuadrilla
const vista = crearVistaEjemplo();
const base = vista.encargos[0]!; // H-031, por aprobar
const rojas = { id: "tra-rojas", nombre: "M. Rojas" };
const deRojas = cuadrillas.find((c) => c.trabajadores.some((t) => t.id === rojas.id))!;
const AHORA = new Date("2026-12-19T10:00:00-03:00");

const encargo = (h: Hallazgo, cambios: Partial<Encargo> = {}): Encargo => ({
  ...base,
  id: `enc-${h.id}`,
  hallazgo: { ...base.hallazgo, id: h.id, codigo: h.codigo, tipo: h.tipo, prioridad: h.prioridad },
  ...cambios,
});
const aprobado: Hallazgo = {
  ...baranda,
  estado: "aprobado",
  asignacion: baranda.asignacion_propuesta,
  aprobado_por: { id: "usr-carla", nombre: "Carla Muñoz" },
  aprobado_en: "2026-12-19T09:00:00-03:00",
};

test("la propuesta muestra a quien eligió el agente después, no al del reporte", () => {
  const { propuestas, reemplazos } = propuestasDe([ventana, baranda], [encargo(baranda, { trabajador: rojas })], cuadrillas, []);
  assert.deepEqual(propuestas.map((p) => p.hallazgo.codigo), ["H-031", "H-032"]);
  assert.deepEqual(propuestas[0]!.hallazgo.asignacion_propuesta, { cuadrilla: { id: deRojas.id, nombre: deRojas.nombre }, trabajador: rojas });
  assert.equal(propuestas[0]!.guardada, baranda.asignacion_propuesta);
  assert.equal(propuestas[1]!.encargo, null);
  assert.equal(reemplazos.length, 0);
});

test("un hallazgo sin cuadrilla propuesta se puede aprobar cuando el agente ya encontró a alguien", () => {
  const { propuestas } = propuestasDe([ventana], [encargo(ventana, { trabajador: rojas })], cuadrillas, []);
  assert.equal(propuestas[0]!.hallazgo.asignacion_propuesta?.trabajador?.nombre, "M. Rojas");
  // Sin la lista de cuadrillas igual dice a quién se aprueba.
  const sinLista = propuestasDe([ventana], [encargo(ventana, { trabajador: rojas })], [], vista.personas).propuestas[0]!;
  assert.equal(sinLista.hallazgo.asignacion_propuesta?.cuadrilla.nombre, deRojas.nombre);
});

test("cambiar solo el color guarda a la persona que se estaba viendo", () => {
  const [p] = propuestasDe([baranda], [encargo(baranda, { trabajador: rojas })], cuadrillas, []).propuestas;
  const visto = { cuadrillaId: deRojas.id, trabajadorId: rojas.id, motivo: "Ya hay cinta" };
  assert.deepEqual(armarCambio(p!.hallazgo, { ...visto, prioridad: "amarillo" }, p!.guardada).decision, {
    accion: "cambiar",
    prioridad: "amarillo",
    asignacion: { cuadrilla_id: deRojas.id, trabajador_id: rojas.id },
    motivo: "Ya hay cinta",
  });
  assert.match(armarCambio(p!.hallazgo, { ...visto, prioridad: "rojo" }, p!.guardada).errores!.general!, /No cambiaste nada/);
  // Vuelve a la persona del reporte: es un cambio para quien mira, aunque el servicio ya la tenga.
  const a = baranda.asignacion_propuesta!;
  const vuelta = armarCambio(p!.hallazgo, { prioridad: "rojo", cuadrillaId: a.cuadrilla.id, trabajadorId: a.trabajador!.id, motivo: "La conoce" }, p!.guardada);
  assert.deepEqual(vuelta.decision, { accion: "cambiar", asignacion: { cuadrilla_id: a.cuadrilla.id, trabajador_id: a.trabajador!.id }, motivo: "La conoce" });
});

test("solo es cambio de persona si el agente la propuso después de aprobarse", () => {
  const nuevo = encargo(baranda, { trabajador: rojas, creado_en: "2026-12-19T09:30:00-03:00" });
  const viejo = { ...nuevo, creado_en: "2026-12-19T08:30:00-03:00" };
  assert.equal(propuestasDe([aprobado], [nuevo], cuadrillas, []).reemplazos.length, 1);
  assert.equal(propuestasDe([aprobado], [viejo], cuadrillas, []).reemplazos.length, 0);
  assert.match(reportesDe([aprobado], [nuevo], AHORA)[0]!.avance, /Se propone a M\. Rojas de reemplazo/);
  assert.equal(reportesDe([aprobado], [viejo], AHORA)[0]!.avance, "Asignado a J. Reyes.");
});

test("los reportes van del más nuevo al más antiguo y dicen en qué van", () => {
  const lista = reportesDe(hallazgos, vista.encargos, AHORA);
  assert.equal(lista.length, hallazgos.length);
  const fechas = lista.map((r) => Date.parse(r.hallazgo.creado_en));
  assert.deepEqual(fechas, [...fechas].sort((a, b) => b - a));
  const avance = (codigo: string) => lista.find((r) => r.hallazgo.codigo === codigo)!.avance;
  assert.equal(avance("H-031"), "Se propone a J. Reyes. Espera decisión.");
  assert.equal(avance("H-032"), "Espera decisión. Falta elegir a quién.");
  assert.equal(avance("H-029"), "M. Rojas dice que terminó. Falta cerrarlo.");
  assert.equal(avance("H-030"), "Se rechazó.");
  assert.match(avance("H-028"), /^Se cerró: 17 dic 18:50\.$/);
  for (const [estado, frase] of [["en_fila", "Está en la fila de J. Reyes."], ["enviado", "J. Reyes todavía no responde."], ["aceptado", "J. Reyes lo está haciendo."]] as const) {
    assert.equal(reportesDe([aprobado], [encargo(baranda, { estado })], AHORA)[0]!.avance, frase);
  }
});

test("los reportes se buscan sin tildes y se filtran por estado y prioridad", () => {
  const lista = reportesDe(hallazgos, vista.encargos, AHORA);
  const codigos = (f: Partial<typeof SIN_FILTRO_REPORTES>) => filtrarReportes(lista, { ...SIN_FILTRO_REPORTES, ...f }).map((r) => r.hallazgo.codigo);
  assert.equal(codigos({}).length, hallazgos.length);
  assert.deepEqual(codigos({ texto: "FILTRACION", etapa: "en_trabajo" }), ["H-029"]);
  assert.deepEqual(codigos({ etapa: "propuesto", prioridad: "rojo" }), ["H-031"]);
  assert.deepEqual(codigos({ texto: "reyes", etapa: "propuesto" }), ["H-031"]);
});

test("modo de ejemplo: lo decidido en Aprobar o en el plano pone al día los encargos", () => {
  const estado = (h: Hallazgo) => {
    const v = crearVistaEjemplo();
    sincronizarEjemplo(v, h);
    return v.encargos.find((e) => e.id === "enc-1")?.estado;
  };
  assert.equal(estado(aprobado), "enviado");
  assert.equal(estado({ ...aprobado, estado: "modificado", asignacion: { ...aprobado.asignacion!, trabajador: rojas } }), "cancelado");
  assert.equal(estado({ ...baranda, estado: "rechazado" }), "cancelado");
  const v = crearVistaEjemplo();
  sincronizarEjemplo(v, { ...buscar("H-029"), estado: "cerrado", cerrado_en: AHORA.toISOString() });
  assert.equal(v.encargos.some((e) => e.hallazgo.codigo === "H-029"), false);
});
