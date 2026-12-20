import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { EnvioInterno } from "@trenoma/contracts";
import type { Alcance } from "../src/base.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { crearMotor } from "../src/vivo/motor.ts";
import { andes, biobio, bodeguero, crearBase, jefa, jefaBiobio } from "./apoyo.ts";

// Tareas programadas (0013): recordatorio, revisión de lo vencido y resumen diario. Salen a su hora por WhatsApp desde el
// latido del agente de fondo, y nada lee ni escribe otra empresa.
const { pg, base } = await crearBase();
const a = (n: number) => `aaaaaaaa-0000-4000-8000-000000000${n}`;
const NUNEZ = a(406);
const ROJAS = a(403);
const TEL = { nunez: "56911110006", rojas: "56911110003", henriquez: "56922220001" };
await pg.exec(`
  update public.trabajador set telefono = '+56 9 1111 0006' where id = '${NUNEZ}';
  update public.trabajador set telefono = '+56 9 1111 0003' where id = '${ROJAS}';
  update public.trabajador set telefono = '+56 9 2222 0001' where id = 'bbbbbbbb-0000-4000-8000-000000000401';
  update public.trabajador set telefono = null where id = '${a(401)}';
`);

let enviados: EnvioInterno[] = [];
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), "enviado") });

async function usar(nombre: string, entrada: unknown, quien: Alcance): Promise<Record<string, unknown> | string> {
  const h = crearHerramientas(base, quien, { frases: [], fotos: [] }, () => {}, motor)[nombre as "programar_tarea"] as unknown as {
    execute: Function;
    inputSchema: { parse: Function };
  };
  try {
    return await h.execute(h.inputSchema.parse(entrada), { toolCallId: "1", messages: [], context: {} });
  } catch (e) {
    return `error: ${(e as Error).message}`;
  }
}

/** Hace como que ya llegó la hora de todas las tareas activas. La regla de la base no deja a nadie mover la hora: aquí se salta. */
async function llegaLaHora(proxima = "now() - interval '1 minute'") {
  await pg.exec(`
    begin;
    set local session_replication_role = replica;
    update public.tarea_agente set proxima = ${proxima} where activa;
    commit;
  `);
}

const fila = async (numero: number, empresa = andes.token.empresa_id) =>
  (
    await pg.query<{ activa: boolean; hora: string; futura: boolean; ultima_vez: string | null }>(
      `select activa, to_char(proxima at time zone 'America/Santiago', 'HH24:MI') as hora, proxima > now() as futura, ultima_vez::text
       from public.tarea_agente where empresa_id = $1 and numero = $2`,
      [empresa, numero],
    )
  ).rows[0]!;

const fecha = async (dias: number) =>
  (await pg.query<{ f: string }>(`select to_char((now() at time zone 'America/Santiago')::date + $1::int, 'YYYY-MM-DD') as f`, [dias])).rows[0]!.f;

beforeEach(async () => {
  await pg.exec("truncate public.tarea_agente; delete from public.mensaje_agente;");
  enviados = [];
});

test("recordatorio: «recuérdale a Núñez mañana a las 8 lo del H-001» sale a esa hora, una sola vez, con el nombre de quien lo pidió", async () => {
  const r = (await usar("programar_tarea", { tipo: "recordatorio", para: "Núñez", hora: "8", dia: "mañana", texto: "Revisar lo del H-001" }, andes)) as Record<string, string>;
  assert.equal(r.tarea, "T-1", JSON.stringify(r));
  assert.equal(r.para, "C. Núñez");
  assert.equal(r.primera_vez, `${await fecha(1)} 08:00`);
  assert.equal(r.repite, "una vez");

  await motor.latido();
  assert.deepEqual(enviados, [], "todavía no es la hora");

  await llegaLaHora();
  await motor.latido();
  assert.deepEqual(enviados, [{ empresa_id: andes.token.empresa_id, telefono: TEL.nunez, texto: "Recordatorio de Pedro Soto: Revisar lo del H-001" }]);
  assert.equal((await fila(1)).activa, false);

  await motor.latido();
  assert.equal(enviados.length, 1, "no se repite");
});

test("«recuérdame…» le escribe a quien lo pide", async () => {
  const r = (await usar("programar_tarea", { tipo: "recordatorio", para: null, hora: "15:00", dia: "mañana", texto: "Llamar al proveedor de cerámica" }, jefa)) as Record<string, string>;
  assert.equal(r.para, "Carla Muñoz");
  await llegaLaHora();
  await motor.latido();
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0]!.usuario_id, jefa.token.sub);
  assert.match(enviados[0]!.texto, /^Recordatorio de Carla Muñoz: Llamar al proveedor/);
});

