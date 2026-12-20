import { readFileSync } from "node:fs";
import { ErrorApi, Plano, type Rol, type Token } from "@trenoma/contracts";
import { filasRecintos } from "@trenoma/contracts/ejemplos";
import { ErrorSesion } from "@trenoma/login";
import { describe, expect, it } from "vitest";
import { crearApp, type Autorizar } from "../src/app.ts";

// Autorizador falso: "Bearer <empresa>:<rol>". El real (@trenoma/login) verifica el JWT de Supabase.
const autorizar: Autorizar = async (authorization, roles) => {
  const m = /^Bearer ([^:]+):(\S+)$/.exec(authorization ?? "");
  if (!m) throw new ErrorSesion("sin_sesion", "Inicia sesión para continuar");
  const token: Token = { sub: "u1", nombre: "Carla (ficticia)", empresa_id: m[1]!, rol: m[2] as Rol, exp: 9999999999 };
  if (!roles.includes(token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
  return token;
};
const auth = (empresa = "emp-andes", rol = "jefa_obra") => ({ authorization: `Bearer ${empresa}:${rol}` });
const ej = (n: string) => readFileSync(new URL(`../ejemplos/${n}`, import.meta.url));
const json = (cuerpo: unknown, headers: Record<string, string> = auth()) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(cuerpo),
});
const form = (archivo: Buffer, nombre: string, campos: Record<string, string>) => {
  const f = new FormData();
  f.set("planilla", new File([new Uint8Array(archivo)], nombre));
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const error = async (r: Response) => ErrorApi.parse(await r.json()).error;

describe("API del plano", () => {
  it("GET /salud no pide token", async () => {
    const app = crearApp({ autorizar });
    expect(await (await app.request("/salud")).json()).toMatchObject({ ok: true });
  });

  it("POST /api/plano genera desde FilaRecinto[] con la empresa del token, y GET lo devuelve", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano", json({ obra_id: "obra-aromos", recintos: filasRecintos }));
    expect(r.status).toBe(200);
    const plano = Plano.parse(await r.json());
    expect(plano).toMatchObject({ empresa_id: "emp-andes", obra_id: "obra-aromos" });

    const visto = await app.request("/api/plano?obra_id=obra-aromos", { headers: auth("emp-andes", "capataz") });
    expect(((await visto.json()) as Plano).id).toBe(plano.id);
  });

  it("no muestra el plano a otra empresa", async () => {
    const app = crearApp({ autorizar });
    await app.request("/api/plano", json({ obra_id: "obra-aromos", recintos: filasRecintos }));
    const r = await app.request("/api/plano?obra_id=obra-aromos", { headers: auth("emp-otra", "jefa_obra") });
    expect(r.status).toBe(404);
    expect((await error(r)).codigo).toBe("no_existe");
  });

  it("GET /interno/plano entrega el plano al agente solo con la clave interna y por empresa", async () => {
    const app = crearApp({ autorizar, secreto: "clave-de-prueba" });
    await app.request("/api/plano", json({ obra_id: "obra-aromos", recintos: filasRecintos }));
    const interna = { authorization: "Bearer clave-de-prueba" };
    const ok = await app.request("/interno/plano?empresa_id=emp-andes&obra_id=obra-aromos", { headers: interna });
    expect(ok.status).toBe(200);
    expect(Plano.parse(await ok.json())).toMatchObject({ empresa_id: "emp-andes", obra_id: "obra-aromos" });
    // Otra empresa con la misma obra no lo ve; sin clave o con un token de persona tampoco.
    expect((await app.request("/interno/plano?empresa_id=emp-otra&obra_id=obra-aromos", { headers: interna })).status).toBe(404);
    expect((await app.request("/interno/plano?empresa_id=emp-andes&obra_id=obra-aromos")).status).toBe(401);
    expect((await app.request("/interno/plano?empresa_id=emp-andes&obra_id=obra-aromos", { headers: auth() })).status).toBe(401);
    // Sin secreto configurado, la ruta no existe.
    expect((await crearApp({ autorizar }).request("/interno/plano?empresa_id=emp-andes&obra_id=obra-aromos", { headers: interna })).status).toBe(404);
  });

  it("rechaza campos de más (empresa_id en el cuerpo) y entradas inválidas", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano", json({ obra_id: "o", empresa_id: "emp-otra", recintos: filasRecintos }));
    expect(r.status).toBe(400);
    expect((await error(r)).codigo).toBe("entrada_invalida");
    expect((await app.request("/api/plano", json({ obra_id: "o", recintos: [] }))).status).toBe(400);
    expect((await app.request("/api/plano?x=1", { headers: auth() })).status).toBe(400);
  });

  it("401 sin token y 403 si el rol no puede generar", async () => {
    const app = crearApp({ autorizar });
    const sin = await app.request("/api/plano", json({ obra_id: "o", recintos: filasRecintos }, {}));
    expect(sin.status).toBe(401);
    expect((await error(sin)).codigo).toBe("sin_sesion");
    const capataz = await app.request("/api/plano", json({ obra_id: "o", recintos: filasRecintos }, auth("emp-andes", "capataz")));
    expect(capataz.status).toBe(403);
  });

  it("POST /api/plano/planilla lee el xlsx y devuelve plano, filas y avisos", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/planilla", {
      method: "POST",
      headers: auth("emp-andes", "oficina_tecnica"),
      body: form(ej("planilla-ejemplo.xlsx"), "planilla-ejemplo.xlsx", { obra_id: "obra-aromos" }),
    });
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { plano: unknown; recintos: unknown[]; avisos: string[] };
    expect(Plano.parse(cuerpo.plano).recintos).toHaveLength(18);
    expect(cuerpo.recintos[0]).toEqual({ codigo: "D-101-E", nombre: "D-101 · Estar-comedor", nivel: 1, m2: 30 });
    expect(cuerpo.avisos).toEqual([]);
  });

  it("POST /api/plano/planilla con csv y altura de piso", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/planilla", {
      method: "POST",
      headers: auth(),
      body: form(ej("planilla-solo-m2.csv"), "p.csv", { obra_id: "o1", altura_piso: "3,0" }),
    });
    const { plano } = (await r.json()) as { plano: Plano };
    expect(plano.niveles.every((n) => n.altura === 3)).toBe(true);
  });

  it("explica los errores de la planilla", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/planilla", { method: "POST", headers: auth(), body: form(Buffer.from("recinto,m2\nA,\n"), "m.csv", { obra_id: "o" }) });
    expect(r.status).toBe(400);
    expect((await error(r)).mensaje).toContain("Fila 2 (A)");
    const sinObra = await app.request("/api/plano/planilla", { method: "POST", headers: auth(), body: form(ej("planilla-solo-m2.csv"), "p.csv", {}) });
    expect(sinObra.status).toBe(400);
    const grande = await app.request("/api/plano/planilla", { method: "POST", headers: auth(), body: form(Buffer.alloc(6 * 1024 * 1024, 65), "g.csv", { obra_id: "o" }) });
    expect(grande.status).toBe(413);
  });
});
