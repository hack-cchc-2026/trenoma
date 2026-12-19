import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { API, Credencial, CredencialActivada, CredencialNueva, ResultadoEscaneo } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { crearApp } from "../src/app.ts";
import type { Alcance } from "../src/base.ts";
import { claveDe, crearQR, escanearCredencial, firmar } from "../src/credencial.ts";
import { crearMotor } from "../src/vivo/motor.ts";
import { andes, bodeguero, crearBase, jefa, jefaBiobio } from "./apoyo.ts";

const { pg, base } = await crearBase();
const ROJAS = "aaaaaaaa-0000-4000-8000-000000000403";
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async () => "sin_whatsapp" });

beforeEach(async () => {
  await pg.exec("truncate public.credencial, public.asistencia, public.paso_agente cascade");
});

async function pedir(quien: Alcance | null, metodo: string, ruta: string, cuerpo?: unknown, llave?: string) {
  const app = crearApp({
    base,
    motor,
    autorizar: async (_, roles) => {
      if (!quien) throw new ErrorSesion("sin_sesion", "Sin sesión");
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return quien.token;
    },
  });
  const r = await app.request(ruta, {
    method: metodo,
    headers: { "content-type": "application/json", ...(llave && { authorization: `Bearer ${llave}` }) },
    ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
  });
  return { status: r.status, cuerpo: (await r.json()) as unknown };
}
const crear = async (quien: Alcance = jefa, trabajador_id = ROJAS) => pedir(quien, "POST", API.crearCredencial.ruta, { trabajador_id });
const activar = (codigo: string) => pedir(null, "POST", API.activarCredencial.ruta, { codigo });
const escanear = (qr: string, presente = true, quien: Alcance = andes) => pedir(quien, "POST", API.escanearCredencial.ruta, { obra_id: quien.obra_id, qr, presente });
async function activada() {
  const { codigo } = CredencialNueva.parse((await crear()).cuerpo);
  return CredencialActivada.parse((await activar(codigo)).cuerpo);
}

test("la jefa crea la credencial y el trabajador la activa una sola vez, sin cuenta", async () => {
  const { status, cuerpo } = await crear();
  assert.equal(status, 200);
  const { codigo } = CredencialNueva.parse(cuerpo);
  assert.match(codigo, /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);

  // Escrito en minúsculas, sin guion y con la O por el cero.
  const r = await activar(codigo.toLowerCase().replace("-", " ").replace(/0/g, "o"));
  const { llave, credencial } = CredencialActivada.parse(r.cuerpo);
  assert.equal(credencial.trabajador.nombre, "M. Rojas");
  assert.equal(credencial.llego_en, null);
  assert.equal((await activar(codigo)).status, 404, "no sirve dos veces");
  assert.equal((await activar("AAAAA-AAAAA")).status, 404);

  assert.equal(Credencial.parse((await pedir(null, "GET", API.verCredencial.ruta, undefined, llave)).cuerpo).id, credencial.id);
  assert.equal((await pedir(null, "GET", API.verCredencial.ruta, undefined, `${llave.slice(0, -1)}${llave.endsWith("A") ? "B" : "A"}`)).status, 401);
  assert.equal((await pedir(null, "GET", API.verCredencial.ruta)).status, 401);
  // En la base no queda ni el código ni la llave.
  const { rows } = await pg.query<{ t: string }>("select c::text as t from public.credencial c");
  assert.ok(!rows[0]!.t.includes(llave) && !rows[0]!.t.includes(codigo.replace("-", "")));
});

test("solo la jefa u oficina técnica crean, y solo de su empresa", async () => {
  assert.equal((await crear(andes)).status, 403);
  assert.equal((await crear(bodeguero)).status, 403);
  assert.equal((await crear(jefaBiobio)).status, 404);
  assert.equal((await pedir(jefa, "POST", API.crearCredencial.ruta, { trabajador_id: ROJAS, empresa_id: "otra" })).status, 400);
});

test("un código vencido no activa", async () => {
  const { codigo } = CredencialNueva.parse((await crear()).cuerpo);
  await pg.exec("update public.credencial set codigo_vence = now() - interval '1 second'");
  assert.equal((await activar(codigo)).status, 404);
});

