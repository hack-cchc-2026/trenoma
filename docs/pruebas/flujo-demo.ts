/**
 * Ensayo automático de la demo (docs/demo-final.md), de punta a punta y sin Docker:
 *
 * 1. DATOS: base en memoria (PGlite) con las migraciones, el seed y `datos/demo/demo-limpia.sql`.
 *    Carla Muñoz (jefa) y Pedro Soto (capataz) quedan con cuenta, como si hubieran usado sus invitaciones.
 * 2. La jefa deja la autonomía en «Según el color».
 * 3. El capataz manda la foto y «Falta la baranda en el pasillo P-201…» por el chat. El agente busca el
 *    recinto, la partida y la cuadrilla, y propone el hallazgo H-003, rojo, en P-201.
 * 4. El agente de fondo (motor) elige a J. Reyes (está en la obra y es de obra gruesa; H. Paredes no llegó),
 *    le pide proteger la zona y le pide el visto bueno a la jefa por WhatsApp.
 * 5. J. Reyes responde «3» (zona protegida). La jefa responde «OK H-003». J. Reyes recibe la reparación.
 * 6. J. Reyes responde «1» (voy), «3» (listo) y manda la foto. El agente la revisa y le avisa a la jefa.
 * 7. La jefa responde «OK H-003»: queda cerrado. El registro tiene cada paso, y otra empresa no ve nada.
 *
 * Lo que se simula: el modelo de IA (sus respuestas están escritas aquí) y WhatsApp (los mensajes quedan en
 * una lista en vez de salir por Kapso). El resto es el código real del agente y la base real.
 *
 * Correr desde la raíz, después de `pnpm install`:
 *   node docs/pruebas/flujo-demo.ts
 */
import assert from "node:assert/strict";
import type { EnvioInterno } from "../../packages/contracts/src/index.ts";
import { ErrorSesion } from "../../db/login/src/index.ts";
import { crearApp } from "../../services/agente/src/app.ts";
import type { Alcance } from "../../services/agente/src/base.ts";
import { crearMotor } from "../../services/agente/src/vivo/motor.ts";
import { andes, crearBase, modeloCon } from "../../services/agente/test/apoyo.ts";

const SECRETO = "secreto-de-ensayo";
const CEL_REYES = "+56 9 2222 0001";
const TEL_REYES = "56922220001";
const FOTO = { tipo: "image/jpeg" as const, datos: Buffer.from("foto de la baranda").toString("base64") };
const FRASE = "Falta la baranda en el pasillo P-201, al lado de la escalera. Está pasando gente.";

let pasoActual = "";
const paso = (t: string) => {
  pasoActual = t;
  console.log(`\n${t}`);
};
const ok = (t: string) => console.log(`  ✓ ${t}`);

// ─── 1. Base limpia de la demo ──────────────────────────────────────────────
paso("1. Base limpia: migraciones, seed y datos/demo/demo-limpia.sql");
const { pg, base } = await crearBase("datos/demo/demo-limpia.sql");
const uno = async <T>(texto: string, valores: unknown[] = []) => (await pg.query<T>(texto, valores)).rows[0]!;

const { empresa, obra } = await uno<{ empresa: string; obra: string }>(
  "select e.id as empresa, o.id as obra from public.empresa e join public.obra o on o.empresa_id = e.id where e.nombre = 'Constructora Los Andes (ficticia)'",
);
await pg.query("update public.trabajador set telefono = $1 where empresa_id = $2 and nombre = 'J. Reyes'", [CEL_REYES, empresa]);
const cuenta = async (nombre: string, rol: "jefa_obra" | "capataz") =>
  (await uno<{ id: string }>(
    "insert into public.usuario (empresa_id, nombre, email, rol, administra) values ($1, $2, $3, $4, $5) returning id",
    [empresa, nombre, `${nombre.split(" ")[0]!.toLowerCase()}@ensayo.example`, rol, rol === "jefa_obra"],
  )).id;
const persona = (id: string, nombre: string, rol: "jefa_obra" | "capataz"): Alcance => ({
  token: { sub: id, nombre, empresa_id: empresa, rol, exp: 9_999_999_999 },
  obra_id: obra,
});
const carla = persona(await cuenta("Carla Muñoz", "jefa_obra"), "Carla Muñoz", "jefa_obra");
const pedro = persona(await cuenta("Pedro Soto", "capataz"), "Pedro Soto", "capataz");

const conteo = await uno<Record<string, number>>(
  `select (select count(*)::int from public.recinto where obra_id = $1) as recintos,
          (select count(*)::int from public.trabajador where empresa_id = $2) as trabajadores,
          (select count(*)::int from public.en_obra where obra_id = $1) as en_obra,
          (select count(*)::int from public.hallazgo where obra_id = $1) as hallazgos`,
  [obra, empresa],
);
assert.deepEqual(conteo, { recintos: 20, trabajadores: 9, en_obra: 8, hallazgos: 2 });
ok("20 recintos, 9 trabajadores, 8 en la obra hoy (falta H. Paredes) y H-001 y H-002 cerrados");

