import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { EnvioInterno, ResultadoEnvio } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { crearApp } from "../src/app.ts";
import type { Alcance } from "../src/base.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { INSTRUCCIONES } from "../src/instrucciones.ts";
import { crearMotor, type Motor } from "../src/vivo/motor.ts";
import { andes, biobio, crearBase, dice, jefa, modeloCon } from "./apoyo.ts";

/** El agente del chat le pide al de fondo que avise, y sabe contar cómo va cada persona. */

const { pg, base } = await crearBase();
const { empresa_id } = andes.token;
const SANITARIA = "aaaaaaaa-0000-4000-8000-000000000302";
const ANA = "56911110002";
// Solo Ana puede tomar lo sanitario.
await pg.exec(`
  update public.trabajador set disponible = false where cuadrilla_id = '${SANITARIA}';
  insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre, disponible, telefono) values ('ana', '${empresa_id}', '${SANITARIA}', 'Ana Díaz', true, '+56 9 1111 0002');
`);

let enviados: EnvioInterno[] = [];
let resultado: ResultadoEnvio["estado"] = "enviado";
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), resultado) });
const aAna = () => enviados.filter((e) => e.telefono === ANA).map((e) => e.texto);

beforeEach(async () => {
  await motor.revisar(empresa_id, andes.obra_id);
  enviados = [];
  resultado = "enviado";
  await pg.exec(`
    alter table public.registro disable trigger all;
    truncate public.registro, public.hallazgo, public.asistencia, public.mensaje_agente, public.paso_agente cascade;
    alter table public.registro enable trigger all;
    update public.obra set agente_pausado = false, autonomia = 'apagado', autonomia_por = null;
    insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('${empresa_id}', '${andes.obra_id}', 'ana', 'whatsapp');
  `);
  await modo("por_color");
});
const modo = (autonomia: string) => pg.query("update public.obra set autonomia = $1, autonomia_por = $2 where id = $3", [autonomia, jefa.token.sub, andes.obra_id]);
const reportar = async (prioridad: string) =>
  (
    await pg.query<{ codigo: string }>(
      `insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, tipo, prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id)
       values ($1, $2, $3, 'Gotea', 'Filtración', $4, 'Cambiar el sifón', $5, 'ana') returning codigo`,
      [empresa_id, andes.obra_id, andes.token.sub, prioridad, SANITARIA],
    )
  ).rows[0]!.codigo;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function usar(nombre: "avisar_trabajos" | "ver_trabajos", entrada: object = {}, quien: Alcance = andes, con: Motor | undefined = motor): Promise<any> {
  const h = crearHerramientas(base, quien, { frases: [], fotos: [] }, () => {}, con)[nombre] as unknown as { inputSchema: { parse: (v: unknown) => unknown }; execute: Function };
  return h.execute(h.inputSchema.parse(entrada), { toolCallId: "1", messages: [], context: {} });
}
const lista = (r: { personas: { lista: { codigo: string; estado: string }[] }[] }) => r.personas.flatMap((p) => p.lista.map((e) => [e.codigo, e.estado]));

test("avisar a toda la obra asigna, ordena por prioridad y escribe, y dice lo que hizo", async () => {
  const verde = await reportar("verde");
  const amarillo = await reportar("amarillo");
  const r = await usar("avisar_trabajos");
  assert.deepEqual(lista(r), [[amarillo, "se le pidió y no ha respondido"], [verde, "en su lista"]]);
  assert.equal(r.personas[0].aviso, "se le mandó por WhatsApp");
  assert.equal(aAna().length, 1);
  assert.match(aAna()[0]!, new RegExp(`te toca \\*${amarillo}[\\s\\S]*1\\. ${amarillo}[\\s\\S]*2\\. ${verde}`));
  assert.ok(r.hizo_ahora.some((p: { que: string }) => p.que === `Le encargó ${amarillo} a Ana Díaz`));

  // Pedirlo otra vez no repite mensajes.
  assert.match((await usar("avisar_trabajos")).hizo_ahora, /^Nada nuevo/);
  assert.equal(aAna().length, 1);
});

