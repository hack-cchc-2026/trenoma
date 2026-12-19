/** Tarea 3.30: archivos en carpetas, documentos del agente y búsqueda desde el chat. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Documento, ListaArchivos, rutaLegible, type ArchivoObra, type ResumenDibujoCad } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { crearApp } from "../src/app.ts";
import type { LeerPlanos, MisPlanos } from "../src/archivos.ts";
import type { Alcance, Base } from "../src/base.ts";
import { decidir } from "../src/hallazgos.ts";
import { crearHerramientas } from "../src/herramientas.ts";
import { andes, biobio, bodeguero, chatear, crearBase, dice, jefa, jefaBiobio, modeloCon } from "./apoyo.ts";

const { pg, base, sinRls } = await crearBase();
const REYES = "aaaaaaaa-0000-4000-8000-000000000401";
const HENRIQUEZ = "bbbbbbbb-0000-4000-8000-000000000401";

const subir = async (q: Alcance, id: string, nombre: string, mas: { carpeta?: string; trabajador?: string; obra?: string | null } = {}) =>
  pg.query(
    "insert into public.archivo (id, empresa_id, obra_id, nombre, tipo, peso, carpeta, ruta, subido_por, trabajador_id) values ($1, $2, $3, $4, 'application/pdf', 1000, $5, $6, $7, $8)",
    [id, q.token.empresa_id, mas.obra === undefined ? q.obra_id : mas.obra, nombre, mas.carpeta ?? "General", `${q.token.empresa_id}/${id}/a.pdf`, q.token.sub, mas.trabajador ?? null],
  );

const ids = { andes: "", biobio: "" };
beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo, public.archivo cascade;");
  await subir(jefa, "contrato", "Contrato firmado.pdf", { carpeta: "Contratos", trabajador: REYES, obra: null });
  await subir(jefa, "lamina", "Lámina 04.pdf", { carpeta: "Planos" });
  await subir(andes, "charla", "Charla de seguridad.pdf", { carpeta: "Seguridad" });
  await subir(jefaBiobio, "ajeno", "Contrato SECRETO-BIOBIO.pdf", { trabajador: HENRIQUEZ, obra: null });
  for (const [k, q, texto] of [["andes", andes, "Gotea el baño"], ["biobio", biobio, "SECRETO-BIOBIO"]] as const) {
    const { rows } = await pg.query<{ id: string }>(
      `insert into public.hallazgo (empresa_id, obra_id, texto, tipo, prioridad, solucion_propuesta, reportado_por, foto_url, cuadrilla_propuesta_id, trabajador_propuesto_id)
       values ($1, $2, $3, 'Filtración', 'rojo', 'Cortar el agua. Normativa: DS 594.', $4, $5, $6, $7) returning id`,
      [q.token.empresa_id, q.obra_id, texto, q.token.sub, `${q.token.empresa_id}/f.jpg`,
        k === "andes" ? "aaaaaaaa-0000-4000-8000-000000000301" : "bbbbbbbb-0000-4000-8000-000000000301", k === "andes" ? REYES : HENRIQUEZ],
    );
    ids[k] = rows[0]!.id;
  }
});

const cad = (q: Alcance, nombre: string): ResumenDibujoCad => ({
  id: `d-${nombre}`, empresa_id: q.token.empresa_id, obra_id: q.obra_id, nombre, formato: "dwg", version: null, unidades: "m", en_metros: true, ancho: 1, largo: 1,
  capas: [], entidades: 1, avisos: [], subido_por: { id: "u", nombre: "Tomás Leiva" }, subido_en: "2026-12-01T10:00:00-03:00",
});

async function pedir(quien: Alcance, ruta: string, planos?: LeerPlanos) {
  const app = crearApp({
    base,
    planos,
    autorizar: async (_, roles) => {
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "no");
      return quien.token;
    },
  });
  const r = await app.request(ruta, { headers: { authorization: "Bearer sesion-de-prueba" } });
  return { status: r.status, json: await r.json() };
}
const listar = async (quien: Alcance, filtro = "", planos?: LeerPlanos) => {
  const { status, json } = await pedir(quien, `/api/archivos?obra_id=${quien.obra_id}${filtro}`, planos);
  assert.equal(status, 200, JSON.stringify(json));
  return ListaArchivos.parse(json);
};
const mapa = (l: ArchivoObra[]) => Object.fromEntries(l.map((a) => [a.id.split(":")[0] === "ia" ? a.nombre.replace(/ del .*/, "") : a.id.split(":")[0]!, rutaLegible(a.ruta)]));

