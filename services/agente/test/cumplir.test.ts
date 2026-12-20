import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { Plano } from "@trenoma/contracts";
import { crearApp } from "../src/app.ts";
import type { Alcance } from "../src/base.ts";
import { AVISO_NO_HECHO, dijoSinHacer } from "../src/cumplir.ts";
import { andes, crearBase, dice, jefa, modeloCon } from "./apoyo.ts";

/** El agente no dice que hizo algo que no hizo, y lo que reporta queda con su foto y en el plano. */
const { pg, base } = await crearBase();
beforeEach(() => pg.exec("truncate public.registro, public.hallazgo cascade; delete from public.recinto where codigo like 'X-%'"));

const FRASE = "Hay filtración en el baño del 204";
const propuesta = (cambios = {}) => [
  {
    herramienta: "proponer_hallazgo",
    entrada: {
      frase: FRASE, foto: null, tipo: "Filtración", codigo_recinto: "D-204-B", codigo_partida: "3.2.1", prioridad: "amarillo",
      solucion: "Cortar el agua del baño y proteger el piso de abajo. Buscar la unión rota y cambiarla. Probar con agua antes de cerrar",
      cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000302", trabajador_id: "aaaaaaaa-0000-4000-8000-000000000403", ...cambios,
    },
  },
];
const plano = (...codigos: string[]) =>
  ({ empresa_id: andes.token.empresa_id, obra_id: andes.obra_id, recintos: codigos.map((codigo) => ({ id: `rec-${codigo}`, codigo, nombre: `Sala ${codigo}`, nivel: 1, m2: 12, poligono: [] })) }) as unknown as Plano;

async function chatear(quien: Alcance, modelo: ReturnType<typeof modeloCon>, messages: unknown[], mas: { mapa?: boolean; leerPlano?: () => Promise<Plano | null> } = {}) {
  const app = crearApp({ base, modelo, leerPlano: mas.leerPlano, autorizar: async () => quien.token });
  const r = await app.request("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ obra_id: quien.obra_id, messages, mapa: mas.mapa }) });
  assert.equal(r.status, 200);
  const cuerpo = await r.text();
  const texto = cuerpo.split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6))).filter((p) => p.type === "text-delta").map((p) => p.delta).join("");
  return { cuerpo, texto };
}
const guardados = async () =>
  (await pg.query<{ codigo: string | null; foto_url: string | null }>("select r.codigo, h.foto_url from public.hallazgo h left join public.recinto r on r.id = h.recinto_id order by h.creado_en")).rows;

test("si dice que guardó sin guardar, la persona no lo lee y el agente lo hace de verdad", async () => {
  const modelo = modeloCon("Listo, dejé guardado el hallazgo de la filtración.", propuesta(), "Guardé la filtración del baño. M. Rojas corta el agua primero.");
  const { texto } = await chatear(andes, modelo, [dice(FRASE)]);
  assert.equal(texto, "Guardé la filtración del baño. M. Rojas corta el agua primero.");
  assert.equal((await guardados()).length, 1);
});

test("si insiste en decirlo sin hacerlo, la persona lee que no quedó nada", async () => {
  const { texto } = await chatear(andes, modeloCon("Reporte creado con éxito. Ya lo agregué al plano."), [dice(FRASE)]);
  assert.equal(texto, AVISO_NO_HECHO.reporte);
  assert.equal((await guardados()).length, 0);
});

test("si la propuesta fue rechazada, tampoco puede decir que quedó", async () => {
  const { texto } = await chatear(andes, modeloCon(propuesta({ codigo_recinto: "NO-EXISTE" }), "Quedó registrado el problema."), [dice(FRASE)]);
  assert.equal(texto, AVISO_NO_HECHO.reporte);
});

test("si lo anuncia y después sí lo guarda, queda una sola vez", async () => {
  // El anuncio va en el mismo paso en que llama a otra herramienta, y al final no escribe nada.
  const modelo = modeloCon([{ herramienta: "ver_obra", entrada: {} }], propuesta(), "");
  const original = modelo.doStream;
  let n = 0;
  modelo.doStream = async (o) => {
    const r = await original(o);
    if (n++ > 0) return r;
    const partes = [{ type: "text-start", id: "a" }, { type: "text-delta", id: "a", delta: "Voy a crear el reporte." }, { type: "text-end", id: "a" }];
    const lector = r.stream.getReader();
    return { ...r, stream: new ReadableStream({ async start(c) { for (const p of partes) c.enqueue(p as never); for (let x = await lector.read(); !x.done; x = await lector.read()) c.enqueue(x.value); c.close(); } }) };
  };
  const { texto } = await chatear(andes, modelo, [dice(FRASE)]);
  assert.equal((await guardados()).length, 1);
  assert.match(texto, /propuesta lista/);
});

test("una respuesta honesta sale igual y no gasta otra llamada", async () => {
  const modelo = modeloCon("¿En qué recinto está la filtración?");
  assert.equal((await chatear(andes, modelo, [dice("Hay una filtración")])).texto, "¿En qué recinto está la filtración?");
  assert.equal(modelo.doStreamCalls.length, 1);
});

