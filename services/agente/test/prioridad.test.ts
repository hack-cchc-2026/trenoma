import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { crearHerramientas } from "../src/herramientas.ts";
import { INSTRUCCIONES } from "../src/instrucciones.ts";
import { NIVEL_SERVICIO, PRIORIDAD_MINIMA, revisarPrioridad } from "../src/prioridad.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { andes, crearBase } from "./apoyo.ts";

const { pg, base } = await crearBase();

beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo cascade;");
});

const FRASE = "En el pasillo del piso 2 falta la baranda de la escalera";
const PROPUESTA = {
  frase: FRASE,
  foto: null,
  tipo: "Falta baranda",
  codigo_recinto: "P-201",
  codigo_partida: "1.4.2",
  prioridad: "verde" as "rojo" | "amarillo" | "verde",
  solucion: "Cerrar el paso e instalar la baranda",
  cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000301",
  trabajador_id: "aaaaaaaa-0000-4000-8000-000000000401",
};

async function proponer(cambios: Partial<typeof PROPUESTA> = {}) {
  const { proponer_hallazgo } = crearHerramientas(base, andes, { frases: [FRASE], fotos: [] });
  return (await proponer_hallazgo.execute!({ ...PROPUESTA, ...cambios } as never, { toolCallId: "1", messages: [], context: {} } as never)) as {
    prioridad: string;
    plazo: string;
    aviso?: string;
  };
}

test("los riesgos para las personas nunca quedan bajo rojo", () => {
  for (const tipo of ["Falta baranda", "Vano sin tapar", "Andamio inseguro", "Tablero sin tapa", "Cable expuesto"]) {
    for (const propuesta of ["verde", "amarillo", "rojo"] as const) {
      assert.equal(revisarPrioridad(tipo, propuesta).prioridad, "rojo", `${tipo} ${propuesta}`);
    }
  }
});

test("el código sube la prioridad pero nunca la baja", () => {
  assert.deepEqual(revisarPrioridad("Filtración", "verde"), { prioridad: "amarillo", subida: true, plazo: "esta semana" });
  assert.deepEqual(revisarPrioridad("Filtración", "rojo"), { prioridad: "rojo", subida: false, plazo: "hoy" });
  assert.deepEqual(revisarPrioridad("Mancha en muro", "verde"), { prioridad: "verde", subida: false, plazo: "leve" });
  assert.deepEqual(revisarPrioridad("Mancha en muro", "rojo"), { prioridad: "rojo", subida: false, plazo: "hoy" });
});

test("los pisos usan solo tipos que existen y los plazos calzan con el semáforo", () => {
  for (const tipo of Object.keys(PRIORIDAD_MINIMA)) assert.ok((NOMBRES_TIPOS as readonly string[]).includes(tipo), tipo);
  assert.deepEqual(
    Object.fromEntries(Object.entries(NIVEL_SERVICIO).map(([c, n]) => [c, n.plazo])),
    { rojo: "hoy", amarillo: "esta semana", verde: "leve" },
  );
});

test("las instrucciones explican los colores y los pisos", () => {
  for (const texto of ["# Cómo elegir la prioridad", "rojo (hoy)", "amarillo (esta semana)", "verde (leve)", "Falta baranda", "Filtración"]) {
    assert.ok(INSTRUCCIONES.includes(texto), texto);
  }
});

test("si el modelo propone verde una baranda faltante, se guarda en rojo y se le avisa", async () => {
  const r = await proponer();
  assert.equal(r.prioridad, "rojo");
  assert.equal(r.plazo, "hoy");
  assert.match(r.aviso ?? "", /de verde a rojo/);

  const { rows } = await pg.query<{ prioridad: string }>("select prioridad from public.hallazgo");
  assert.deepEqual(rows, [{ prioridad: "rojo" }]);
  const registro = await pg.query<{ que: string }>("select que from public.registro");
  assert.deepEqual(registro.rows, [{ que: "propuso H-001" }]);
});

test("si la prioridad ya alcanza, se guarda tal cual y sin aviso", async () => {
  const r = await proponer({ prioridad: "rojo" });
  assert.equal(r.prioridad, "rojo");
  assert.equal(r.aviso, undefined);
});
