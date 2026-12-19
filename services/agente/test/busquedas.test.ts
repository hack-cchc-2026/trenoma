import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { crearHerramientas } from "../src/herramientas.ts";
import { andes, chatear, crearBase, dice, modeloCon } from "./apoyo.ts";

const { pg, base } = await crearBase();

beforeEach(async () => {
  await pg.exec("truncate public.registro, public.hallazgo cascade;");
});

const FRASE = "En el pasillo del piso 2 (P-201) falta la baranda del vano de la escalera";
const PROPUESTA = {
  frase: FRASE,
  foto: null,
  tipo: "Falta baranda",
  codigo_recinto: null as string | null,
  codigo_partida: null as string | null,
  prioridad: "rojo",
  solucion: "Cerrar el paso e instalar la baranda",
  cuadrilla_id: "aaaaaaaa-0000-4000-8000-000000000301",
  trabajador_id: "aaaaaaaa-0000-4000-8000-000000000401",
};
const buscar = [
  { herramienta: "buscar_recintos", entrada: { texto: "P-201", nivel: 2 } },
  { herramienta: "buscar_partidas", entrada: { texto: "protecciones", especialidad: "obra_gruesa" } },
];
const proponer = (cambios = {}) => ({ herramienta: "proponer_hallazgo", entrada: { ...PROPUESTA, ...cambios } });
const hallazgos = async () => (await pg.query<{ codigo: string; recinto_id: string | null }>("select codigo, recinto_id from public.hallazgo")).rows;

test("#5: si la búsqueda encontró un solo recinto y una sola partida, no guarda con null", async () => {
  // Como el modelo chico: todo en paralelo, dos vueltas seguidas, siempre con null.
  const modelo = modeloCon([...buscar, proponer()], [...buscar, proponer()], [...buscar, proponer({ codigo_recinto: "P-201", codigo_partida: "1.4.2" })], "Listo");
  const r = await chatear(base, modelo, andes, [dice(FRASE)]);
  assert.equal(r.status, 200);

  const prompts = modelo.doStreamCalls.map((c) => JSON.stringify(c.prompt));
  assert.match(prompts[1]!, /Usa primero buscar_recintos y buscar_partidas/);
  assert.match(prompts[2]!, /buscar_recintos encontró solo P-201: ponlo en codigo_recinto/);
  assert.match(prompts[2]!, /buscar_partidas encontró solo 1\.4\.2: ponla en codigo_partida/);

  const guardados = await hallazgos();
  assert.equal(guardados.length, 1);
  assert.ok(guardados[0]!.recinto_id, "se guardó con recinto");
});

test("#5: si la búsqueda encontró varios o ninguno, null sigue valiendo", async () => {
  const modelo = modeloCon(
    [{ herramienta: "buscar_recintos", entrada: { texto: "baño", nivel: 2 } }, { herramienta: "buscar_partidas", entrada: { texto: "", especialidad: "obra_gruesa" } }],
    [proponer()],
    "Listo",
  );
  await chatear(base, modelo, andes, [dice("Falta la baranda en un baño del piso 2")]);
  assert.equal((await hallazgos()).length, 1);
});

test("buscar_partidas: si las palabras no calzan, muestra las de la especialidad para elegir", async () => {
  const { buscar_partidas } = crearHerramientas(base, andes, { frases: [FRASE], fotos: [] });
  const ejecutar = (entrada: object) =>
    buscar_partidas.execute!(entrada as never, { toolCallId: "1", messages: [], context: {} } as never) as Promise<{
      partidas: { codigo: string }[];
      aviso?: string;
    }>;

  const sinonimo = await ejecutar({ texto: "baranda vano de escalera", especialidad: "obra_gruesa" });
  assert.deepEqual(sinonimo.partidas.map((p) => p.codigo), ["1.4.2", "2.1.3"]);
  assert.match(sinonimo.aviso ?? "", /Ninguna partida tiene las palabras "baranda vano de escalera"\. Estas son las de obra_gruesa/);

  const exacta = await ejecutar({ texto: "protecciones", especialidad: null });
  assert.deepEqual(exacta.partidas.map((p) => p.codigo), ["1.4.2"]);
  assert.equal(exacta.aviso, undefined);
});