test("reconoce cuándo dice algo que no hizo", () => {
  const nada = { hechas: new Set<string>(), vistos: "" };
  for (const t of ["Registré el problema", "Le avisé a P. Salas por WhatsApp", "Te dejé programado el recordatorio", "Listo, marqué la zona en el plano", "Voy a crear el reporte ahora.", "He guardado tu reporte"]) {
    assert.ok(dijoSinHacer(t, nada), t);
  }
  for (const t of ["No quedó guardado nada todavía", "No le avisé a nadie", "El WhatsApp a Ana no salió", "¿Te refieres al baño B? Cuéntame más", "Para que guarde el reporte, dime el lugar", "Hay 3 reportes abiertos", "¿Quieres que lo registre?"]) {
    assert.equal(dijoSinHacer(t, nada), null, t);
  }
  // Un código que nadie buscó ni nombró es inventado. Si lo nombró la persona, se le puede preguntar por él.
  assert.equal(dijoSinHacer("Ya está reportado: es el H-003", nada), "dato");
  assert.equal(dijoSinHacer("Ya está reportado: es el H-003", { hechas: new Set(["ver_hallazgos"]), vistos: '{"codigo":"H-003"}' }), null);
  assert.equal(dijoSinHacer("¿El H-003 es el del baño?", { ...nada, persona: "sigue igual el H-003" }), null);
  assert.equal(dijoSinHacer("El H-003 está aprobado", { ...nada, persona: "¿cómo va el H-003?" }), "dato");
  assert.equal(dijoSinHacer("No hay ningún H-050 en esta obra", { ...nada, vistos: "No hay hallazgo H-050 en esta obra" }), null);
  assert.equal(dijoSinHacer("Guardé el H-001", { hechas: new Set(["proponer_hallazgo"]), vistos: '{"codigo":"H-001"}' }), null);
  // Contar lo que ya pasó, con lo que devolvió una búsqueda, no es inventar.
  assert.equal(dijoSinHacer("El H-003 quedó registrado ayer", { hechas: new Set(["ver_hallazgo"]), vistos: '{"codigo":"H-003"}' }), null);
  assert.ok(dijoSinHacer("El H-004 quedó registrado", { hechas: new Set(["ver_hallazgos"]), vistos: '{"codigo":"H-003"}' }));
});

const PNG = { type: "file", mediaType: "image/png", url: "data:image/png;base64,AAAA" };
const RUTA = `${andes.token.empresa_id}/${andes.obra_id}/0f8e.png`;

test("si olvida la foto, se le recuerda una vez y el hallazgo queda con ella", async () => {
  const mensaje = { id: "m", role: "user", metadata: { foto_id: RUTA }, parts: [PNG, { type: "text", text: FRASE }] };
  await chatear(andes, modeloCon(propuesta(), propuesta({ foto: 1 }), "Listo"), [mensaje]);
  assert.deepEqual(await guardados(), [{ codigo: "D-204-B", foto_url: RUTA }]);
});

test("una foto sin decir dónde no se guarda sin ubicar: primero pregunta el lugar", async () => {
  const buscar = [{ herramienta: "buscar_recintos", entrada: {} }, { herramienta: "buscar_partidas", entrada: {} }];
  const sola = { id: "m", role: "user", metadata: { foto_id: RUTA }, parts: [PNG] };
  const sinLugar = propuesta({ codigo_recinto: null, foto: 1 });
  await chatear(andes, modeloCon(buscar, sinLugar, "¿Dónde es?"), [sola]);
  assert.deepEqual(await guardados(), []);
  // Si ya preguntó y la persona no sabe, se guarda sin ubicar.
  await chatear(andes, modeloCon(buscar, sinLugar, "Listo"), [sola, dice("¿Dónde es?", "assistant"), dice("No sé")]);
  assert.deepEqual(await guardados(), [{ codigo: null, foto_url: RUTA }]);
});

const marcado = (codigo: string) => ({ ...dice("Hay agua en el muro"), metadata: { zona: { recinto_id: `rec-${codigo}`, codigo, nombre: `Sala ${codigo}`, nivel: 1 } } });

test("un recinto del plano que faltaba en la obra se carga solo, y el hallazgo queda ubicado", async () => {
  const modelo = modeloCon([{ herramienta: "buscar_partidas", entrada: {} }], propuesta({ codigo_recinto: "X-101" }), "Listo");
  await chatear(jefa, modelo, [marcado("X-101")], { mapa: true, leerPlano: async () => plano("X-101", "X-102", "D-204-B") });
  assert.deepEqual((await guardados()).map((h) => h.codigo), ["X-101"]);
  assert.equal((await pg.query("select 1 from public.recinto where codigo like 'X-%'")).rows.length, 2);
});

test("también aparecen al buscarlos, y si PLANO falla el agente sigue", async () => {
  const buscar = () => modeloCon([{ herramienta: "buscar_recintos", entrada: { texto: "X-102" } }], "Está en el piso 1");
  const falla = await chatear(jefa, buscar(), [dice("¿Dónde queda el X-102?")], { leerPlano: async () => { throw new Error("caído"); } });
  assert.equal(falla.texto, "Está en el piso 1");
  const { cuerpo } = await chatear(jefa, buscar(), [dice("¿Dónde queda el X-102?")], { leerPlano: async () => plano("X-102") });
  assert.match(cuerpo, /Sala X-102/);
});

test("el capataz no carga recintos: el reporte se guarda igual, sin ubicar y con aviso", async () => {
  const modelo = modeloCon([{ herramienta: "buscar_partidas", entrada: {} }], propuesta({ codigo_recinto: "X-101" }), "Listo");
  const { cuerpo } = await chatear(andes, modelo, [marcado("X-101")], { mapa: true, leerPlano: async () => plano("X-101") });
  assert.match(cuerpo, /X-101 está en el plano, pero no en la lista/);
  assert.deepEqual((await guardados()).map((h) => h.codigo), [null]);
});
