import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { API, ErrorApi, type Hallazgo } from "@trenoma/contracts";
import { z } from "zod";
import type { Alcance, Base } from "../src/base.ts";
import { andes, appDe, biobio, bodeguero, crearBase, jefa, jefaBiobio } from "./apoyo.ts";

const { pg, base, sinRls } = await crearBase();
beforeEach(async () => {
  await pg.exec("alter table public.registro disable trigger all; truncate public.registro, public.hallazgo cascade; alter table public.registro enable trigger all; update public.obra set agente_pausado = false;");
});

const a = (n: number) => `aaaaaaaa-0000-4000-8000-000000000${n}`;
const [SANITARIA, ELECTRICA, ROJAS] = [a(302), a(303), a(403)];

async function crear(cambios: Record<string, string | null> = {}, quien = andes): Promise<string> {
  const fila = {
    empresa_id: quien.token.empresa_id, obra_id: quien.obra_id, reportado_por: quien.token.sub, texto: "Filtración", tipo: "Filtración",
    prioridad: "amarillo", solucion_propuesta: "Sellar", cuadrilla_propuesta_id: SANITARIA as string | null, trabajador_propuesto_id: ROJAS as string | null, ...cambios,
  };
  const { rows } = await pg.query<{ id: string }>(
    `insert into public.hallazgo (${Object.keys(fila)}) values (${Object.keys(fila).map((_, i) => `$${i + 1}`)}) returning id`,
    Object.values(fila),
  );
  return rows[0]!.id;
}
const deBiobio = () => crear({ cuadrilla_propuesta_id: null, trabajador_propuesto_id: null }, biobio);

async function pedir(quien: Alcance, metodo: string, ruta: string, cuerpo?: unknown, con: Base = base) {
  const r = await appDe(con, quien).request(ruta, {
    method: metodo,
    ...(cuerpo !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }),
  });
  const json: unknown = await r.json();
  if (r.status !== 200) return { status: r.status, codigo: ErrorApi.parse(json).error.codigo, json };
  return { status: 200, codigo: null, json };
}
const decidir = (quien: Alcance, id: string, decision: unknown, con?: Base) => pedir(quien, "POST", `/api/hallazgos/${id}/decision`, decision, con);
const listar = async <T>(api: { ruta: string; salida: z.ZodType<T> }, quien: Alcance, con?: Base) =>
  api.salida.parse((await pedir(quien, "GET", `${api.ruta}?obra_id=${quien.obra_id}`, undefined, con)).json);

test("aprobar deja la asignación propuesta y queda a nombre de la jefa, no del agente", async () => {
  const id = await crear();
  const h = API.decidir.salida.parse((await decidir(jefa, id, { accion: "aprobar" })).json);
  assert.equal(h.estado, "aprobado");
  assert.equal(h.asignacion!.trabajador!.nombre, "M. Rojas");
  assert.equal(h.aprobado_por!.nombre, "Carla Muñoz");

  assert.equal(API.decidir.salida.parse((await decidir(jefa, id, { accion: "cerrar" })).json).estado, "cerrado");
  const registro = await listar(API.listarRegistro, jefa);
  assert.deepEqual(registro.map((r) => [r.accion, r.quien.tipo === "persona" && r.quien.nombre]).sort(), [["aprobar", "Carla Muñoz"], ["cerrar", "Carla Muñoz"]]);
});

test("cambiar guarda la prioridad, la asignación y el motivo, sin tocar la propuesta", async () => {
  const h = API.decidir.salida.parse(
    (await decidir(jefa, await crear(), { accion: "cambiar", prioridad: "rojo", asignacion: { cuadrilla_id: ELECTRICA, trabajador_id: null }, motivo: "Hay un tablero al lado" })).json,
  );
  assert.deepEqual([h.estado, h.prioridad, h.asignacion!.cuadrilla.id, h.asignacion!.trabajador], ["modificado", "rojo", ELECTRICA, null]);
  assert.equal(h.asignacion_propuesta!.trabajador!.id, ROJAS);
  const [r] = await listar(API.listarRegistro, jefa);
  assert.equal(r!.por_que, "Hay un tablero al lado");

  // Si solo cambia la prioridad, se queda la asignación propuesta.
  const otro = (await decidir(jefa, await crear(), { accion: "cambiar", prioridad: "verde", motivo: "Puede esperar" })).json as Hallazgo;
  assert.equal(otro.asignacion!.trabajador!.id, ROJAS);
});

