/**
 * Integración 2 (tarea 2.8): el núcleo de punta a punta, por las rutas HTTP del agente y con un modelo real.
 * Reporte del capataz → propuesta → aislamiento entre empresas → decisión de la jefa → registro → pausa.
 *
 *   pnpm --filter @trenoma/agente nucleo [--ollama]               # base en memoria con el seed
 *   pnpm --filter @trenoma/agente nucleo [--ollama] --postgres    # DATABASE_URL: solo una base de prueba,
 *                                                                  # el registro no se borra nunca
 */
import { EstadoAgente, Hallazgo, Registro } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import type { Hono } from "hono";
import { crearApp } from "../src/app.ts";
import { conectar, type Alcance } from "../src/base.ts";
import { andes, crearBase, jefa, jefaBiobio } from "../test/apoyo.ts";
import { elegirModelo } from "./modelo.ts";

const { modelo, nombre } = elegirModelo();
const enPostgres = process.argv.includes("--postgres");
if (enPostgres && !process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL para --postgres");
  process.exit(1);
}
const memoria = enPostgres ? null : await crearBase();
const base = memoria?.base ?? conectar(process.env.DATABASE_URL!);
console.log(`Núcleo con ${nombre}, base ${enPostgres ? "Postgres (DATABASE_URL)" : "en memoria"}\n`);

/** La app con la sesión de `quien` ya iniciada; los roles se revisan igual que con el login real. */
const appComo = (quien: Alcance) =>
  crearApp({
    base,
    modelo,
    autorizar: async (_, roles) => {
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return quien.token;
    },
  });
const capataz = appComo(andes);
const laJefa = appComo(jefa);
const otraEmpresa = appComo(jefaBiobio);
const obra = andes.obra_id;

let fallas = 0;
const ok = (cond: boolean, que: string, extra = "") => {
  if (!cond) fallas++;
  console.log(`${cond ? "✓" : "✗"} ${que}${extra ? `  (${extra})` : ""}`);
};
const pedir = async (app: Hono, metodo: string, ruta: string, cuerpo?: unknown) => {
  const res = await app.request(ruta, {
    method: metodo,
    headers: { "content-type": "application/json", authorization: "Bearer x" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch {}
  return { status: res.status as number, json, texto };
};
const chat = (texto: string) =>
  pedir(capataz, "POST", "/api/chat", { obra_id: obra, messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: texto }] }] });

// 1. Reporte desde terreno, con el modelo real. El modelo chico a veces no guarda: hasta 3 intentos.
let propuesto: any = null;
for (let i = 1; i <= 3 && !propuesto; i++) {
  const t0 = Date.now();
  const r = await chat("En el pasillo del piso 3 (P-301) falta la baranda del vano de la escalera, alguien se puede caer.");
  const eventos = r.texto.split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  propuesto = eventos.find((e) => e.type === "data-hallazgo")?.data ?? null;
  console.log(`  intento ${i}: HTTP ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s, ${propuesto ? `${propuesto.codigo} ${propuesto.tipo} ${propuesto.prioridad} zona=${propuesto.zona?.codigo ?? "—"} cuadrilla=${propuesto.asignacion_propuesta?.cuadrilla_nombre ?? "—"}` : "sin hallazgo"}`);
}
ok(!!propuesto, "el capataz reporta y el agente propone un hallazgo");
if (!propuesto) process.exit(1);
ok(Hallazgo.safeParse(propuesto).success, "el hallazgo del chat cumple el contrato");
ok(propuesto.estado === "propuesto", "queda propuesto, no aprobado");
if (propuesto.tipo === "Falta baranda") ok(propuesto.prioridad === "rojo", "falta de baranda queda rojo (piso de prioridad)");

// 2. Aislamiento: la jefa de Biobío no lo ve, ni pidiendo la obra de Andes.
const ajena = await pedir(otraEmpresa, "GET", `/api/hallazgos?obra_id=${jefaBiobio.obra_id}`);
ok(ajena.status === 200 && !JSON.stringify(ajena.json).includes(propuesto.id), "Biobío no ve el hallazgo en su obra");
const cruzada = await pedir(otraEmpresa, "GET", `/api/hallazgos?obra_id=${obra}`);
ok(!JSON.stringify(cruzada.json ?? "").includes(propuesto.id), "Biobío pidiendo la obra de Andes tampoco", `HTTP ${cruzada.status}`);
const decideAjena = await pedir(otraEmpresa, "POST", `/api/hallazgos/${propuesto.id}/decision`, { accion: "aprobar" });
ok(decideAjena.status >= 400, "Biobío no puede aprobarlo", `HTTP ${decideAjena.status}`);