test("el capataz escanea: llegada, repetida y salida, y la credencial lo muestra", async () => {
  const { llave, credencial } = await activada();
  const qr = crearQR(llave, credencial.id, Date.now());
  const ver = async () => Credencial.parse((await pedir(null, "GET", API.verCredencial.ruta, undefined, llave)).cuerpo);

  const llegada = ResultadoEscaneo.parse((await escanear(qr)).cuerpo);
  assert.deepEqual([llegada.trabajador.nombre, llegada.presente, llegada.ya_estaba], ["M. Rojas", true, false]);
  assert.equal(ResultadoEscaneo.parse((await escanear(qr)).cuerpo).ya_estaba, true);
  assert.equal((await ver()).llego_en, llegada.cuando);

  // La misma captura no sirve para marcar la salida: hace falta el QR que sigue.
  const reusado = await escanear(qr, false);
  assert.equal(reusado.status, 409);
  assert.match(JSON.stringify(reusado.cuerpo), /ya se usó/);
  const salida = crearQR(llave, credencial.id, Date.now() + 30_000);
  assert.equal(ResultadoEscaneo.parse((await escanear(salida, false)).cuerpo).ya_estaba, false);
  assert.equal((await escanear(qr)).status, 409, "un QR anterior al último aceptado no sirve");
  const c = await ver();
  assert.equal(c.llego_en, null);
  assert.equal(c.asistencia.length, 1);
  assert.ok(c.asistencia[0]!.salida);

  const { rows } = await pg.query<{ origen: string; registrada_por: string }>("select origen, registrada_por from public.asistencia");
  assert.deepEqual(rows, [{ origen: "app", registrada_por: andes.token.sub }]);
  const pasos = await pg.query<{ por_que: string }>("select por_que from public.paso_agente order by cuando");
  assert.deepEqual(pasos.rows.map((p) => p.por_que), ["Lo marcó Pedro Soto con su credencial.", "Lo marcó Pedro Soto con su credencial."]);
});

test("no pasan un QR viejo, adelantado, cambiado, anulado, de otra empresa ni de otra cosa", async () => {
  const { llave, credencial } = await activada();
  const ahora = Date.now();
  const marcar = (ms: number) => escanearCredencial(motor, base, andes.token, { obra_id: andes.obra_id, qr: crearQR(llave, credencial.id, ms), presente: true }, ahora);
  await assert.rejects(marcar(ahora - 90_000), /ya venció/);
  await assert.rejects(marcar(ahora - 60_000), /ya venció/, "una captura de hace un minuto ya no sirve");
  await assert.rejects(marcar(ahora + 60_000), /ya venció/);
  await marcar(ahora - 30_000);
  await marcar(ahora + 30_000);
  await assert.rejects(marcar(ahora), /ya se usó/, "uno anterior al último aceptado no sirve");

  const qr = crearQR(llave, credencial.id, ahora);
  const [m, id, paso, firma] = qr.split(".") as [string, string, string, string];
  assert.equal((await escanear([m, id, String(Number(paso) + 1), firma].join("."))).status, 400);
  assert.equal((await escanear("https://ejemplo.cl")).status, 400);
  assert.equal((await escanear(qr, true, jefaBiobio)).status, 404);
  assert.equal((await escanear(qr, true, bodeguero)).status, 403);

  assert.equal((await pedir(jefa, "DELETE", API.anularCredencial.ruta.replace(":trabajador_id", ROJAS))).status, 200);
  assert.equal((await escanear(qr)).status, 404);
  assert.equal((await pedir(null, "GET", API.verCredencial.ruta, undefined, llave)).status, 401);
});

test("crear otra credencial deja sin efecto el celular anterior", async () => {
  const { llave } = await activada();
  assert.equal((await crear()).status, 200);
  assert.equal((await pedir(null, "GET", API.verCredencial.ruta, undefined, llave)).status, 401);
});

const REFERENCIA =
  "bb84b3459ea8a6eabff915b023edc6e71b2057621b1b45e21901cbe2633a2462 5oiAflAKv5i0juWe1bP1AB";
test("firma de referencia: la app (repo moduar-app) tiene que dar lo mismo", () => {
  const llave = "A".repeat(43);
  assert.equal(`${claveDe(llave)} ${firmar(claveDe(llave), "credencial-1", 59_000_000)}`, REFERENCIA);
});
