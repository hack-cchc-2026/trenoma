import assert from "node:assert/strict";
import { test } from "node:test";
import { crearSupabase } from "../src/supabase.ts";

const URL_SB = "https://proyecto.supabase.co";
const SECRETA = "sb_secret_prueba";
const PUBLICA = "sb_publishable_prueba";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** JWT de forma real (Supabase lo firma; aquí la firma da igual porque el agente es quien la verifica). */
const jwt = (exp: number) =>
  `${b64({ alg: "ES256" })}.${b64({
    sub: "aaaaaaaa-0000-4000-8000-000000000102",
    exp,
    app_metadata: { empresa_id: "aaaaaaaa-0000-4000-8000-000000000001", rol: "capataz", nombre: "Pedro Soto" },
  })}.firma`;

/** Supabase Auth, PostgREST y Storage simulados. Anota cada llamada con su llave y su token. */
function supabaseSimulado(exp = Math.floor(Date.now() / 1000) + 3600) {
  const llamadas: { ruta: string; apikey: string | null; auth: string | null }[] = [];
  const responder = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
  const falso: typeof fetch = async (entrada, init) => {
    const req = new Request(entrada, init);
    const { pathname } = new URL(req.url);
    llamadas.push({ ruta: `${req.method} ${pathname}`, apikey: req.headers.get("apikey"), auth: req.headers.get("authorization") });
    const usuario = { id: "aaaaaaaa-0000-4000-8000-000000000102", aud: "authenticated", email: "pedro@andes-sur.example", app_metadata: {}, user_metadata: {}, created_at: "" };
    if (pathname === "/auth/v1/admin/generate_link") return responder({ ...usuario, hashed_token: "hash-1", action_link: "x", email_otp: "1", redirect_to: "", verification_type: "magiclink" });
    if (pathname === "/auth/v1/verify")
      return responder({ access_token: jwt(exp), refresh_token: "r-1", expires_in: 3600, expires_at: exp, token_type: "bearer", user: usuario });
    if (pathname === "/rest/v1/obra") return responder([{ id: "aaaaaaaa-0000-4000-8000-000000000002" }]);
    if (pathname === "/rest/v1/usuario") return responder([{ id: "u-1", nombre: "Pedro Soto", rol: "capataz", email: "pedro@andes-sur.example" }]);
    if (pathname.startsWith("/storage/v1/object/fotos/")) return responder({ Key: "ok" });
    return responder({ message: "no existe" }, 404);
  };
  return { falso, llamadas };
}

test("abre la sesión real de la persona con un enlace de acceso y la reutiliza", async () => {
  const { falso, llamadas } = supabaseSimulado();
  const sb = crearSupabase({ url: URL_SB, llaveSecreta: SECRETA, llavePublica: PUBLICA, fetch: falso });

  const [a, b] = await Promise.all([sb.sesion("pedro@andes-sur.example"), sb.sesion("pedro@andes-sur.example")]);
  assert.equal(a, b);
  assert.equal(a.token.rol, "capataz");
  assert.equal(a.token.empresa_id, "aaaaaaaa-0000-4000-8000-000000000001");
  await sb.sesion("pedro@andes-sur.example");
  assert.deepEqual(
    llamadas.map((l) => l.ruta),
    ["POST /auth/v1/admin/generate_link", "POST /auth/v1/verify"],
  );
  // La llave secreta solo pide el enlace; el canje ya va con la pública.
  assert.equal(llamadas[0]!.apikey, SECRETA);
  assert.equal(llamadas[1]!.apikey, PUBLICA);
});

test("la obra, las personas y la foto se piden como la persona, nunca con la llave secreta", async () => {
  const { falso, llamadas } = supabaseSimulado();
  const sb = crearSupabase({ url: URL_SB, llaveSecreta: SECRETA, llavePublica: PUBLICA, fetch: falso });
  const sesion = await sb.sesion("pedro@andes-sur.example");
  llamadas.length = 0;

  const obra = await sb.obraPorDefecto(sesion);
  assert.equal(obra, "aaaaaaaa-0000-4000-8000-000000000002");
  const ruta = await sb.subirFoto(sesion, obra!, { mediaType: "image/jpeg", datos: Buffer.from("x") });
  assert.equal((await sb.usuarios(sesion.jwt))[0]?.nombre, "Pedro Soto");
  assert.match(ruta!, /^aaaaaaaa-0000-4000-8000-000000000001\/aaaaaaaa-0000-4000-8000-000000000002\/[\w-]+\.jpg$/);

  for (const l of llamadas) {
    assert.equal(l.apikey, PUBLICA, l.ruta);
    assert.equal(l.auth, `Bearer ${sesion.jwt}`, l.ruta);
  }
});

test("una cuenta sin empresa o rol no abre sesión", async () => {
  const { falso } = supabaseSimulado();
  const sinRol: typeof fetch = async (entrada, init) => {
    const res = await falso(entrada, init);
    if (!new Request(entrada, init).url.endsWith("/auth/v1/verify")) return res;
    const cuerpo = (await res.json()) as { access_token: string };
    cuerpo.access_token = `${b64({})}.${b64({ sub: "x", exp: 9_999_999_999, app_metadata: {} })}.f`;
    return new Response(JSON.stringify(cuerpo), { headers: { "Content-Type": "application/json" } });
  };
  const sb = crearSupabase({ url: URL_SB, llaveSecreta: SECRETA, llavePublica: PUBLICA, fetch: sinRol });
  await assert.rejects(sb.sesion("pedro@andes-sur.example"), /empresa o rol/);
});
