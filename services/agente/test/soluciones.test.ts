import assert from "node:assert/strict";
import { test } from "node:test";
import { crearHerramientas } from "../src/herramientas.ts";
import { PRIORIDAD_MINIMA } from "../src/prioridad.ts";
import { conProteccion, fallaDeSolucion, PAUTAS, textoPauta } from "../src/soluciones.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { andes, biobio, crearBase, DEMO } from "./apoyo.ts";

const { pg, base, sinRls } = await crearBase(DEMO);
const FRASE = "Falta la baranda en el pasillo del segundo piso";
const armar = (quien = andes, con = base) => crearHerramientas(con, quien, { frases: [FRASE], fotos: [] });
const usar = (h: ReturnType<typeof armar>, nombre: "ver_soluciones" | "proponer_hallazgo", entrada: unknown) =>
  h[nombre].execute!(entrada as never, { toolCallId: "t", messages: [], context: {} } as never) as Promise<any>;
const BARANDA = {
  frase: FRASE, foto: null, tipo: "Falta baranda", codigo_recinto: "P-201", codigo_partida: "1.4.2", prioridad: "rojo",
  cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000301", trabajador_id: "aaaaaaaa-0000-4000-8000-000000000401",
};

test("cada pauta pasa las mismas reglas que se le exigen al modelo", () => {
  for (const tipo of NOMBRES_TIPOS) {
    const { primero, pasos, comprobar } = PAUTAS[tipo];
    const solucion = `${primero}. ${pasos}. ${comprobar}.`;
    assert.equal(fallaDeSolucion(tipo, solucion, ""), null, tipo);
    if (PRIORIDAD_MINIMA[tipo] === "rojo") assert.equal(conProteccion(tipo, "rojo", solucion).agregado, null, tipo);
    assert.ok(textoPauta(tipo).length < 400, tipo);
  }
});

test("rechaza soluciones vagas, normas, costos y medidas inventadas", () => {
  for (const vaga of ["Reparar", "Revisar y reparar la filtración", "Arreglar el problema pronto", "Solucionar la filtración de la zona"]) {
    assert.match(fallaDeSolucion("Filtración", vaga, "") ?? "", /muy general.*Pauta/, vaga);
  }
  const con = (extra: string, dicho = "") => fallaDeSolucion("Falta baranda", `Cerrar el paso e instalar la baranda ${extra}`, dicho);
  for (const malo of ["según NCh 997", "según la norma 2458", "según D.S. 594", "por $40.000"]) assert.match(con(malo) ?? "", /normas y los costos/, malo);
  assert.match(con("de 1,2 m de alto") ?? "", /Quita "1,2 m"/);
  assert.match(con("en 2 horas") ?? "", /2 horas/);
  assert.equal(con("corrida 3 cm", "quedó corrida como 3cm"), null, "lo que dijo la persona sí se puede repetir");
  assert.equal(con("del piso 2, en el D-204"), null, "los pisos y recintos no son medidas");
});

test("en rojo siempre se parte por proteger; si falta, lo agrega el código", () => {
  assert.equal(conProteccion("Tablero sin tapa", "rojo", "Instalar la tapa del tablero").solucion.startsWith("Cortar la energía del tablero"), true);
  assert.equal(conProteccion("Grieta", "rojo", "Picar el muro y rellenar").agregado, "Cerrar el paso y señalizar la zona");
  assert.equal(conProteccion("Falta baranda", "rojo", "Señalizar el borde e instalar la baranda").agregado, null);
  assert.equal(conProteccion("Mancha en muro", "verde", "Lijar y pintar el paño").agregado, null);
});

test("ver_soluciones: la pauta y lo que ya decidió la jefa en esa obra, sin propuestas ni otra empresa", async () => {
  const r = await usar(armar(), "ver_soluciones", { tipo: "Filtración" });
  assert.deepEqual(r.pauta, PAUTAS["Filtración"]);
  assert.deepEqual(r.anteriores.map((a: any) => [a.codigo, a.estado]), [["H-001", "cerrado"], ["H-007", "modificado"]]);
  assert.match(r.anteriores[1].motivo_jefa, /S\. Fuentes/);
  assert.deepEqual((await usar(armar(), "ver_soluciones", { tipo: "Grieta" })).anteriores, [], "H-009 sigue propuesto");
  for (const con of [base, sinRls]) {
    assert.deepEqual((await usar(armar(biobio, con), "ver_soluciones", { tipo: "Filtración" })).anteriores, [], "lo de Andes no se ve");
  }
});

test("proponer_hallazgo: devuelve la solución vaga con la pauta, agrega la protección y no pierde el reporte", async () => {
  const h = armar();
  await assert.rejects(usar(h, "proponer_hallazgo", { ...BARANDA, solucion: "Reparar la baranda" }), /Pauta para "Falta baranda"/);
  const bien = await usar(h, "proponer_hallazgo", { ...BARANDA, solucion: "Instalar una baranda provisoria firme en el pasillo" });
  assert.match(bien.solucion, /^Cerrar el paso y señalizar el borde\. Instalar una baranda/);
  assert.match(bien.aviso, /Se agregó/);
  const { rows } = await pg.query<{ s: string }>("select solucion_propuesta as s from public.hallazgo where codigo = $1 and obra_id = $2", [bien.codigo, andes.obra_id]);
  assert.equal(rows[0]!.s, bien.solucion);

  // Un modelo que no sabe corregirse: a la tercera se guarda igual, con la protección adelante.
  const terco = armar();
  for (let i = 0; i < 2; i++) await assert.rejects(usar(terco, "proponer_hallazgo", { ...BARANDA, solucion: "Reparar" }));
  assert.match((await usar(terco, "proponer_hallazgo", { ...BARANDA, solucion: "Reparar" })).solucion, /^Cerrar el paso.*Reparar\. Normativa: NCh 1258/);
});
