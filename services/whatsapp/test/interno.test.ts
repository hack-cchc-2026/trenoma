import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ErrorSesion } from "@trenoma/login";
// El agente real con su motor, y el puente real. Lo único simulado es WhatsApp y el modelo.
import { crearApp } from "../../agente/src/app.ts";
import { crearEnviar } from "../../agente/src/vivo/enviar.ts";
import { crearMotor } from "../../agente/src/vivo/motor.ts";
import { andes, crearBase, jefa, modeloCon } from "../../agente/test/apoyo.ts";
import { leerContactos } from "../src/contactos.ts";
import { crearHttp } from "../src/http.ts";
import { crearInterno } from "../src/interno.ts";
import { crearNumeros } from "../src/numeros.ts";
import { crearPuente, TEXTOS } from "../src/puente.ts";
import type { Supabase } from "../src/supabase.ts";

const SECRETO = "secreto-de-prueba";
const [CARLA, ROJAS, NADIE] = ["56922222222", "56911110001", "56999999999"];
const EMPRESA = andes.token.empresa_id;
const { pg, base } = await crearBase();
await pg.exec("update public.trabajador set telefono = '+56 9 1111 0001' where id = 'aaaaaaaa-0000-4000-8000-000000000403'");

const fijos = leerContactos(`${CARLA}=carla@andes-sur.example`);
const correo = (await pg.query<{ email: string }>("select email from public.usuario where id = $1", [jefa.token.sub])).rows[0]!.email;
fijos.clear();
fijos.set(CARLA, { telefono: CARLA, correo, obra_id: null });

const supabase: Supabase = {
  usuarios: async () => [],
  sesion: async () => ({ jwt: "jwt-carla", token: jefa.token }),
  obraPorDefecto: async () => andes.obra_id,
  subirFoto: async () => null,
};

/** Todo lo que salió por WhatsApp, en orden. */
let chat: { telefono: string; texto: string }[] = [];
const enviar = async (telefono: string, texto: string) => void chat.push({ telefono, texto });
const autorizar = async (authorization: string | null | undefined) => {
  if (authorization !== "Bearer jwt-carla") throw new ErrorSesion("sin_sesion", "Inicia sesión");
  return jefa.token;
};

const http = crearHttp({
  autorizar,
  supabase,
  numeros: crearNumeros(null),
  fijos,
  secreto: SECRETO,
  conexiones: {
    estado: () => ({ estado: "conectado", numero: "56900000000", qr: null, aviso: null }),
    vincular: () => assert.fail("no se usa"),
    desvincular: async () => assert.fail("no se usa"),
    enviar: async (empresa_id, telefono, texto) => {
      assert.equal(empresa_id, EMPRESA);
      await enviar(telefono, texto);
      return "enviado";
    },
  },
});
const motor = crearMotor({
  base,
  respiroMs: 0,
  modeloPara: async () => null,
  enviar: crearEnviar("http://whatsapp", SECRETO, async (url, init) => http.request(new URL(String(url)).pathname, init)),
});
const agente = crearApp({ base, motor, secreto: SECRETO, modelo: modeloCon("¿En qué te ayudo?"), autorizar });
const pedir = async (url: string, init: RequestInit) => agente.request(new URL(url).pathname, init);
const puenteCon = (secreto: string | undefined) =>
  crearPuente({
    empresa_id: EMPRESA,
    buscar: (t) => fijos.get(t),
    supabase,
    agenteUrl: "http://agente",
    esperaMs: 5,
    enviar,
    pedir,
    interno: crearInterno({ agenteUrl: "http://agente", secreto, pedir }),
  });
const puente = puenteCon(SECRETO);

async function escribe(telefono: string, texto: string, foto: Buffer | null = null, por = puente) {
  await por.recibir({ telefono, texto, foto: foto && { mediaType: "image/jpeg", datos: foto }, otro: null });
  await por.terminar();
  await new Promise((r) => setTimeout(r, 30));
  for (let i = 0; i < 3; i++) await motor.revisar(EMPRESA, andes.obra_id);
}
const a = (telefono: string) => chat.filter((m) => m.telefono === telefono).map((m) => m.texto);

beforeEach(async () => {
  await motor.revisar(EMPRESA, andes.obra_id);
  chat = [];
  await pg.exec(`truncate public.registro, public.hallazgo, public.asistencia, public.mensaje_agente, public.paso_agente cascade;
    update public.obra set autonomia = 'por_color', autonomia_por = '${jefa.token.sub}' where id = '${andes.obra_id}'`);
});

test("un rojo de punta a punta por WhatsApp: proteger, OK de la jefa, arreglo, foto y cierre", async () => {
  await escribe(ROJAS, "Llegué");
  assert.match(a(ROJAS)[0]!, /Marqué tu llegada/);

  const { rows } = await pg.query<{ codigo: string; id: string }>(
    `insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, tipo, prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id)
     values ($1, $2, $3, 'Se llueve sobre el tablero', 'Filtración', 'rojo', 'Cortar el agua y cambiar la cañería', 'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000403') returning id, codigo`,
    [EMPRESA, andes.obra_id, andes.token.sub],
  );
  const { id, codigo } = rows[0]!;
  await motor.revisar(EMPRESA, andes.obra_id);
  assert.match(a(ROJAS).at(-1)!, /Solo esto por ahora/);
  assert.match(a(CARLA)[0]!, new RegExp(`OK ${codigo}`));

  await escribe(ROJAS, "3");
  await escribe(CARLA, `Ok ${codigo}`);
  assert.match(a(ROJAS).at(-1)!, /te toca[^]*cambiar la cañería/);
  await escribe(ROJAS, "1");
  await escribe(ROJAS, "listo", Buffer.from("foto"));
  assert.match(a(CARLA).at(-1)!, /dice que terminó[^]*Mandó una foto/);
  await escribe(CARLA, `ok ${codigo}`);
  assert.equal((await pg.query<{ estado: string }>("select estado from public.hallazgo where id = $1", [id])).rows[0]!.estado, "cerrado");
  // La confirmación llega antes que lo siguiente que se le pide.
  const i = chat.findIndex((m) => m.texto.startsWith("Gracias, quedó anotado"));
  assert.ok(i > 0 && chat.findIndex((m) => m.texto.includes("te toca")) > i);
});

test("la jefa sigue conversando con el agente de siempre", async () => {
  await escribe(CARLA, "¿qué hay pendiente?");
  await escribe(CARLA, "ok");
  assert.deepEqual(a(CARLA), ["¿En qué te ayudo?", "¿En qué te ayudo?"]);
});

test("un número desconocido recibe el aviso una vez, y sin secreto los trabajadores también", async () => {
  await escribe(NADIE, "hola");
  await escribe(NADIE, "¿hay pega?");
  assert.deepEqual(a(NADIE), [TEXTOS.noRegistrado]);
  await escribe(ROJAS, "llegué", null, puenteCon(undefined));
  assert.deepEqual(a(ROJAS), [TEXTOS.noRegistrado]);
});

test("mandar mensajes pide el secreto", async () => {
  const body = JSON.stringify({ empresa_id: EMPRESA, telefono: ROJAS, texto: "hola" });
  for (const authorization of ["", "Bearer otro", "Bearer jwt-carla"]) {
    assert.equal((await http.request("/interno/enviar", { method: "POST", headers: { authorization }, body })).status, 401);
  }
  assert.equal(chat.length, 0);
});