const ids = await uno<{ cuadrilla: string; reyes: string }>(
  `select c.id as cuadrilla, t.id as reyes from public.cuadrilla c join public.trabajador t on t.cuadrilla_id = c.id
   where c.obra_id = $1 and c.especialidad = 'obra_gruesa' and t.nombre = 'J. Reyes'`,
  [obra],
);

// ─── Servicios: agente con modelo simulado y WhatsApp simulado ───────────────
let enviados: EnvioInterno[] = [];
let modeloFondo: unknown = null;
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => modeloFondo as never, enviar: async (e) => (enviados.push(e), "enviado") });

const modeloChat = modeloCon(
  [
    { herramienta: "buscar_recintos", entrada: { texto: "P-201", nivel: 2 } },
    { herramienta: "buscar_partidas", entrada: { texto: "", especialidad: "obra_gruesa" } },
    { herramienta: "ver_cuadrillas", entrada: { especialidad: "obra_gruesa", texto: "" } },
  ],
  [
    {
      herramienta: "proponer_hallazgo",
      entrada: {
        frase: FRASE,
        foto: 1,
        tipo: "Falta baranda",
        codigo_recinto: "P-201",
        codigo_partida: null,
        prioridad: "rojo",
        solucion: "Cerrar el paso al pasillo y señalizar. Instalar baranda provisoria firme junto a la escalera. Revisar que aguante antes de abrir el paso.",
        cuadrilla_id: ids.cuadrilla,
        trabajador_id: ids.reyes,
      },
    },
  ],
  "Listo: dejé H-003 (Falta baranda) en P-201, rojo, para que la jefa de obra lo apruebe.",
);

const app = (quien: Alcance) =>
  crearApp({
    base,
    motor,
    modelo: modeloChat,
    secreto: SECRETO,
    autorizar: async (_, roles) => {
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return quien.token;
    },
  });
const pedir = async (quien: Alcance, metodo: string, ruta: string, cuerpo?: unknown, headers: Record<string, string> = {}) => {
  const r = await app(quien).request(ruta, {
    method: metodo,
    headers: { "content-type": "application/json", ...headers },
    ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
  });
  const texto = await r.text();
  let json: any = texto;
  try {
    json = JSON.parse(texto);
  } catch {}
  return { status: r.status, json, texto };
};
const vueltas = async (n = 3) => {
  for (let i = 0; i < n; i++) await motor.revisar(empresa, obra);
};
const reyesEscribe = async (texto: string, foto: typeof FOTO | null = null) => {
  const { status, json } = await pedir(carla, "POST", "/interno/recibir", { empresa_id: empresa, telefono: TEL_REYES, texto, foto }, { authorization: `Bearer ${SECRETO}` });
  assert.equal(status, 200, JSON.stringify(json));
  await new Promise((r) => setTimeout(r, 20));
  await vueltas();
  return json.respuesta as string | null;
};
const jefaResponde = async (texto: string) => {
  const { status, json } = await pedir(carla, "POST", "/api/agente/respuesta", { texto, en_conversacion: false });
  assert.equal(status, 200, JSON.stringify(json));
  await vueltas(2);
  return json.respuesta as string | null;
};
const aReyes = () => enviados.filter((e) => e.telefono === TEL_REYES).map((e) => e.texto);
const aJefa = () => enviados.filter((e) => e.usuario_id === carla.token.sub).map((e) => e.texto);
const h003 = () => uno<{ id: string; estado: string; prioridad: string; trabajador_id: string | null; aprobado_por: string | null }>(
  "select id, estado, prioridad, trabajador_id, aprobado_por from public.hallazgo where obra_id = $1 and codigo = 'H-003'", [obra]);

