import assert from "node:assert/strict";
import { test } from "node:test";
import type { EnvioInterno } from "@trenoma/contracts";
import type { Alcance } from "../src/base.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { crearMotor } from "../src/vivo/motor.ts";
import { andes, biobio, crearBase, jefa } from "./apoyo.ts";

// ver_obras, ver_personas, cambiar_obra y mandar_mensaje: nunca salen de la empresa, y los celulares solo para la jefa.
const { pg, base } = await crearBase();
const a = (n: number) => `aaaaaaaa-0000-4000-8000-000000000${n}`;
const TORRE_NORTE = a(902);
await pg.exec(`
  update public.trabajador set telefono = '+56 9 1111 0001' where id = '${a(403)}';
  update public.trabajador set telefono = null where id = '${a(401)}';
  insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('${TORRE_NORTE}', '${andes.token.empresa_id}', 'Torre Norte', 'aaaaaaaa-0000-4000-8000-000000000003');
`);

const enviados: EnvioInterno[] = [];
/** Cuentas cuyo celular el puente no encuentra (registrado en otra cuenta u otra empresa): responde sin_whatsapp. */
const sinCelular = new Set<string>();
let caido = false;
const motor = crearMotor({
  base,
  respiroMs: 0,
  modeloPara: async () => null,
  enviar: async (e) => {
    if (caido) throw new Error("puente caído");
    if (e.usuario_id && sinCelular.has(e.usuario_id)) return "sin_whatsapp";
    enviados.push(e);
    return "enviado";
  },
});

async function usar(nombre: string, entrada: unknown, quien: Alcance): Promise<Record<string, unknown> | string> {
  const h = crearHerramientas(base, quien, { frases: [], fotos: [] }, () => {}, motor)[nombre as "ver_obras"] as unknown as {
    execute: Function;
    inputSchema: { parse: Function };
  };
  try {
    return await h.execute(h.inputSchema.parse(entrada), { toolCallId: "1", messages: [], context: {} });
  } catch (e) {
    return `error: ${(e as Error).message}`;
  }
}

test("ver_obras lista solo las obras de la empresa y marca la de la conversación", async () => {
  const r = (await usar("ver_obras", {}, andes)) as { obras: { nombre: string; es_esta: boolean }[] };
  assert.deepEqual(
    r.obras.map((o) => [o.nombre, o.es_esta]),
    [
      ["Edificio Los Aromos", true],
      ["Torre Norte", false],
    ],
  );
  const otra = (await usar("ver_obras", {}, biobio)) as { obras: { nombre: string }[] };
  assert.ok(!otra.obras.some((o) => o.nombre === "Torre Norte" || o.nombre === "Edificio Los Aromos"));
});

test("ver_personas: la jefa ve roles, correos y celulares; el capataz, sin celulares ni correos", async () => {
  const deJefa = JSON.stringify(await usar("ver_personas", { texto: "" }, jefa));
  assert.match(deJefa, /"nombre":"Pedro Soto","rol":"capataz","correo":"pedro@andes-sur.example"/);
  assert.match(deJefa, /"nombre":"M. Rojas".*"celular":"\+56 9 1111 0001"/);
  assert.ok(!deJefa.includes("Luis Espinoza"), "nada de otra empresa");

  const deCapataz = JSON.stringify(await usar("ver_personas", { texto: "rojas" }, andes));
  assert.match(deCapataz, /M\. Rojas/);
  assert.ok(!deCapataz.includes("1111 0001") && !deCapataz.includes("@andes-sur"), deCapataz);
});