test("rechaza decisiones que no corresponden", async () => {
  const sinPropuesta = await crear({ cuadrilla_propuesta_id: null, trabajador_propuesto_id: null });
  assert.equal((await decidir(jefa, sinPropuesta, { accion: "aprobar" })).codigo, "estado_invalido");
  assert.equal((await decidir(jefa, sinPropuesta, { accion: "cambiar", prioridad: "rojo", motivo: "x" })).codigo, "entrada_invalida");
  assert.equal((await decidir(jefa, sinPropuesta, { accion: "cerrar" })).codigo, "estado_invalido");
  assert.equal((await decidir(jefa, sinPropuesta, { accion: "rechazar" })).codigo, "entrada_invalida");
  assert.equal((await decidir(jefa, sinPropuesta, { accion: "rechazar", motivo: "Repetido" })).status, 200);
  for (const d of [{ accion: "aprobar" }, { accion: "rechazar", motivo: "x" }, { accion: "cambiar", prioridad: "rojo", motivo: "x" }]) {
    assert.equal((await decidir(jefa, sinPropuesta, d)).codigo, "estado_invalido");
  }
  const id = await crear();
  for (const asignacion of [
    { cuadrilla_id: "bbbbbbbb-0000-4000-8000-000000000302", trabajador_id: null },
    { cuadrilla_id: ELECTRICA, trabajador_id: ROJAS },
  ]) {
    assert.equal((await decidir(jefa, id, { accion: "cambiar", asignacion, motivo: "x" })).codigo, "entrada_invalida");
  }
  assert.equal((await decidir(andes, id, { accion: "aprobar" })).codigo, "sin_permiso");
});

for (const [candado, con] of [["las reglas de la base", base], ["el filtro de las consultas", sinRls]] as const) {
  test(`cada empresa ve y decide solo lo suyo, con ${candado}`, async () => {
    const [id] = [await crear(), await deBiobio()];
    await decidir(jefa, id, { accion: "aprobar" });
    const visto = await listar(API.listarHallazgos, jefaBiobio, con);
    assert.deepEqual(visto.map((h) => h.empresa_id), [biobio.token.empresa_id]);
    assert.deepEqual(await listar(API.listarRegistro, jefaBiobio, con), []);

    assert.equal((await decidir(jefaBiobio, id, { accion: "cerrar" }, con)).codigo, "no_existe");
    for (const ruta of ["hallazgos", "registro", "agente"]) {
      assert.equal((await pedir(jefaBiobio, "GET", `/api/${ruta}?obra_id=${jefa.obra_id}`, undefined, con)).codigo, "no_existe");
    }
    assert.equal((await pedir(jefaBiobio, "PUT", "/api/agente", { obra_id: jefa.obra_id, activo: false }, con)).codigo, "no_existe");
    assert.deepEqual((await pedir(jefa, "GET", `/api/agente?obra_id=${jefa.obra_id}`)).json, { activo: true });
  });
}

test("la lista viene en el orden del día y la ve cualquier rol", async () => {
  const [verde, rojo, rechazado, amarillo] = [await crear({ prioridad: "verde" }), await crear({ prioridad: "rojo" }), await crear({ prioridad: "rojo" }), await crear()];
  await decidir(jefa, rechazado, { accion: "rechazar", motivo: "Repetido" });
  assert.deepEqual((await listar(API.listarHallazgos, bodeguero)).map((h) => h.id), [rojo, amarillo, verde, rechazado]);
});

test("solo la jefa pausa y reanuda, y queda registrado", async () => {
  const pausar = (quien: Alcance, activo: boolean) => pedir(quien, "PUT", "/api/agente", { obra_id: jefa.obra_id, activo, motivo: "Visita" });
  assert.equal((await pausar(andes, false)).codigo, "sin_permiso");
  assert.deepEqual((await pausar(jefa, false)).json, { activo: false });
  assert.deepEqual((await pedir(andes, "GET", `/api/agente?obra_id=${jefa.obra_id}`)).json, { activo: false });
  assert.deepEqual((await pausar(jefa, true)).json, { activo: true });
  const registro = await listar(API.listarRegistro, jefa);
  assert.deepEqual(registro.map((r) => [r.accion, r.quien.tipo, r.por_que]).sort(), [["pausar_agente", "persona", "Visita"], ["reanudar_agente", "persona", "Visita"]]);
});

test("no acepta empresa_id ni obra faltante", async () => {
  assert.equal((await pedir(jefa, "GET", "/api/hallazgos")).codigo, "entrada_invalida");
  assert.equal((await pedir(jefa, "GET", `/api/hallazgos?obra_id=${jefa.obra_id}&empresa_id=x`)).codigo, "entrada_invalida");
  assert.equal((await pedir(jefa, "GET", "/api/otra")).codigo, "no_existe");
});