test("resumen: «mándame todos los días a las 18:00 cómo quedó la obra» sale y queda para mañana a las 18:00", async () => {
  const r = (await usar("programar_tarea", { tipo: "resumen", hora: "18:00", cada_minutos: 1440 }, jefa)) as Record<string, string>;
  assert.equal(r.repite, "todos los días");
  assert.equal(r.para, "Carla Muñoz");

  // Como si la de las 18:00 de anteayer no hubiera salido: sale una sola y queda para las 18:00 que vienen.
  await llegaLaHora("proxima - interval '2 days'");
  await motor.latido();
  assert.equal(enviados.length, 1, JSON.stringify(enviados));
  const [m] = enviados;
  assert.equal(m!.usuario_id, jefa.token.sub);
  assert.equal(m!.empresa_id, jefa.token.empresa_id);
  assert.match(m!.texto, /^Resumen de Edificio Los Aromos · /);
  assert.match(m!.texto, /Por aprobar: \d+/);

  const t = await fila(1);
  assert.equal(t.activa, true);
  assert.equal(t.futura, true);
  assert.equal(t.hora, "18:00", "sigue a la misma hora de Chile");
  assert.ok(t.ultima_vez);

  await motor.latido();
  assert.equal(enviados.length, 1, "hasta mañana no sale de nuevo");
});

test("revisión: «cada 2 horas revisa lo vencido» le escribe a quien lo tiene y le cuenta a quien lo pidió", async () => {
  // Un amarillo aprobado a M. Rojas hace 10 días: está vencido.
  const { rows } = await pg.query<{ id: string; codigo: string }>(
    `insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, tipo, prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id,
                                  cuadrilla_id, trabajador_id, estado, aprobado_por, aprobado_en, creado_en)
     values ($1, $2, $3, 'Gotea la llave del baño', 'Filtración', 'amarillo', 'Cambiar la llave.', $4, $5, $4, $5, 'aprobado', $6, now(), now() - interval '10 days')
     returning id, codigo`,
    [andes.token.empresa_id, andes.obra_id, andes.token.sub, a(302), ROJAS, jefa.token.sub],
  );
  const vencido = rows[0]!;

  const r = (await usar("programar_tarea", { tipo: "revision", hora: "10:00", cada_minutos: 120 }, jefa)) as Record<string, string>;
  assert.equal(r.repite, "cada 2 horas", JSON.stringify(r));

  await llegaLaHora();
  await motor.latido();
  const aRojas = enviados.find((e) => e.telefono === TEL.rojas);
  assert.ok(aRojas, JSON.stringify(enviados));
  assert.match(aRojas!.texto, new RegExp(`${vencido.codigo} ya está vencido`));
  const aJefa = enviados.find((e) => e.usuario_id === jefa.token.sub);
  assert.match(aJefa!.texto, new RegExp(`Le escribí a M\\. Rojas \\(${vencido.codigo}\\)`));
  assert.ok(enviados.every((e) => e.empresa_id === andes.token.empresa_id));

  const t = await fila(1);
  assert.equal(t.activa, true);
  assert.equal(t.futura, true);

});

test("cada empresa ve, cancela y recibe solo lo suyo", async () => {
  await usar("programar_tarea", { tipo: "recordatorio", para: "C. Núñez", hora: "9:00", dia: "mañana", texto: "SECRETO-ANDES" }, jefa);
  const deBiobio = (await usar("programar_tarea", { tipo: "recordatorio", para: "F. Henríquez", hora: "9:00", dia: "mañana", texto: "SECRETO-BIOBIO" }, jefaBiobio)) as Record<string, string>;
  assert.equal(deBiobio.tarea, "T-1", "la numeración es por obra");

  // Ni con el nombre de alguien de otra empresa.
  assert.match(String(await usar("programar_tarea", { tipo: "recordatorio", para: "F. Henríquez", hora: "9:00", dia: "mañana", texto: "hola" }, jefa)), /No hay nadie con ese nombre/);

  const vista = JSON.stringify(await usar("ver_tareas", {}, jefaBiobio));
  assert.ok(vista.includes("SECRETO-BIOBIO") && !vista.includes("SECRETO-ANDES"), vista);
  assert.deepEqual(await usar("cancelar_tarea", { tarea: "T-1" }, jefaBiobio), { cancelada: "T-1", que_sigue: "Dile que quedó cancelada y que no va a salir más." });
  assert.equal((await fila(1)).activa, true, "cancelar en Biobío no toca la de Andes");
  assert.equal((await fila(1, biobio.token.empresa_id)).activa, false);

  // Directo en la base: otra empresa no la lee, no la crea a nombre de Andes, no la cancela, y su agente no la corre.
  const ajenas = await base.comoUsuario(jefaBiobio.token, (q) => q("select id from public.tarea_agente where empresa_id = $1", [andes.token.empresa_id]));
  assert.deepEqual(ajenas, []);
  await assert.rejects(
    base.comoUsuario(jefaBiobio.token, (q) =>
      q(
        `insert into public.tarea_agente (empresa_id, obra_id, numero, creada_por, tipo, usuario_id, proxima) values ($1, $2, 99, $3, 'resumen', $3, now())`,
        [andes.token.empresa_id, andes.obra_id, jefaBiobio.token.sub],
      ),
    ),
  );
  const cambiadas = await base.comoAgente(biobio.token.empresa_id, (q) => q("update public.tarea_agente set activa = false where empresa_id = $1 returning id", [andes.token.empresa_id]));
  assert.deepEqual(cambiadas, []);
  const vistas = await base.comoAgente(biobio.token.empresa_id, (q) => q("select * from app.obras_con_tareas()"));
  assert.deepEqual(vistas, [], "con empresa no ve la lista de obras de todas");

  await llegaLaHora();
  await motor.latido();
  assert.deepEqual(enviados, [{ empresa_id: andes.token.empresa_id, telefono: TEL.nunez, texto: "Recordatorio de Carla Muñoz: SECRETO-ANDES" }]);
});

