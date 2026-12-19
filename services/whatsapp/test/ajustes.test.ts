import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EstadoWhatsApp, ErrorApi, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { andes, biobio, crearBase, jefa, jefaBiobio } from "../../agente/test/apoyo.ts";
import { leerContactos } from "../src/contactos.ts";
import { buscadorDe, crearHttp } from "../src/http.ts";
import { crearNumeros } from "../src/numeros.ts";
import type { Supabase, UsuarioEmpresa } from "../src/supabase.ts";

// Postgres en memoria con el esquema, RLS y el seed reales: la tabla usuario se lee como cada persona.
const { base } = await crearBase();
const personas = [andes, jefa, jefaBiobio, biobio];
const tokenDe = (jwt: string) => personas.find((p) => `jwt-${p.token.sub}` === jwt)?.token;
const supabase: Supabase = {
  usuarios: (jwt) => base.comoUsuario(tokenDe(jwt)!, (q) => q<UsuarioEmpresa>("select id, nombre, rol, email from public.usuario order by nombre")),
  sesion: async () => assert.fail("no se usa"),
  obraPorDefecto: async () => null,
  subirFoto: async () => null,
};

function armar(env = "", archivo: string | null = null) {
  const numeros = crearNumeros(archivo);
  const fijos = leerContactos(env);
  const app = crearHttp({
    supabase,
    numeros,
    fijos,
    vinculo: () => ({ conectado: true, numero: "56900000000" }),
    autorizar: async (authorization) => {
      const token = tokenDe(authorization?.slice(7) ?? "");
      if (!token) throw new ErrorSesion("sin_sesion", "Inicia sesión");
      return token as Token;
    },
  });
  const pedir = async (quien: { token: Token }, metodo: "GET" | "PUT", cuerpo?: unknown) => {
    const r = await app.request("/api/whatsapp", {
      method: metodo,
      headers: { Authorization: `Bearer jwt-${quien.token.sub}`, "Content-Type": "application/json" },
      ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
    });
    const json: unknown = await r.json();
    return r.ok ? { status: r.status, estado: EstadoWhatsApp.parse(json) } : { status: r.status, error: ErrorApi.parse(json).error };
  };
  return { pedir, numeros, buscar: buscadorDe(fijos, numeros) };
}

test("cada persona ve y registra su propio WhatsApp, y el puente la encuentra por ese número", async () => {
  const { pedir, buscar } = armar();
  const antes = await pedir(andes, "GET");
  assert.equal(antes.estado?.mio.telefono, null);
  assert.equal(antes.estado?.equipo, null, "el capataz no ve al resto");
  assert.equal(antes.estado?.numero_agente, "56900000000");

  const r = await pedir(andes, "PUT", { telefono: "+56 9 1111 1111" });
  assert.equal(r.status, 200);
  assert.equal(r.estado?.mio.telefono, "56911111111");
  assert.equal(r.estado?.mio.actualizado_por?.nombre, "Pedro Soto");
  assert.deepEqual(buscar("56911111111"), { telefono: "56911111111", correo: "pedro@andes-sur.example", obra_id: null });

  // Borrar.
  const borrado = await pedir(andes, "PUT", { telefono: null });
  assert.equal(borrado.estado?.mio.telefono, null);
  assert.equal(buscar("56911111111"), undefined);
});

test("solo la jefa de obra cambia el WhatsApp de otra persona, y solo de su empresa", async () => {
  const { pedir } = armar();
  const otro = await pedir(andes, "PUT", { usuario_id: jefa.token.sub, telefono: "56922222222" });
  assert.equal(otro.status, 403);

  const asignado = await pedir(jefa, "PUT", { usuario_id: andes.token.sub, telefono: "9 3333 3333" });
  assert.equal(asignado.status, 200);
  const equipo = asignado.estado!.equipo!;
  assert.equal(equipo.length, 6, "toda Andes Sur y nadie más");
  assert.equal(equipo.find((n) => n.usuario.id === andes.token.sub)?.telefono, "56933333333");
  assert.ok(equipo.every((n) => !n.usuario.nombre.includes("Rosa")));

  const ajena = await pedir(jefaBiobio, "PUT", { usuario_id: andes.token.sub, telefono: "56944444444" });
  assert.equal(ajena.status, 404);
  assert.equal((await pedir(andes, "GET")).estado?.mio.telefono, "56933333333");
});

test("un número no queda en dos personas, y el de otra empresa no dice de quién es", async () => {
  const { pedir } = armar();
  await pedir(andes, "PUT", { telefono: "56955555555" });

  const mismaEmpresa = await pedir(jefa, "PUT", { telefono: "56955555555" });
  assert.equal(mismaEmpresa.status, 409);
  assert.match(mismaEmpresa.error!.mensaje, /ya es de Pedro Soto/);

  const otraEmpresa = await pedir(biobio, "PUT", { telefono: "+56955555555" });
  assert.equal(otraEmpresa.status, 409);
  assert.doesNotMatch(otraEmpresa.error!.mensaje, /Pedro/);

  // Cambiar el propio por el mismo no choca consigo mismo.
  assert.equal((await pedir(andes, "PUT", { telefono: "56955555555" })).status, 200);
});

test("solo celulares de Chile, y sin campos de más", async () => {
  const { pedir } = armar();
  for (const telefono of ["+56 2 2345 6789", "+54 9 11 1234 5678", "123"]) {
    const r = await pedir(andes, "PUT", { telefono });
    assert.equal(r.status, 400, telefono);
    assert.match(r.error!.mensaje, /celular de Chile/);
  }
  assert.equal((await pedir(andes, "PUT", { telefono: "56911111111", empresa_id: biobio.token.empresa_id })).status, 400);
});

test("los números del .env quedan fijos y no se pueden tomar desde la pantalla", async () => {
  const { pedir, buscar } = armar("56966666666=pedro@andes-sur.example");
  const yo = await pedir(andes, "GET");
  assert.equal(yo.estado?.mio.telefono, "56966666666");
  assert.equal(yo.estado?.mio.fijo, true);
  assert.equal((await pedir(andes, "PUT", { telefono: "56977777777" })).status, 409);
  assert.equal((await pedir(jefa, "PUT", { telefono: "56966666666" })).status, 409);
  assert.equal(buscar("56966666666")?.correo, "pedro@andes-sur.example");
});

test("los números quedan guardados en el archivo del servidor", async () => {
  const carpeta = mkdtempSync(join(tmpdir(), "numeros-"));
  try {
    const archivo = join(carpeta, "numeros.json");
    await armar("", archivo).pedir(andes, "PUT", { telefono: "56988888888" });
    const otra = crearNumeros(archivo);
    assert.equal(otra.porTelefono("56988888888")?.usuario_id, andes.token.sub);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
});
