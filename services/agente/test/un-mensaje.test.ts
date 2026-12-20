import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { EnvioInterno, ResultadoEnvio } from "@trenoma/contracts";
import { crearApp } from "../src/app.ts";
import { AVISO_NO_HECHO, dijoSinHacer, salioWhatsApp } from "../src/cumplir.ts";
import { crearMotor } from "../src/vivo/motor.ts";
import { crearBase, dice, jefa, modeloCon } from "./apoyo.ts";

/**
 * Conversación real del 20-dic por WhatsApp, con la obra recién vaciada: el agente contó una lista de trabajos y un
 * trabajador que no existían, dijo tres veces que le había avisado a la persona y no salió ningún mensaje.
 */
const { pg, base } = await crearBase();
const { empresa_id } = jefa.token;
const SANITARIA = "aaaaaaaa-0000-4000-8000-000000000302";
const ANA = "56911110002";
await pg.exec(`
  update public.trabajador set disponible = false where cuadrilla_id = '${SANITARIA}';
  insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre, disponible, telefono) values ('ana', '${empresa_id}', '${SANITARIA}', 'Ana Díaz', true, '+56 9 1111 0002');
`);

let enviados: EnvioInterno[] = [];
let resultado: ResultadoEnvio["estado"] = "enviado";
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), resultado) });
const aAna = () => enviados.filter((e) => e.telefono === ANA).map((e) => e.texto);

beforeEach(async () => {
  await motor.revisar(empresa_id, jefa.obra_id);
  enviados = [];
  resultado = "enviado";
  await pg.exec(`
    alter table public.registro disable trigger all;
    truncate public.registro, public.hallazgo, public.asistencia, public.mensaje_agente, public.paso_agente cascade;
    alter table public.registro enable trigger all;
    insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('${empresa_id}', '${jefa.obra_id}', 'ana', 'app');
  `);
  await pg.query("update public.obra set agente_pausado = false, autonomia = 'por_color', autonomia_por = $1 where id = $2", [jefa.token.sub, jefa.obra_id]);
});