test("con un código le insiste a quien lo tiene, sin llenarlo de mensajes", async () => {
  const codigo = await reportar("amarillo");
  await usar("avisar_trabajos", { codigo });
  assert.equal(aAna().length, 1, "recién avisada: no se repite");
  assert.match((await usar("avisar_trabajos", { codigo })).detalle, /ya se le escribió hace menos de 10 minutos/);

  const pasan = () => pg.exec("update public.mensaje_agente set creado_en = creado_en - interval '11 min'; update public.encargo set estado = 'aceptado'");
  await pasan();
  const r = await usar("avisar_trabajos", { codigo: codigo.replace("H-00", "h ") });
  assert.deepEqual(r.hizo_ahora, [{ que: `Le insistió a Ana Díaz por ${codigo}`, por_que: "Lo pidió Pedro Soto." }]);
  assert.match(aAna()[1]!, /¿cómo vas con/);
  assert.equal(aAna().length, 2);
});

test("lo rojo no lo aprueba: dice que espera a la jefa y cómo responder", async () => {
  const codigo = await reportar("rojo");
  const r = await usar("avisar_trabajos", { codigo });
  assert.deepEqual(r.esperan_a_la_jefa.map((e: { codigo: string; persona: string }) => [e.codigo, e.persona]), [[codigo, "Ana Díaz"]]);
  assert.match(r.esperan_a_la_jefa[0].falta, new RegExp(`OK ${codigo}`));
  assert.equal(r.personas[0].lista[0].que, "proteger la zona");
  assert.deepEqual((await pg.query("select estado, trabajador_id from public.hallazgo")).rows, [{ estado: "propuesto", trabajador_id: null }]);
});

test("en solo propone, en pausa o sin agente de fondo no le escribe a nadie y lo dice", async () => {
  const codigo = await reportar("amarillo");
  await modo("apagado");
  await assert.rejects(usar("avisar_trabajos"), /Solo propone/);
  const r = await usar("ver_trabajos");
  assert.match(r.como_trabaja, /^Solo propone/);
  assert.deepEqual(r.sin_persona.map((h: { codigo: string }) => h.codigo), [codigo]);

  await modo("por_color");
  await pg.query("update public.obra set agente_pausado = true where id = $1", [andes.obra_id]);
  await assert.rejects(usar("avisar_trabajos"), /pausó el agente/);
  assert.match((await usar("ver_trabajos")).como_trabaja, /^En pausa/);
  const sinMotor = crearHerramientas(base, andes, { frases: [], fotos: [] }).avisar_trabajos as unknown as { execute: Function };
  await assert.rejects(sinMotor.execute({ codigo: null }, {}), /no puede avisar/);
  assert.equal(enviados.length, 0);
});

test("si no le llega el WhatsApp, dice que hay que avisarle en persona", async () => {
  resultado = "sin_whatsapp";
  const codigo = await reportar("amarillo");
  const r = await usar("avisar_trabajos", { codigo });
  assert.match(r.personas[0].aviso, /no le llegó/);
  assert.match(r.detalle, /hay que avisarle en persona/);
  // No puede decir a la vez que se le pidió y que no le llegó, ni contar que avisó.
  assert.deepEqual(lista(r), [[codigo, "falta avisarle"]]);
  assert.match(r.no_le_llego, /^Ana Díaz: .*no salió/);
});

test("si insiste y tampoco sale, no dice que le avisó", async () => {
  const codigo = await reportar("amarillo");
  resultado = "sin_whatsapp";
  await usar("avisar_trabajos");
  await pg.query("update public.mensaje_agente set creado_en = creado_en - interval '1 hour'");
  const r = await usar("avisar_trabajos", { codigo });
  assert.match(r.no_le_llego, /No digas que se le avisó/);
  resultado = "enviado";
  await pg.query("update public.mensaje_agente set creado_en = creado_en - interval '1 hour'");
  assert.equal((await usar("avisar_trabajos", { codigo })).no_le_llego, undefined);
});