test("cambiar_obra: solo la jefa, solo obras de su empresa, y devuelve lo que tiene por aprobar", async () => {
  const r = (await usar("cambiar_obra", { nombre: "torre norte" }, jefa)) as { obra_id: string; obra: string; por_aprobar: unknown[] };
  assert.equal(r.obra_id, TORRE_NORTE);
  assert.equal(r.obra, "Torre Norte");
  assert.deepEqual(r.por_aprobar, []);

  assert.match(String(await usar("cambiar_obra", { nombre: "Torre Norte" }, andes)), /^error: Solo la jefa/);
  // Una obra de otra empresa es como una que no existe.
  const ajena = await pg.query<{ nombre: string }>("select nombre from public.obra where empresa_id = $1 limit 1", [biobio.token.empresa_id]);
  assert.match(String(await usar("cambiar_obra", { nombre: ajena.rows[0]!.nombre }, jefa)), /^error: Ninguna obra/);
});

test("mandar_mensaje deja un WhatsApp con el nombre de quien lo pide, solo a gente de la obra o la empresa", async () => {
  const r = (await usar("mandar_mensaje", { para: "M. Rojas", texto: "Pasa por bodega a buscar la llave de paso" }, jefa)) as { para: string };
  assert.equal(r.para, "M. Rojas");
  await motor.revisar(jefa.token.empresa_id, jefa.obra_id);
  const salio = enviados.find((e) => e.texto.includes("llave de paso"));
  assert.ok(salio, JSON.stringify(enviados));
  assert.equal(salio!.texto, "Mensaje de Carla Muñoz: Pasa por bodega a buscar la llave de paso");
  assert.equal(salio!.empresa_id, jefa.token.empresa_id);

  // Sin celular, de otra empresa o ambiguo: no sale nada y se dice por qué.
  assert.match(String(await usar("mandar_mensaje", { para: "J. Reyes", texto: "hola" }, jefa)), /no tiene celular/);
  assert.match(String(await usar("mandar_mensaje", { para: "Luis Espinoza", texto: "hola" }, jefa)), /No hay nadie con ese nombre/);
});

test("mandar_mensaje no manda más de 3 en una respuesta", async () => {
  const h = crearHerramientas(base, jefa, { frases: [], fotos: [] }, () => {}, motor).mandar_mensaje as unknown as { execute: Function };
  const opciones = { toolCallId: "1", messages: [], context: {} };
  for (let i = 0; i < 3; i++) await h.execute({ para: "M. Rojas", texto: `aviso ${i}` }, opciones);
  await assert.rejects(h.execute({ para: "M. Rojas", texto: "aviso 4" }, opciones), /Ya mandaste 3/);
});

test("mandar_mensaje dice si de verdad salió: a una cuenta sin celular registrado o con WhatsApp caído, NO SALIÓ", async () => {
  const { rows } = await pg.query<{ id: string; nombre: string }>("select id, nombre from public.usuario where empresa_id = $1 and id <> $2 and activo order by nombre limit 1", [jefa.token.empresa_id, jefa.token.sub]);
  const cuenta = rows[0]!;
  sinCelular.add(cuenta.id);
  const antes = enviados.length;
  const r = (await usar("mandar_mensaje", { para: cuenta.nombre, texto: "Manda la foto del hallazgo" }, jefa)) as { estado: string; que_sigue: string };
  assert.match(r.estado, /^NO SALIÓ/);
  assert.match(r.que_sigue, /no tiene celular registrado en Ajustes/);
  assert.equal(enviados.length, antes);
  const { rows: cola } = await pg.query<{ estado: string }>("select estado from public.mensaje_agente where usuario_id = $1 order by creado_en desc limit 1", [cuenta.id]);
  assert.equal(cola[0]!.estado, "sin_whatsapp", "queda anotado como no enviado");
  sinCelular.clear();

  caido = true;
  const f = (await usar("mandar_mensaje", { para: "M. Rojas", texto: "hola" }, jefa)) as { estado: string; que_sigue: string };
  caido = false;
  assert.match(f.estado, /^NO SALIÓ/);
  assert.match(f.que_sigue, /No digas que lo mandaste/);

  const ok = (await usar("mandar_mensaje", { para: "M. Rojas", texto: "ahora sí" }, jefa)) as { estado: string };
  assert.equal(ok.estado, "enviado por WhatsApp");
  assert.equal(enviados.at(-1)!.texto, "Mensaje de Carla Muñoz: ahora sí");
});
