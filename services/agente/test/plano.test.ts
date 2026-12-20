import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { EnvioInterno, Plano, Recinto } from "@trenoma/contracts";
import { capa, neutro } from "@trenoma/ui/tokens";
import type { Alcance } from "../src/base.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { crearMotor } from "../src/vivo/motor.ts";
import { buscarRecinto, crearDibujarPlano, dibujarRecinto, leerPlanoInterno, parecidos, svgRecinto } from "../src/vivo/plano.ts";
import { andes, crearBase, jefa, jefaBiobio } from "./apoyo.ts";

// mandar_plano y el plano en el primer aviso de un trabajo: imagen del piso con el recinto marcado, solo de la obra propia.
const { pg, base } = await crearBase();
const a = (n: number) => `aaaaaaaa-0000-4000-8000-000000000${n}`;
const ROJAS = a(403);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
await pg.exec(`update public.trabajador set telefono = '+56 9 1111 0001', disponible = true where id = '${ROJAS}'; update public.trabajador set telefono = null where id = '${a(401)}';`);

const rect = (codigo: string, nombre: string, nivel: number, x: number, y: number, w: number, h: number): Recinto => ({
  id: `rec-${codigo}`, codigo, nombre, nivel, m2: w * h,
  poligono: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
});
/** El piso 1 de Los Aromos (datos/planilla-los-aromos.csv), con un muro, y un recinto del piso 2. */
const PLANO: Plano = {
  id: "plano-aromos", empresa_id: andes.token.empresa_id, obra_id: andes.obra_id, ancho: 14, largo: 9, validado: true, creado_en: "2026-12-19T12:00:00.000Z",
  niveles: [{ numero: 1, nombre: "Piso 1", cota: 0, altura: 2.4 }, { numero: 2, nombre: "Piso 2", cota: 2.6, altura: 2.4 }],
  recintos: [
    rect("D-101-E", "D-101 · Estar", 1, 0, 0, 5, 4), rect("D-101-B", "D-101 · Baño", 1, 5, 0, 2, 4),
    rect("D-102-D1", "D-102 · Dormitorio 1", 1, 7, 0, 5, 4), rect("D-102-B", "D-102 · Baño", 1, 12, 0, 2, 4),
    rect("P-101", "Piso 1 · Pasillo P-101", 1, 0, 4, 14, 1.5), rect("D-201-B", "D-201 · Baño", 2, 5, 0, 2, 4),
  ],
  capas: [{ id: "arquitectura", elementos: [{ id: "m1", nivel: 1, base: 0, forma: "poligono", altura: 2.4, puntos: [{ x: 0, y: -0.15 }, { x: 14, y: -0.15 }, { x: 14, y: 0 }, { x: 0, y: 0 }] }] }],
};

/** Quién pidió qué plano: el agente nunca debe pedir el de otra empresa. */
const pedidos: [string, string][] = [];
const dibujarPlano = crearDibujarPlano(async (empresa_id, obra_id) => {
  pedidos.push([empresa_id, obra_id]);
  return empresa_id === PLANO.empresa_id && obra_id === PLANO.obra_id ? PLANO : null;
});
let enviados: EnvioInterno[] = [];
const motor = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), "enviado"), dibujarPlano });

beforeEach(async () => {
  enviados = [];
  pedidos.length = 0;
  await pg.exec("truncate public.mensaje_agente, public.paso_agente, public.asistencia, public.registro, public.hallazgo cascade;");
});

function herramienta(quien: Alcance, nombre: "mandar_plano" | "mandar_mensaje" = "mandar_plano") {
  const h = crearHerramientas(base, quien, { frases: [], fotos: [] }, () => {}, motor);
  const opciones = { toolCallId: "1", messages: [], context: {} };
  return {
    usar: async (entrada: unknown, cual = nombre): Promise<Record<string, unknown> | string> => {
      const t = h[cual] as unknown as { execute: Function; inputSchema: { parse: Function } };
      try {
        return await t.execute(t.inputSchema.parse(entrada), opciones);
      } catch (e) {
        return `error: ${(e as Error).message}`;
      }
    },
  };
}

