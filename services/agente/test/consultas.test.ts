/** Tarea 3.13: herramientas de solo lectura para responder preguntas de la obra. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { Base, Consultar } from "../src/base.ts";
import { decidir } from "../src/hallazgos.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { andes, chatear, crearBase, dice, jefa, modeloCon } from "./apoyo.ts";

const { pg, base } = await crearBase();

const SANITARIA = { cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000302", trabajador_id: "aaaaaaaa-0000-4000-8000-000000000403" };
const GRUESA = { cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000301", trabajador_id: "aaaaaaaa-0000-4000-8000-000000000401" };
const FILTRACION = {
  frase: "Hay filtración en el baño del 204",
  foto: null,
  tipo: "Filtración",
  codigo_recinto: "D-204-B",
  codigo_partida: "3.2.1",
  prioridad: "amarillo",
  solucion: "Reponer la impermeabilización del baño",
  ...SANITARIA,
};
const BARANDA = {
  frase: "Falta la baranda de la escalera del piso 2",
  foto: null,
  tipo: "Falta baranda",
  codigo_recinto: "ESC-2",
  codigo_partida: "1.4.2",
  prioridad: "rojo",
  solucion: "Cerrar el paso e instalar la baranda",
  ...GRUESA,
};

type Herramientas = Record<string, { execute?: Function; inputSchema: unknown }>;
const ctx = { toolCallId: "1", messages: [], context: {} };

/** Corre una herramienta como la pediría el modelo y devuelve el resultado como objeto, o el error. */
async function usar(nombre: string, entrada: object, con: Base = base) {
  const herramientas = crearHerramientas(con, andes, { frases: [FILTRACION.frase, BARANDA.frase], fotos: [] }) as Herramientas;
  try {
    // Como el SDK: primero valida la entrada con el esquema, que pone los valores por defecto.
    const h = herramientas[nombre]!;
    return await h.execute!((h.inputSchema as { parse: (v: unknown) => unknown }).parse(entrada), ctx);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const idDe = async (codigo: string) =>
  (await pg.query<{ id: string }>("select id from public.hallazgo where codigo = $1 and empresa_id = $2", [codigo, andes.token.empresa_id])).rows[0]!.id;

beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo cascade;");
  // H-001 filtración (amarillo), H-002 baranda (rojo), H-003 filtración rechazada.
  await usar("proponer_hallazgo", FILTRACION);
  await usar("proponer_hallazgo", BARANDA);
  await usar("proponer_hallazgo", { ...FILTRACION, frase: "Hay filtración en el baño del 204", solucion: "Secar el muro y mirar el baño de arriba" });
  await decidir(base, jefa.token, await idDe("H-002"), { accion: "aprobar" });
  await decidir(base, jefa.token, await idDe("H-003"), { accion: "rechazar", motivo: "Repetido con H-001" });
});

test("ver_hallazgo: detalle con asignación, quién decidió, plazo e historial", async () => {
  const h = await usar("ver_hallazgo", { codigo: "h-2" });
  assert.equal(h.codigo, "H-002");
  assert.equal(h.estado, "aprobado");
  assert.equal(h.prioridad, "rojo");
  assert.equal(h.servicio, "a_tiempo");
  assert.deepEqual(h.zona, { codigo: "ESC-2", nombre: "Piso 2 · Escalera", nivel: 2 });
  assert.deepEqual(h.asignacion, { cuadrilla: "Cuadrilla Obra gruesa 2", trabajador: "J. Reyes" });
  assert.equal(h.decidido_por, "Carla Muñoz");
  assert.deepEqual(h.historial.map((r: { quien: string; accion: string }) => [r.accion, r.quien]), [
    ["proponer", "agente"],
    ["aprobar", "Carla Muñoz (jefa_obra)"],
  ]);

  const rechazado = await usar("ver_hallazgo", { codigo: "H-003" });
  assert.equal(rechazado.motivo_decision, "Repetido con H-001");
  assert.equal(rechazado.servicio, null);

  assert.match((await usar("ver_hallazgo", { codigo: "H-099" })).error, /No hay hallazgo H-099 en esta obra/);
});

test("ver_hallazgos: filtra por abiertos, prioridad, servicio, piso y texto, y ordena por urgencia", async () => {
  const codigos = async (entrada: object) => (await usar("ver_hallazgos", entrada)).hallazgos.map((h: { codigo: string }) => h.codigo);

  assert.deepEqual(await codigos({}), ["H-003", "H-002", "H-001"]);
  assert.deepEqual(await codigos({ abiertos: true, orden: "urgentes" }), ["H-002", "H-001"]);
  assert.deepEqual(await codigos({ abiertos: "false" }), ["H-003"]);
  assert.deepEqual(await codigos({ prioridad: "rojo" }), ["H-002"]);
  assert.deepEqual(await codigos({ texto: "J. Reyes" }), ["H-002"]);
  assert.deepEqual(await codigos({ nivel: "2", estado: "propuesto" }), ["H-001"]);
  assert.deepEqual(await codigos({ servicio: "vencido" }), []);

  // Un amarillo de hace 10 días ya venció.
  await pg.query("update public.hallazgo set creado_en = now() - interval '10 days' where codigo = 'H-001'");
  assert.deepEqual(await codigos({ servicio: "vencido" }), ["H-001"]);
  const [h] = (await usar("ver_hallazgos", { servicio: "vencido" })).hallazgos;
  assert.equal(h.trabajador, "M. Rojas");
  assert.equal(h.cuadrilla, "Cuadrilla Sanitaria 1");
});