test("la jefa ve cada archivo en su carpeta, con los documentos que arma el agente", async () => {
  const { archivos, aviso } = await listar(jefa, "", async (sesion, obra) => {
    assert.equal(sesion, "Bearer sesion-de-prueba");
    assert.equal(obra, jefa.obra_id);
    return [cad(jefa, "torre.dwg"), cad(biobio, "ajeno.dwg")];
  });
  assert.equal(aviso, null);
  assert.deepEqual(mapa(archivos), {
    contrato: "Trabajadores › J. Reyes",
    lamina: "Planos › Láminas y PDF",
    charla: "Documentos › De la empresa › Seguridad",
    foto: "Fotos de hallazgos",
    cad: "Planos › CAD (DWG y DXF)",
    "Propuesta H-001 · Filtración": "Documentos › Del agente › Propuestas por decidir",
    "Reporte diario": "Documentos › Del agente › Reportes diarios",
  });
});

test("quien no ve todo recibe lo suyo, lo compartido y los documentos del agente", async () => {
  assert.ok(!(await listar(andes)).archivos.some((a) => a.id === "contrato" || a.id === "lamina"));
  assert.ok((await listar(andes)).archivos.some((a) => a.id === "charla"));
  await pg.query("insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por) values ('lamina', $1, $2, $3)", [andes.token.empresa_id, andes.token.sub, jefa.token.sub]);
  assert.ok((await listar(andes)).archivos.some((a) => a.id === "lamina"));
  const bodega = (await listar(bodeguero)).archivos;
  assert.ok(bodega.length > 0 && bodega.every((a) => a.origen === "ia"), "ni archivos ni fotos de otros");
});

test("se busca por palabras, carpeta y persona, y si PLANO no responde lo avisa", async () => {
  const nombres = async (f: string) => (await listar(jefa, f)).archivos.map((a) => a.id.split(":")[0]).sort();
  assert.deepEqual(await nombres("&texto=contratos%20reyes"), ["contrato"]);
  assert.deepEqual(await nombres("&carpeta=planos"), ["lamina"]);
  assert.deepEqual(await nombres(`&trabajador_id=${REYES}`), ["contrato", "ia"]);
  assert.equal((await pedir(jefa, `/api/archivos?obra_id=${jefa.obra_id}&carpeta=otra`)).status, 400);
  const callado = console.error;
  console.error = () => {};
  const caido = await listar(jefa, "", () => Promise.reject(new Error("caído")));
  console.error = callado;
  assert.match(caido.aviso!, /planos CAD/);
  assert.ok(caido.archivos.length > 0);
});