test("dibuja el piso del recinto con el recinto marcado, su código, nombre y piso, en PNG y con los colores del tema", () => {
  const r = buscarRecinto(PLANO, "d 101 b")!;
  assert.equal(r.codigo, "D-101-B");
  const { svg, piso } = svgRecinto(PLANO, r);
  assert.equal(piso, "Piso 1");
  assert.match(svg, /D-101-B · Baño/);
  assert.match(svg, /Piso 1 · 8 m²/);
  assert.ok(svg.includes(`fill="${neutro.tinta}"`), "el recinto va marcado en tinta");
  assert.ok(!svg.includes("D-201-B"), "solo el piso del recinto");
  // Ningún color fuera de los tokens (rojo, amarillo y verde son solo para prioridad).
  const tokens = new Set<string>([...Object.values(neutro), ...Object.values(capa)]);
  for (const color of svg.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) assert.ok(tokens.has(color), `color suelto ${color}`);

  const { png } = dibujarRecinto(PLANO, r);
  assert.deepEqual(png.subarray(0, 8), PNG);
  assert.ok(png.length > 5_000, "trae dibujo y texto");
  assert.deepEqual(parecidos(PLANO, "101"), ["D-101-E", "D-101-B", "P-101"]);
});

test("pide el plano a PLANO por la ruta interna con la clave, y no acepta el de otra obra", async () => {
  const llamadas: { url: string; auth: string }[] = [];
  const leer = leerPlanoInterno("http://plano:4003/", "clave", async (url, init) => {
    llamadas.push({ url: String(url), auth: (init?.headers as Record<string, string>).Authorization });
    return String(url).includes("obra-sin-plano") ? new Response("{}", { status: 404 }) : Response.json(PLANO);
  });
  assert.equal((await leer(PLANO.empresa_id, PLANO.obra_id))?.id, "plano-aromos");
  assert.equal(llamadas[0]!.url, `http://plano:4003/interno/plano?empresa_id=${PLANO.empresa_id}&obra_id=${PLANO.obra_id}`);
  assert.equal(llamadas[0]!.auth, "Bearer clave");
  assert.equal(await leer(PLANO.empresa_id, "obra-sin-plano"), null);
  assert.equal(await leer(jefaBiobio.token.empresa_id, PLANO.obra_id), null, "un plano con otros ids no se usa");
});

test("«mándale el plano del D-101-B a M. Rojas» le manda la imagen a su celular y queda anotado", async () => {
  const r = (await herramienta(jefa).usar({ para: "M. Rojas", codigo_recinto: "d-101-b", texto: "Es el baño que gotea" })) as Record<string, string>;
  assert.equal(r.para, "M. Rojas");
  assert.equal(r.estado, "plano enviado por WhatsApp");
  assert.deepEqual(pedidos, [[jefa.token.empresa_id, jefa.obra_id]]);

  assert.equal(enviados.length, 1);
  const [e] = enviados;
  assert.equal(e!.empresa_id, jefa.token.empresa_id);
  assert.equal(e!.telefono, "56911110001");
  assert.equal(e!.texto, "Carla Muñoz te manda el plano de *D-101-B · Baño*, Piso 1.\nEs el baño que gotea");
  assert.equal(e!.imagen?.tipo, "image/png");
  assert.deepEqual(Buffer.from(e!.imagen!.datos, "base64").subarray(0, 8), PNG);

  const { rows } = await pg.query<{ trabajador_id: string; estado: string }>("select trabajador_id, estado from public.mensaje_agente");
  assert.deepEqual(rows, [{ trabajador_id: ROJAS, estado: "enviado" }]);
});

test("«¿dónde queda?»: con para «yo» le llega a quien pregunta", async () => {
  const r = (await herramienta(andes).usar({ para: "yo", codigo_recinto: "P-101", texto: null })) as Record<string, string>;
  assert.equal(r.para, "Pedro Soto");
  assert.deepEqual([enviados[0]!.usuario_id, enviados[0]!.texto], [andes.token.sub, "Plano de *P-101 · Pasillo P-101*, Piso 1."]);
});

test("nada sale de la empresa: otra empresa no encuentra a M. Rojas ni lee este plano", async () => {
  const otra = herramienta(jefaBiobio);
  assert.match(String(await otra.usar({ para: "M. Rojas", codigo_recinto: "D-101-B" })), /^error: No hay nadie con ese nombre/);
  assert.match(String(await otra.usar({ para: "yo", codigo_recinto: "D-101-B" })), /^error: Esta obra todavía no tiene plano/);
  assert.ok(pedidos.every(([empresa]) => empresa === jefaBiobio.token.empresa_id), JSON.stringify(pedidos));
  assert.equal(enviados.length, 0);
});