test("ver_trabajos filtra por persona o código, y otra empresa no ve ni avisa nada", async () => {
  const codigo = await reportar("amarillo");
  await usar("avisar_trabajos");
  assert.equal((await usar("ver_trabajos", { texto: "ana diaz" })).personas.length, 1);
  assert.equal((await usar("ver_trabajos", { texto: codigo })).personas.length, 1);
  assert.equal((await usar("ver_trabajos", { texto: "Pérez" })).personas.length, 0);

  await pg.query("update public.obra set autonomia = 'por_color', autonomia_por = $1 where id = $2", ["bbbbbbbb-0000-4000-8000-000000000101", biobio.obra_id]);
  const antes = enviados.length;
  assert.deepEqual((await usar("ver_trabajos", {}, biobio)).personas, []);
  await assert.rejects(usar("avisar_trabajos", { codigo }, biobio), /No hay hallazgo/);
  await assert.rejects(usar("avisar_trabajos", {}, { token: andes.token, obra_id: biobio.obra_id }), /No se encontró la obra/);
  assert.equal(enviados.length, antes);
});

test("por el chat: el modelo tiene la herramienta, la usa y el mensaje sale", async () => {
  const codigo = await reportar("amarillo");
  const modelo = modeloCon([{ herramienta: "avisar_trabajos", entrada: { codigo: null } }], "Le avisé a Ana Díaz.");
  const app = crearApp({
    base, modelo, motor,
    autorizar: async (_, roles) => {
      if (!roles.includes(jefa.token.rol)) throw new ErrorSesion("sin_permiso", "no");
      return jefa.token;
    },
  });
  const r = await app.request("/api/chat", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ obra_id: jefa.obra_id, messages: [dice("Avísales a todos lo que tienen que hacer, por prioridad")] }),
  });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Le avisé a Ana Díaz/);
  assert.equal(aAna().length, 1);
  assert.match(JSON.stringify(modelo.doStreamCalls[1]!.prompt), new RegExp(`Le encargó ${codigo} a Ana Díaz`));
});

test("las instrucciones dicen que puede avisar, y nombran solo herramientas que existen", () => {
  const nombres = Object.keys(crearHerramientas(base, andes, { frases: [], fotos: [] }));
  assert.match(INSTRUCCIONES, /Sí puedes avisarle a la gente y ordenar/);
  for (const [nombre] of INSTRUCCIONES.matchAll(/\b(?:ver|buscar|contar|avisar|proponer)_[a-z]+/g)) assert.ok(nombres.includes(nombre), nombre);
  for (const nombre of nombres) assert.ok(INSTRUCCIONES.includes(nombre), `las instrucciones no nombran ${nombre}`);
});

test("al proponer dice qué pasa después, según cuánto hace solo el agente", async () => {
  const casos = [["apagado", "amarillo", /Espera a la jefa/], ["aprobacion", "amarillo", /pide el visto bueno/], ["por_color", "amarillo", /sin esperar a la jefa/], ["por_color", "rojo", /proteja la zona/]] as const;
  for (const [autonomia, prioridad, espera] of casos) {
    await modo(autonomia);
    const h = crearHerramientas(base, andes, { frases: ["Gotea el 204"], fotos: [] }, () => {}, motor).proponer_hallazgo as unknown as { execute: Function };
    const r = await h.execute(
      { frase: "Gotea el 204", foto: null, tipo: "Filtración", codigo_recinto: "D-204-B", codigo_partida: "3.2.1", prioridad, solucion: "Cortar el agua del baño. Cambiar el sifón roto. Probar con agua que no gotee.", cuadrilla_id: SANITARIA, trabajador_id: "ana" },
      { toolCallId: "1", messages: [], context: {} },
    );
    assert.match(r.que_sigue, espera);
  }
});
