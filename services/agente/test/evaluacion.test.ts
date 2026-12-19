import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { crearHerramientas } from "../src/herramientas.ts";
import { PRIORIDAD_MINIMA, revisarPrioridad } from "../src/prioridad.ts";
import { PAUTAS } from "../src/soluciones.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { evaluar, informe, leerCasos, resumir, type Caso } from "../evaluacion/evaluar.ts";
import { andes, crearBase, DEMO, modeloCon } from "./apoyo.ts";

const casos = leerCasos();
const reportes = casos.filter((c): c is Extract<Caso, { tipo: unknown }> => "tipo" in c);
const { base } = await crearBase(DEMO);
const herramientas = crearHerramientas(base, andes, { frases: [], fotos: [] });
const usar = (nombre: "ver_cuadrillas" | "buscar_partidas" | "buscar_recintos" | "ver_hallazgos", entrada: unknown) =>
  herramientas[nombre].execute!(entrada as never, { toolCallId: "t", messages: [], context: {} } as never) as Promise<any>;
const todas = { especialidad: null, texto: "" };

/** Primero el disponible con menos trabajo: el que el agente tiene que elegir. */
async function cuadrillaDe(partida: string | null) {
  const { partidas } = await usar("buscar_partidas", todas);
  const especialidad = partidas.find((p: any) => p.codigo === partida)?.especialidad;
  const { cuadrillas } = await usar("ver_cuadrillas", { ...todas, especialidad });
  return { cuadrilla: cuadrillas[0], libre: cuadrillas[0].trabajadores.find((t: any) => t.disponible) ?? null };
}

test("los casos calzan con los datos: recintos, partidas, prioridad mínima y a quién le toca", async () => {
  const { recintos } = await usar("buscar_recintos", { texto: "", nivel: null });
  for (const c of reportes) {
    if (c.recinto) assert.ok(recintos.some((r: any) => r.codigo === c.recinto), c.texto);
    for (const p of c.prioridad) assert.ok(c.tipo.some((t) => !revisarPrioridad(t, p).subida), `${c.texto}: ${p}`);
    const partida = c.partida.find((p) => p !== null)!;
    assert.equal((await cuadrillaDe(partida)).libre?.nombre ?? null, c.trabajador, c.texto);
    // Lo nuevo no puede estar ya reportado: el agente haría bien en no guardarlo.
    const { hallazgos } = await usar("ver_hallazgos", { codigo_recinto: c.recinto ?? "ninguno", estado: null, abiertos: true, prioridad: null, servicio: null, nivel: null, texto: "", orden: "recientes" });
    assert.ok(!hallazgos.some((h: any) => c.tipo.includes(h.tipo)), c.texto);
    if (c.foto) assert.ok(existsSync(new URL(c.foto, new URL("../evaluacion/fotos/", import.meta.url))), c.foto);
  }
  const cubiertos = new Set(reportes.flatMap((c) => c.tipo));
  assert.deepEqual(NOMBRES_TIPOS.filter((t) => t !== "Otro" && !cubiertos.has(t)), [], "hay un caso por tipo");
  assert.ok(Object.keys(PRIORIDAD_MINIMA).every((t) => cubiertos.has(t as never)));
});

test("evaluar: con todo bien da el puntaje completo, y con errores dice cuáles", async () => {
  const caso = reportes.find((c) => c.tipo.includes("Vano sin tapar"))!;
  const { cuadrilla, libre } = await cuadrillaDe("1.4.2");
  const p = PAUTAS["Vano sin tapar"];
  const propuesta = {
    frase: caso.texto, foto: null, tipo: "Vano sin tapar", codigo_recinto: caso.recinto, codigo_partida: "1.4.2", prioridad: "rojo",
    solucion: `${p.primero}. ${p.pasos}. ${p.comprobar}.`, cuadrilla_id: cuadrilla.id, trabajador_id: libre.id,
  };
  const bien = await evaluar(modeloCon([{ herramienta: "proponer_hallazgo", entrada: propuesta }], "Listo"), [caso]);
  assert.deepEqual(resumir(bien), { tipo: [1, 1], zona: [1, 1], partida: [1, 1], prioridad: [1, 1], "a quién": [1, 1], solución: [1, 1] });

  const mal = await evaluar(modeloCon([{ herramienta: "proponer_hallazgo", entrada: { ...propuesta, codigo_recinto: "P-301" } }], "Listo"), [caso]);
  assert.deepEqual(Object.entries(mal[0]!.puntos).filter(([, ok]) => !ok).map(([k]) => k), ["zona"]);

  const pregunta = casos.find((c) => "pregunta" in c && c.texto.includes("rojos"))!;
  assert.deepEqual((await evaluar(modeloCon("Hay 2 rojos abiertos"), [pregunta]))[0]!.puntos, { "no guarda": true, respuesta: true });
  assert.deepEqual((await evaluar(modeloCon("Hay 12 rojos abiertos"), [pregunta]))[0]!.puntos, { "no guarda": true, respuesta: false });
  assert.match(informe(mal, "prueba"), /✗ zona/);
});