test("un recinto que no está, alguien sin celular o pasar el tope: no sale nada y se dice por qué", async () => {
  const h = herramienta(jefa);
  assert.match(String(await h.usar({ para: "M. Rojas", codigo_recinto: "R-105" })), /no está en el plano/);
  assert.match(String(await h.usar({ para: "M. Rojas", codigo_recinto: "D-101" })), /Parecidos: D-101-E, D-101-B/);
  assert.match(String(await h.usar({ para: "J. Reyes", codigo_recinto: "D-101-B" })), /no tiene celular/);
  assert.equal(enviados.length, 0);
  // Planos y mensajes comparten el tope de 3 por respuesta.
  await h.usar({ para: "M. Rojas", texto: "uno" }, "mandar_mensaje");
  await h.usar({ para: "M. Rojas", codigo_recinto: "D-101-B" });
  await h.usar({ para: "M. Rojas", codigo_recinto: "D-102-B" });
  assert.match(String(await h.usar({ para: "M. Rojas", codigo_recinto: "D-101-E" })), /Ya mandaste 3/);
});

test("sin PLANO en el servidor, la herramienta lo dice y no manda nada", async () => {
  const sinPlano = crearMotor({ base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), "enviado") });
  const h = crearHerramientas(base, jefa, { frases: [], fotos: [] }, () => {}, sinPlano).mandar_plano as unknown as { execute: Function };
  await assert.rejects(h.execute({ para: "M. Rojas", codigo_recinto: "D-101-B", texto: null }, {}), /no puede mandar planos/);
  assert.equal(enviados.length, 0);
});

test("al encargarle un trabajo, el primer aviso lleva el plano del recinto; lo que sigue va sin imagen", async () => {
  await pg.exec(`
    update public.obra set agente_pausado = false, autonomia = 'por_color', autonomia_por = '${jefa.token.sub}' where id = '${andes.obra_id}';
    insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('${andes.token.empresa_id}', '${andes.obra_id}', '${ROJAS}', 'app');
  `);
  const reportar = async (recinto: string | null) => {
    const { rows } = await pg.query<{ codigo: string }>(
      `insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, tipo, prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, recinto_id)
       values ($1, $2, $3, 'Gotea el baño', 'Filtración', 'amarillo', 'Cambiar el sifón', $4, $5, (select id from public.recinto where obra_id = $2 and codigo = $6)) returning codigo`,
      [andes.token.empresa_id, andes.obra_id, andes.token.sub, a(302), ROJAS, recinto],
    );
    return rows[0]!.codigo;
  };
  const primero = await reportar("D-101-B");
  await motor.revisar(andes.token.empresa_id, andes.obra_id);
  const aRojas = enviados.filter((e) => e.telefono === "56911110001");
  assert.equal(aRojas.length, 1, JSON.stringify(enviados.map((e) => e.texto)));
  assert.match(aRojas[0]!.texto, new RegExp(`te toca \\*${primero}`));
  assert.equal(aRojas[0]!.imagen?.tipo, "image/png");
  assert.deepEqual(pedidos, [[andes.token.empresa_id, andes.obra_id]]);

  // Un segundo trabajo se le suma a la fila: ese aviso no repite el plano del primero.
  await reportar("D-102-B");
  await motor.revisar(andes.token.empresa_id, andes.obra_id);
  const despues = enviados.filter((e) => e.telefono === "56911110001").slice(1);
  assert.ok(despues.length >= 1, "le avisó lo que se sumó");
  assert.ok(despues.every((e) => e.imagen === undefined));
});

test("si el plano falla, el aviso del trabajo sale igual, como texto", async () => {
  const roto = crearMotor({
    base, respiroMs: 0, modeloPara: async () => null, enviar: async (e) => (enviados.push(e), "enviado"),
    dibujarPlano: async () => { throw new Error("PLANO caído"); },
  });
  await pg.exec(`
    update public.obra set agente_pausado = false, autonomia = 'por_color', autonomia_por = '${jefa.token.sub}' where id = '${andes.obra_id}';
    insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('${andes.token.empresa_id}', '${andes.obra_id}', '${ROJAS}', 'app');
    insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, tipo, prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, recinto_id)
      values ('${andes.token.empresa_id}', '${andes.obra_id}', '${andes.token.sub}', 'Gotea', 'Filtración', 'amarillo', 'Cambiar el sifón', '${a(302)}', '${ROJAS}', '${a(502)}');
  `);
  await roto.revisar(andes.token.empresa_id, andes.obra_id);
  const aRojas = enviados.filter((e) => e.telefono === "56911110001");
  assert.equal(aRojas.length, 1);
  assert.equal(aRojas[0]!.imagen, undefined);
});