// 3. Solo la jefa decide.
const decideCapataz = await pedir(capataz, "POST", `/api/hallazgos/${propuesto.id}/decision`, { accion: "aprobar" });
ok(decideCapataz.status === 403, "el capataz no puede aprobar", `HTTP ${decideCapataz.status}`);
const lista = await pedir(laJefa, "GET", `/api/hallazgos?obra_id=${obra}`);
ok(lista.status === 200 && lista.json.some((h: any) => h.id === propuesto.id), "la jefa lo ve en su lista");
ok(Hallazgo.array().safeParse(lista.json).success, "la lista cumple el contrato");
let decision: any = { accion: "aprobar" };
if (!propuesto.asignacion_propuesta) {
  const [c] = await base.comoUsuario(jefa.token, (q) => q<{ id: string }>("select id from public.cuadrilla where obra_id = $1 order by nombre limit 1", [obra]));
  decision = { accion: "cambiar", asignacion: { cuadrilla_id: c!.id, trabajador_id: null }, motivo: "El agente no propuso cuadrilla" };
}
const aprobado = await pedir(laJefa, "POST", `/api/hallazgos/${propuesto.id}/decision`, decision);
ok(aprobado.status === 200 && ["aprobado", "modificado"].includes(aprobado.json?.estado), `la jefa decide (${decision.accion})`, `HTTP ${aprobado.status} ${aprobado.json?.estado ?? aprobado.texto.slice(0, 120)}`);
ok(!!aprobado.json?.asignacion, "queda asignado solo después de la decisión");

// 4. Registro: quién, qué, cuándo y por qué.
const reg = await pedir(laJefa, "GET", `/api/registro?obra_id=${obra}`);
ok(Registro.array().safeParse(reg.json).success, "el registro cumple el contrato");
const delHallazgo = (reg.json ?? []).filter((r: any) => r.hallazgo_id === propuesto.id);
ok(delHallazgo.some((r: any) => r.accion === "proponer" && r.quien.tipo === "agente"), "registro: el agente propuso");
ok(delHallazgo.some((r: any) => r.accion === decision.accion && r.quien.tipo === "persona" && r.quien.nombre === jefa.token.nombre), `registro: la jefa ${decision.accion === "aprobar" ? "aprobó" : "cambió"}`);
const regAjeno = await pedir(otraEmpresa, "GET", `/api/registro?obra_id=${jefaBiobio.obra_id}`);
ok(!JSON.stringify(regAjeno.json ?? "").includes(propuesto.id), "Biobío no ve ese registro");

// 5. Pausa: solo la jefa; con el agente en pausa no se procesan reportes.
const pausaCapataz = await pedir(capataz, "PUT", "/api/agente", { obra_id: obra, activo: false });
ok(pausaCapataz.status === 403, "el capataz no puede pausar", `HTTP ${pausaCapataz.status}`);
const pausa = await pedir(laJefa, "PUT", "/api/agente", { obra_id: obra, activo: false, motivo: "Prueba de integración 2.8" });
ok(EstadoAgente.safeParse(pausa.json).success && pausa.json.activo === false, "la jefa pausa el agente");
const estado = await pedir(capataz, "GET", `/api/agente?obra_id=${obra}`);
ok(estado.json?.activo === false, "el capataz ve el agente en pausa");
const enPausa = await chat("Hay una filtración en el baño del 304.");
ok(enPausa.status === 409 && enPausa.json?.error?.codigo === "agente_en_pausa", "en pausa, el chat responde agente_en_pausa", `HTTP ${enPausa.status}`);
const regPausa = await pedir(laJefa, "GET", `/api/registro?obra_id=${obra}`);
ok(regPausa.json?.some((r: any) => r.accion === "pausar_agente" && r.por_que === "Prueba de integración 2.8"), "registro: la pausa con su motivo");
const reanuda = await pedir(laJefa, "PUT", "/api/agente", { obra_id: obra, activo: true });
ok(reanuda.json?.activo === true, "la jefa lo reanuda");

await memoria?.pg.close();
console.log(fallas ? `\n${fallas} falla(s)` : "\nNúcleo OK de punta a punta");
process.exit(fallas ? 1 : 0);
