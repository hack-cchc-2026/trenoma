import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { API, ErrorApi, Rol } from "@trenoma/contracts";
import { exportJWK, exportSPKI, generateKeyPair, SignJWT, UnsecuredJWT, type JWTPayload } from "jose";
import { crearAutorizador, ErrorSesion } from "./index.ts";

// Un Supabase Auth de mentira: publica sus claves y recibe la creación de cuentas.
const propias = await generateKeyPair("ES256", { extractable: true });
const ajenas = await generateKeyPair("ES256");
const jwk = { ...(await exportJWK(propias.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
const cuentas = new Map<string, Record<string, unknown>>();
let filas: Record<string, unknown>[] = [];
const servidor = createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url === "/auth/v1/.well-known/jwks.json") return res.end(JSON.stringify({ keys: [jwk] }));
  if (req.url?.startsWith("/rest/v1/usuario")) return res.end(JSON.stringify(filas));
  let cuerpo = "";
  for await (const parte of req) cuerpo += parte;
  const datos = cuerpo ? JSON.parse(cuerpo) : {};
  const id = req.url!.split("/admin/users/")[1] ?? datos.id;
  if (req.method !== "POST" && !cuentas.has(id)) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ code: 404, error_code: "user_not_found", msg: "User not found" }));
  }
  cuentas.set(id, { ...cuentas.get(id), ...datos });
  res.end(JSON.stringify(cuentas.get(id)));
});
let url = "";
let autorizar: ReturnType<typeof crearAutorizador>;
before(async () => {
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  const dir = servidor.address();
  assert.ok(dir && typeof dir === "object");
  url = `http://127.0.0.1:${dir.port}`;
  autorizar = crearAutorizador(url);
});
after(() => servidor.close());

const ahora = () => Math.floor(Date.now() / 1000);
const carga = (cambios: JWTPayload = {}): JWTPayload => ({
  iss: `${url}/auth/v1`,
  aud: "authenticated",
  sub: "usr-carla",
  exp: ahora() + 3600,
  role: "authenticated",
  app_metadata: { provider: "email", empresa_id: "emp-1", rol: "jefa_obra", nombre: "Carla Muñoz" },
  user_metadata: {},
  ...cambios,
});
const firmar = async (p: JWTPayload, clave = propias.privateKey) =>
  `Bearer ${await new SignJWT(p).setProtectedHeader({ alg: "ES256", kid: "k1" }).sign(clave)}`;
const falla = (status: 401 | 403) => (e: unknown) => {
  assert.ok(e instanceof ErrorSesion, String(e));
  ErrorApi.parse(e.cuerpo);
  assert.equal(e.status, status);
  return true;
};

test("un token válido entrega usuario, empresa y rol", async () => {
  const p = carga();
  assert.deepEqual(await autorizar(await firmar(p), Rol.options), {
    sub: "usr-carla",
    nombre: "Carla Muñoz",
    empresa_id: "emp-1",
    rol: "jefa_obra",
    exp: p.exp,
  });
});

test("cada ruta de la API deja pasar solo a sus roles", async () => {
  for (const rol of Rol.options) {
    const token = await firmar(carga({ app_metadata: { empresa_id: "emp-1", rol, nombre: "Ana" } }));
    for (const [nombre, { roles }] of Object.entries(API)) {
      if (roles.includes(rol)) assert.equal((await autorizar(token, roles)).rol, rol, nombre);
      else await assert.rejects(autorizar(token, roles), falla(403), `${nombre} ${rol}`);
    }
  }
});