try {
  // ─── 2. Autonomía ──────────────────────────────────────────────────────────
  paso("2. La jefa deja «Cuánto decide solo» en «Según el color»");
  const aut = await pedir(carla, "PUT", "/api/agente/autonomia", { obra_id: obra, autonomia: "por_color" });
  assert.equal(aut.status, 200, aut.texto);
  assert.equal((await pedir(pedro, "PUT", "/api/agente/autonomia", { obra_id: obra, autonomia: "apagado" })).status, 403);
  ok("queda en por_color; el capataz no puede cambiarla (403)");

  // ─── 3. Reporte del capataz ────────────────────────────────────────────────
  paso("3. El capataz manda la foto y la frase por el chat");
  const chat = await pedir(pedro, "POST", "/api/chat", {
    obra_id: obra,
    messages: [{
      id: "m1",
      role: "user",
      parts: [
        { type: "text", text: "Foto 1:" },
        { type: "file", mediaType: "image/jpeg", url: `data:image/jpeg;base64,${FOTO.datos}` },
        { type: "text", text: FRASE },
      ],
    }],
  });
  assert.equal(chat.status, 200, chat.texto);
  assert.match(chat.texto, /data-hallazgo/, "llega la tarjeta del hallazgo");
  const propuesto = await h003();
  assert.deepEqual([propuesto.estado, propuesto.prioridad], ["propuesto", "rojo"]);
  ok("H-003 · Falta baranda · P-201 · Rojo, propuesto (espera a la jefa)");

  // ─── 4. Agente de fondo ────────────────────────────────────────────────────
  paso("4. El agente de fondo elige a la persona, pide proteger y le pide el visto bueno a la jefa");
  await vueltas();
  assert.match(aReyes()[0] ?? "", /J\. Reyes[^]*Solo esto por ahora/, `a J. Reyes: ${aReyes()[0]}`);
  ok(`a J. Reyes: «${aReyes()[0]!.split("\n")[0]}…»`);
  assert.match(aJefa()[0] ?? "", /Propongo a \*J\. Reyes\*[^]*OK H-003/, `a la jefa: ${aJefa()[0]}`);
  ok(`a la jefa: «${aJefa()[0]!.split("\n")[0]}…»`);
  assert.equal((await h003()).estado, "propuesto", "la reparación no parte sin la jefa");
  ok("la reparación no parte sin la jefa");

  // ─── 5. Protección y aprobación ────────────────────────────────────────────
  paso("5. J. Reyes protege la zona y la jefa aprueba por WhatsApp");
  await reyesEscribe("3");
  assert.match(aJefa().at(-1)!, /protegida/);
  ok("la jefa sabe que la zona quedó protegida");
  assert.match((await jefaResponde("OK H-003"))!, /J\. Reyes/);
  const aprobado = await h003();
  assert.deepEqual([aprobado.estado, aprobado.aprobado_por, aprobado.trabajador_id], ["aprobado", carla.token.sub, ids.reyes]);
  assert.match(aReyes().at(-1)!, /te toca[^]*Rojo · Hoy/);
  ok("H-003 aprobado por Carla y la reparación le llega a J. Reyes");

  // ─── 6. Trabajo y foto ─────────────────────────────────────────────────────
  paso("6. J. Reyes va, termina y manda la foto; el agente la revisa");
  assert.ok(await reyesEscribe("1"));
  assert.match((await reyesEscribe("3"))!, /foto/i);
  // Lo que respondería un modelo con visión al revisar la foto de cierre.
  modeloFondo = {
    specificationVersion: "v4",
    provider: "prueba",
    modelId: "modelo-de-prueba",
    supportedUrls: {},
    doStream: async () => {
      throw new Error("La revisión de la foto no usa stream");
    },
    doGenerate: async () => ({
      content: [{ type: "tool-call", toolCallId: "1", toolName: "responder", input: JSON.stringify({ resuelto: "si", detalle: "Se ve la baranda instalada junto a la escalera" }) }],
      finishReason: { unified: "tool-calls", raw: undefined },
      usage: { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } },
      warnings: [],
    }),
  };
  await reyesEscribe("", FOTO);
  assert.match(aJefa().at(-1)!, /J\. Reyes dice que terminó[^]*Parece resuelto[^]*OK H-003/);
  assert.equal((await h003()).estado, "aprobado", "el agente no cierra solo");
  ok("la jefa recibe «J. Reyes dice que terminó… Parece resuelto»; el agente no cierra solo");

  // ─── 7. Cierre, registro y aislamiento ─────────────────────────────────────
  paso("7. La jefa cierra; el registro y el aislamiento");
  assert.match((await jefaResponde("OK H-003"))!, /cerrado/);
  assert.equal((await h003()).estado, "cerrado");
  ok("H-003 cerrado");
  const registro = await pedir(carla, "GET", `/api/registro?obra_id=${obra}`);
  const deH003 = (registro.json as { que: string; quien: { tipo: string; nombre?: string } }[]).filter((r) => r.que.includes("H-003")).map((r) => r.que).reverse();
  assert.deepEqual(deH003.filter((q) => /^(propuso|aprobó|cerró) H-003$/.test(q)), ["propuso H-003", "aprobó H-003", "cerró H-003"], JSON.stringify(deH003));
  ok(`registro de H-003: ${deH003.join(" → ")}`);
  const otra = await pedir(andes, "GET", `/api/hallazgos?obra_id=${obra}`);
  assert.ok(otra.status >= 400 || (Array.isArray(otra.json) && otra.json.length === 0), `otra empresa: ${otra.status} ${otra.texto}`);
  ok(`Andes Sur no ve la obra de la demo (${otra.status})`);

  console.log(`\nListo: el flujo de la demo funciona de punta a punta (${enviados.length} mensajes de WhatsApp simulados).`);
  console.log("\nMensajes, en orden:");
  for (const e of enviados) console.log(`  → ${e.telefono ? "J. Reyes" : "Jefa"}: ${e.texto.replace(/\n+/g, " ⏎ ").slice(0, 160)}`);
} catch (e) {
  console.error(`\n✗ Falló en: ${pasoActual}\n`, e);
  process.exitCode = 1;
} finally {
  await pg.close();
}