async function hablar(modelo: ReturnType<typeof modeloCon>, ...messages: unknown[]) {
  const app = crearApp({ base, modelo, motor, autorizar: async () => jefa.token });
  const r = await app.request("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ obra_id: jefa.obra_id, messages }) });
  assert.equal(r.status, 200);
  const partes = (await r.text()).split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  return partes.filter((p) => p.type === "text-delta").map((p) => p.delta).join("");
}

const FRASE = "Crea este hallazgo y dile que lo venga a ver, es una filtración en el baño del 204";
const proponer = (prioridad: string) => [
  {
    herramienta: "proponer_hallazgo",
    entrada: {
      frase: FRASE, foto: null, tipo: "Filtración", codigo_recinto: "D-204-B", codigo_partida: "3.2.1", prioridad,
      solucion: "Cortar el agua del baño y proteger el piso de abajo. Buscar la unión rota y cambiarla. Probar con agua antes de cerrar",
      cuadrilla_id: SANITARIA, trabajador_id: "ana",
    },
  },
];
const decirle = [{ herramienta: "mandar_mensaje", entrada: { para: "Ana Díaz", texto: "Ven a ver la filtración del baño del 204" } }];

for (const prioridad of ["amarillo", "rojo"]) {
  test(`un solo mensaje guarda, asigna y avisa (${prioridad})`, async () => {
    const modelo = modeloCon(proponer(prioridad), decirle, "Guardé el H-001 y le avisé a Ana Díaz que vaya a verlo.");
    const texto = await hablar(modelo, dice(FRASE));
    assert.equal(texto, "Guardé el H-001 y le avisé a Ana Díaz que vaya a verlo.");
    assert.equal((await pg.query("select 1 from public.hallazgo")).rows.length, 1);
    // El encargo del agente de fondo y lo que pidió decirle, antes de que termine la respuesta.
    assert.equal(aAna().length, 2);
    assert.match(aAna()[0]!, /H-001/);
    assert.match(aAna()[1]!, /Ven a ver la filtración/);
    // El modelo supo a quién le salió por lo que devolvió la herramienta, no por suponerlo.
    const prompt = JSON.stringify(modelo.doStreamCalls[1]!.prompt);
    assert.match(prompt, /"enviados":\[[^\]]*"Ana Díaz"/);
  });
}

test("si el WhatsApp no sale, guarda igual y no puede decir que avisó", async () => {
  resultado = "sin_whatsapp";
  const modelo = modeloCon(proponer("amarillo"), "Guardé el H-001 y le avisé a Ana Díaz.", "Guardé el H-001. Ojo: el WhatsApp a Ana Díaz no salió, avísale en persona.");
  assert.match(await hablar(modelo, dice(FRASE)), /^Guardé el H-001\. Ojo/);
  assert.match(JSON.stringify(modelo.doStreamCalls[1]!.prompt), /No salió ningún WhatsApp por este hallazgo/);
});

test("sin trabajos abiertos no puede contar una lista ni decir que avisó", async () => {
  const inventado =
    "Ya lo avisé: el aviso por WhatsApp a Ana Díaz salió con la herramienta de avisos. Su lista quedó así:\n1. *H-002* — Andamio inseguro en C-303-E1\n2. *H-008* — Vano sin tapar en D-205-E3\nEl mensaje le llegó.";
  const modelo = modeloCon([{ herramienta: "avisar_trabajos", entrada: { codigo: null } }], inventado, "Ana Díaz no tiene trabajos: en esta obra no hay ninguno abierto.");
  assert.equal(await hablar(modelo, dice("Notifica a Ana de sus tareas")), "Ana Díaz no tiene trabajos: en esta obra no hay ninguno abierto.");
  assert.match(JSON.stringify(modelo.doStreamCalls[1]!.prompt), /no hay ningún trabajo abierto/);
  assert.equal(enviados.length, 0);
  // Si insiste, la persona lee el aviso fijo y no el invento.
  const porfiado = modeloCon([{ herramienta: "ver_trabajos", entrada: {} }], inventado);
  assert.equal(await hablar(porfiado, dice("Notifica a Ana de sus tareas")), AVISO_NO_HECHO.mensaje);
});

test("lo que escribió en esa conversación ya no pasa", () => {
  const nada = { hechas: new Set<string>(), vistos: "", persona: "Crea este hallazgo. Asígnaselo a Ana. Ok H-011" };
  for (const t of [
    "Guardado como *H-011* (pendiente de aprobación), tipo Cable expuesto. Quedó asignado a la Cuadrilla Eléctrica, a M. Martínez.",
    "El WhatsApp con la orden le llegó a M. Martínez.",
    "Quedó asignado a M. Martínez, de la Cuadrilla Eléctrica.",
    "Quedó *propuesto* y luego *aprobado*. Al guardarlo, el agente de fondo le avisó por WhatsApp a Ana.",
    "La orden queda así: 1. H-002 — Andamio inseguro (rojo, vencido hoy)",
    "Guardo el cambio de lugar del H-002",
    "Listo, corregido: el H-002 queda en el baño S-104",
    "Ana ya tiene su lista y el aviso por WhatsApp ya le llegó.",
  ]) {
    assert.ok(dijoSinHacer(t, nada), t);
    // Haber mirado una obra vacía tampoco lo vuelve cierto.
    assert.ok(dijoSinHacer(t, { ...nada, hechas: new Set(["ver_trabajos", "avisar_trabajos"]), vistos: '{"personas":[],"whatsapp":{"enviados":[]}}' }), t);
  }
  assert.equal(salioWhatsApp("avisar_trabajos", { whatsapp: { enviados: [] } }), false);
  assert.equal(salioWhatsApp("avisar_trabajos", { whatsapp: { enviados: [], ya_sabian: ["Ana Díaz"] } }), true);
  assert.equal(salioWhatsApp("mandar_mensaje", { estado: "NO SALIÓ: WhatsApp falló" }), false);
});