test("rechaza tokens ausentes, vencidos, ajenos o alterados", async () => {
  const bueno = await firmar(carga());
  const [cabeza, , firma] = bueno.split(".");
  const otraEmpresa = carga({ app_metadata: { empresa_id: "emp-2", rol: "jefa_obra", nombre: "Carla Muñoz" } });
  const alterado = [cabeza, Buffer.from(JSON.stringify(otraEmpresa)).toString("base64url"), firma].join(".");
  const publica = new TextEncoder().encode(await exportSPKI(propias.publicKey));
  const { exp: _, ...sinVencimiento } = carga();
  const malos: Record<string, string | undefined> = {
    ausente: undefined,
    "sin Bearer": bueno.slice(7),
    basura: "Bearer hola",
    alterado,
    vencido: await firmar(carga({ exp: ahora() - 60 })),
    "sin vencimiento": await firmar(sinVencimiento),
    "otra firma": await firmar(carga(), ajenas.privateKey),
    "otro emisor": await firmar(carga({ iss: "https://otro.supabase.co/auth/v1" })),
    "otra audiencia": await firmar(carga({ aud: "otra" })),
    "sin firma": `Bearer ${new UnsecuredJWT(carga()).encode()}`,
    "HS256 con la clave pública": `Bearer ${await new SignJWT(carga()).setProtectedHeader({ alg: "HS256", kid: "k1" }).sign(publica)}`,
  };
  for (const [caso, token] of Object.entries(malos)) {
    await assert.rejects(autorizar(token, Rol.options), falla(401), caso);
  }
});

test("empresa y rol salen solo de app_metadata", async () => {
  const datos = { empresa_id: "emp-2", rol: "jefa_obra", nombre: "Carla Muñoz" };
  const sinPermiso = [
    carga({ app_metadata: {}, user_metadata: datos, ...datos }),
    carga({ app_metadata: undefined }),
    carga({ app_metadata: { ...datos, rol: "admin" } }),
    carga({ app_metadata: { ...datos, empresa_id: "" } }),
  ];
  for (const p of sinPermiso) await assert.rejects(autorizar(await firmar(p), Rol.options), falla(403));
  const token = await autorizar(await firmar(carga({ user_metadata: datos, empresa_id: "emp-2" })), Rol.options);
  assert.equal(token.empresa_id, "emp-1");
});

test("si Supabase no responde, no culpa a la sesión", async () => {
  const caido = crearAutorizador("http://127.0.0.1:1");
  const token = await firmar(carga({ iss: "http://127.0.0.1:1/auth/v1" }));
  await assert.rejects(caido(token, Rol.options), (e) => !(e instanceof ErrorSesion));
});

test("crear-cuentas usa el id de la fila, y al repetir actualiza el rol sin tocar la clave", async () => {
  const script = fileURLToPath(new URL("../scripts/crear-cuentas.ts", import.meta.url));
  const correr = (clave: string) =>
    promisify(execFile)(process.execPath, [script], {
      env: { ...process.env, SUPABASE_URL: url, SUPABASE_SECRET_KEY: "llave-de-prueba", CLAVE_USUARIO: clave },
    });
  const carla = { id: "aaaaaaaa-0000-4000-8000-000000000101", email: "carla@example.com", nombre: "Carla Muñoz", empresa_id: "emp-1", rol: "jefa_obra" };
  filas = [carla];
  assert.match((await correr("clave-inicial")).stdout, /1 de 1 cuentas listas/);
  const { nombre, empresa_id, rol } = carla;
  assert.deepEqual(cuentas.get(carla.id), { id: carla.id, email: carla.email, password: "clave-inicial", email_confirm: true, app_metadata: { empresa_id, rol, nombre } });

  filas = [{ ...carla, rol: "capataz" }, { ...carla, id: "aaaaaaaa-0000-4000-8000-000000000102", rol: "admin" }];
  await assert.rejects(correr("otra-clave"), (e: { stdout: string }) => /1 de 2 cuentas listas/.test(e.stdout));
  assert.equal(cuentas.size, 1);
  assert.equal(cuentas.get(carla.id)!.password, "clave-inicial");
  assert.deepEqual(cuentas.get(carla.id)!.app_metadata, { empresa_id, rol: "capataz", nombre });
});