test("contar_hallazgos: agrupa con el desglose del semáforo, y la carga por trabajador", async () => {
  const porEstado = await usar("contar_hallazgos", { agrupar: "estado" });
  assert.equal(porEstado.total, 3);
  assert.deepEqual(
    porEstado.grupos.map((g: { grupo: string; total: number }) => [g.grupo, g.total]).sort(),
    [["aprobado", 1], ["propuesto", 1], ["rechazado", 1]],
  );

  const carga = await usar("contar_hallazgos", { agrupar: "trabajador", abiertos: true });
  assert.deepEqual(carga.grupos, [
    { grupo: "J. Reyes", total: 1, rojo: 1, amarillo: 0, verde: 0, vencidos: 0 },
    { grupo: "M. Rojas", total: 1, rojo: 0, amarillo: 1, verde: 0, vencidos: 0 },
  ]);

  const porEspecialidad = await usar("contar_hallazgos", { agrupar: "especialidad", prioridad: "amarillo" });
  assert.deepEqual(porEspecialidad.grupos.map((g: { grupo: string }) => g.grupo), ["sanitaria"]);

  assert.equal((await usar("contar_hallazgos", { agrupar: null, dias: "7" })).agrupado_por, "estado");
  assert.match((await usar("contar_hallazgos", { agrupar: "1; drop table public.hallazgo" })).error ?? "", /./);
});

test("ver_registro: lo último primero, con filtros por hallazgo, acción y quién", async () => {
  const todo = await usar("ver_registro", {});
  assert.equal(todo.acciones.length, 5);
  assert.equal(todo.acciones[0].accion, "rechazar");
  assert.equal(todo.acciones[0].por_que, "Repetido con H-001");
  assert.equal(todo.acciones[0].hallazgo, "H-003");

  const personas = await usar("ver_registro", { quien: "persona" });
  assert.deepEqual(personas.acciones.map((a: { accion: string }) => a.accion).sort(), ["aprobar", "rechazar"]);
  assert.deepEqual((await usar("ver_registro", { codigo_hallazgo: "2", accion: "aprobar" })).acciones.map((a: { hallazgo: string }) => a.hallazgo), ["H-002"]);
});

test("ver_obra: resumen de la obra, el equipo y los hallazgos", async () => {
  const obra = await usar("ver_obra", {});
  assert.equal(obra.obra, "Edificio Los Aromos");
  assert.match(obra.ahora, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.ok(obra.pisos.some((p: { nivel: number; recintos: number }) => p.nivel === 2 && p.recintos > 0));
  assert.equal(obra.equipo.cuadrillas, 5);
  assert.equal(obra.equipo.trabajadores, 9);
  assert.deepEqual(
    { ...obra.hallazgos },
    { total: 3, por_aprobar: 1, en_curso: 1, cerrados: 0, rechazados: 1, abiertos_rojo: 1, abiertos_amarillo: 1, abiertos_verde: 0, vencidos: 0, por_vencer: 0 },
  );
});

test("buscar_recintos trae los m² y ver_cuadrillas encuentra a una persona por su nombre", async () => {
  const { recintos } = await usar("buscar_recintos", { texto: "D-204-B", nivel: null });
  assert.deepEqual(recintos, [{ codigo: "D-204-B", nombre: "D-204 · Baño", nivel: 2, m2: 8 }]);

  const { cuadrillas } = await usar("ver_cuadrillas", { especialidad: null, texto: "rojas" });
  assert.deepEqual(cuadrillas.map((c: { nombre: string }) => c.nombre), ["Cuadrilla Sanitaria 1"]);
});

test("las herramientas de consulta corren en una transacción de solo lectura y no escriben", async () => {
  const sentencias: string[] = [];
  const espia: Base = {
    ...base,
    comoUsuario: (token, hacer, actor) =>
      base.comoUsuario(token, (consultar) => hacer(((texto, valores) => (sentencias.push(texto.trim()), consultar(texto, valores))) as Consultar), actor),
  };
  const lecturas: [string, object][] = [
    ["buscar_recintos", {}], ["buscar_partidas", {}], ["ver_cuadrillas", {}], ["ver_hallazgos", {}],
    ["ver_hallazgo", { codigo: "H-001" }], ["contar_hallazgos", {}], ["ver_registro", {}], ["ver_obra", {}], ["buscar_archivos", {}],
  ];
  for (const [nombre, entrada] of lecturas) {
    sentencias.length = 0;
    const r = await usar(nombre, entrada, espia);
    assert.ok(!("error" in r), `${nombre}: ${JSON.stringify(r)}`);
    assert.equal(sentencias[0], "set transaction read only", nombre);
    assert.ok(sentencias.every((s) => /^(set|select)\b/i.test(s)), `${nombre} escribió: ${sentencias.join(" | ")}`);
  }
  // Aunque una consulta intentara escribir, la base la rechaza.
  await assert.rejects(
    base.comoUsuario(andes.token, async (consultar) => {
      await consultar("set transaction read only");
      await consultar("update public.obra set agente_pausado = true where id = $1", [andes.obra_id]);
    }),
    /read-only/,
  );
});

test("una pregunta se responde con las herramientas, sin proponer un hallazgo", async () => {
  const modelo = modeloCon(
    [{ herramienta: "contar_hallazgos", entrada: { agrupar: "prioridad", abiertos: true } }],
    "Hay 1 rojo y 1 amarillo abiertos",
  );
  const r = await chatear(base, modelo, andes, [dice("¿Cuántos hallazgos abiertos hay por prioridad?")]);
  assert.equal(r.status, 200);
  assert.ok(JSON.stringify(modelo.doStreamCalls.at(-1)!.prompt).includes('"grupo":"rojo","total":1'));
  assert.equal((await pg.query("select 1 from public.hallazgo")).rows.length, 3);
});