test("el documento de un hallazgo pasa de propuesta a informe cuando la jefa decide", async () => {
  const ruta = `/api/documentos/hallazgo-${ids.andes}?obra_id=${andes.obra_id}`;
  const antes = Documento.parse((await pedir(andes, ruta)).json);
  assert.equal(antes.es_propuesta, true);
  assert.equal(antes.nombre, "Propuesta H-001 · Filtración");
  await decidir(base, jefa.token, ids.andes, { accion: "aprobar" });
  const despues = Documento.parse((await pedir(andes, ruta)).json);
  assert.equal(despues.es_propuesta, false);
  assert.equal(despues.nombre, "Informe H-001 · Filtración");
  const datos = Object.fromEntries(despues.secciones.flatMap((s) => s.datos).map((d) => [d.nombre, d.valor]));
  assert.equal(datos["Decidido por"], "Carla Muñoz");
  assert.ok(datos.Plazo);
  assert.ok(despues.secciones.find((s) => s.titulo === "Historial")!.lista.some((l) => l.texto.includes("aprobó H-001")));

  const diario = (await listar(andes)).archivos.find((a) => a.nombre.startsWith("Reporte diario"))!;
  const doc = Documento.parse((await pedir(andes, `/api/documentos/${diario.id.split(":")[2]}?obra_id=${andes.obra_id}`)).json);
  assert.equal(doc.clase, "diario");
  assert.ok(doc.secciones.some((s) => s.titulo === "Qué se hizo ese día"));
});

test("otra empresa no lista, no abre ni distingue lo ajeno de lo que no existe", async () => {
  assert.ok(!JSON.stringify(await listar(jefa)).includes("BIOBIO"));
  assert.equal((await pedir(jefa, `/api/archivos?obra_id=${biobio.obra_id}`)).status, 404);
  const ajeno = await pedir(jefa, `/api/documentos/hallazgo-${ids.biobio}?obra_id=${jefa.obra_id}`);
  const inventado = await pedir(jefa, `/api/documentos/hallazgo-nada?obra_id=${jefa.obra_id}`);
  assert.equal(ajeno.status, 404);
  assert.deepEqual(ajeno.json, inventado.json);
  for (const malo of ["dia-2020-01-01", "dia-hoy", "otro"]) assert.equal((await pedir(jefa, `/api/documentos/${malo}?obra_id=${jefa.obra_id}`)).status, 404, malo);
});

async function usar(entrada: object, quien: Alcance = jefa, con: Base = base, planos: MisPlanos = null) {
  const h = crearHerramientas(con, quien, { frases: [], fotos: [] }, () => {}, undefined, planos).buscar_archivos as unknown as { execute: Function; inputSchema: { parse: Function } };
  return h.execute(h.inputSchema.parse(entrada), { toolCallId: "1", messages: [], context: {} });
}

test("el chat encuentra archivos con los permisos de quien pregunta", async () => {
  const r = await usar({ trabajador: "reyes", texto: "contrato" });
  assert.deepEqual(r.archivos.map((a: { nombre: string; carpeta: string }) => [a.nombre, a.carpeta]), [["Contrato firmado.pdf", "Trabajadores › J. Reyes"]]);
  assert.match((await usar({ texto: "contrato firmado" }, andes)).aviso, /no digas que no existe/);
  // A la jefa no se le dice que la jefa se lo comparta.
  const jefaSinNada = (await usar({ texto: "licencia de grúa" })).aviso;
  assert.match(jefaSinNada, /subir en DB/);
  // Si el aviso la nombra, el modelo le habla de ella como si fuera otra persona.
  assert.doesNotMatch(jefaSinNada, /compart|jefa/);
  assert.equal((await usar({ texto: "H-001", carpeta: "documentos" }, andes)).archivos[0].nombre, "Propuesta H-001 · Filtración");
  assert.equal((await usar({ texto: "torre", carpeta: "planos" }, jefa, base, async () => [cad(jefa, "torre.dwg")])).total, 1);
  // Aunque la base no filtrara, la consulta solo pide los de la empresa del token.
  assert.ok(!JSON.stringify(await usar({}, jefa, sinRls)).includes("BIOBIO"));
});

test("en una conversación, la respuesta sale de buscar_archivos", async () => {
  const modelo = modeloCon([{ herramienta: "buscar_archivos", entrada: { texto: "charla" } }], "Está en Documentos.");
  const r = await chatear(base, modelo, andes, [dice("¿Dónde está la charla de seguridad?")]);
  assert.equal(r.status, 200);
  assert.ok(JSON.stringify(modelo.doStreamCalls.at(-1)!.prompt).includes("Charla de seguridad.pdf"));
});