test("solo la jefa de obra y el capataz programan; el capataz cancela solo las suyas", async () => {
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "18:00" }, bodeguero)), /^error: Solo la jefa de obra o el capataz/);
  assert.match(String(await usar("ver_tareas", {}, bodeguero)), /^error: Solo la jefa de obra o el capataz/);

  await usar("programar_tarea", { tipo: "resumen", hora: "18:00", cada_minutos: 1440 }, jefa);
  await usar("programar_tarea", { tipo: "recordatorio", para: "M. Rojas", hora: "7:30", dia: "mañana", texto: "Traer el taladro" }, andes);
  const lista = (await usar("ver_tareas", {}, andes)) as { tareas: { tarea: string; la_pidio: string; repite: string }[] };
  assert.deepEqual(
    lista.tareas.map((t) => [t.tarea, t.la_pidio]).sort(),
    [
      ["T-1", "Carla Muñoz"],
      ["T-2", "Pedro Soto"],
    ],
  );

  assert.match(String(await usar("cancelar_tarea", { tarea: 1 }, andes)), /la programó otra persona/);
  assert.equal((await fila(1)).activa, true);
  assert.match(JSON.stringify(await usar("cancelar_tarea", { tarea: "t2" }, andes)), /"cancelada":"T-2"/);
  assert.match(JSON.stringify(await usar("cancelar_tarea", { tarea: 1 }, jefa)), /"cancelada":"T-1"/);
  assert.match(String(await usar("cancelar_tarea", { tarea: 1 }, jefa)), /ya no está activa/);

  // En la base, una persona solo la cancela: no le cambia la hora ni la reactiva.
  await pg.exec("truncate public.tarea_agente");
  await usar("programar_tarea", { tipo: "resumen", hora: "18:00", cada_minutos: 1440 }, jefa);
  await assert.rejects(base.comoUsuario(jefa.token, (q) => q("update public.tarea_agente set proxima = now() where numero = 1")), /solo se cancela/);
  assert.deepEqual(await base.comoUsuario(bodeguero.token, (q) => q("update public.tarea_agente set activa = false where numero = 1 returning id")), []);
  assert.equal((await fila(1)).activa, true);
});

test("horas, repeticiones y tope", async () => {
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "00:00", dia: "hoy" }, jefa)), /Esa hora ya pasó: ahora son las/);
  assert.match(String(await usar("programar_tarea", { tipo: "revision", hora: "10:00", cada_minutos: 5 }, jefa)), /desde cada 30 minutos/);
  assert.match(String(await usar("programar_tarea", { tipo: "recordatorio", para: "M. Rojas", hora: "10:00", texto: "" }, jefa)), /Falta qué hay que recordarle/);
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "10:00", dia: "el lunes" }, jefa)), /El día va como/);
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "25:00" }, jefa)), /^error: .*08:00/s);
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "18:00", empresa_id: biobio.token.empresa_id }, jefa)), /^error: /, "no acepta empresa");
  assert.match(String(await usar("programar_tarea", { tipo: "recordatorio", para: "J. Reyes", hora: "10:00", texto: "hola" }, jefa)), /no tiene celular/);

  const r = (await usar("programar_tarea", { tipo: "resumen", hora: "6 pm", dia: await fecha(2) }, jefa)) as Record<string, string>;
  assert.equal(r.primera_vez, `${await fecha(2)} 18:00`);

  for (let i = 0; i < 9; i++) await usar("programar_tarea", { tipo: "resumen", hora: "18:00", cada_minutos: 1440 }, jefa);
  assert.match(String(await usar("programar_tarea", { tipo: "resumen", hora: "18:00" }, jefa)), /Ya hay 10 tareas programadas/);
});

test("sin la migración 0013 en la base, el latido sigue revisando y despachando las obras", async () => {
  const sinTareas = await crearBase();
  await sinTareas.pg.exec(`
    drop function app.obras_con_tareas();
    drop table public.tarea_agente;
    update public.trabajador set telefono = '+56 9 1111 0006' where id = '${NUNEZ}';
    insert into public.mensaje_agente (empresa_id, obra_id, trabajador_id, texto) values ('${andes.token.empresa_id}', '${andes.obra_id}', '${NUNEZ}', 'Sigue saliendo');
    update public.obra set autonomia = 'aprobacion', autonomia_por = '${jefa.token.sub}' where id = '${andes.obra_id}';
  `);
  const salen: EnvioInterno[] = [];
  const otro = crearMotor({ base: sinTareas.base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (salen.push(e), "enviado") });
  await otro.latido();
  assert.ok(salen.some((e) => e.texto === "Sigue saliendo"), JSON.stringify(salen));
});
