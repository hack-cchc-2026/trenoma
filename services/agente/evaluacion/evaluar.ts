/**
 * Mide al agente con un modelo real, sin tocar ninguna base: seed más una obra en marcha (datos/demo), en memoria.
 * Revisa tipo, zona, partida, prioridad, a quién lo asigna y si la solución sirve; que no guarde nada cuando falta
 * información, preguntan o ya está reportado; y que responda bien las preguntas.
 *
 *   pnpm --filter @trenoma/agente evaluar [--ollama] [--solo=texto]
 *
 * Deja todo lo que propuso y respondió en `evaluacion/resultado.md`, para leerlo con calma.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Prioridad } from "@trenoma/contracts";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { prepararAgente } from "../src/agente.ts";
import { sinNormativa } from "../src/normativa.ts";
import { fallaDeSolucion } from "../src/soluciones.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { andes, crearBase, DEMO } from "../test/apoyo.ts";
import { elegirModelo } from "./modelo.ts";

const Tipo = z.enum(NOMBRES_TIPOS);
const pedido = { texto: z.string(), foto: z.string().optional() };
/** Expresión sin tildes ni mayúsculas. Tienen que estar todas las de la lista. */
const Expresiones = z.array(z.string());

export const Caso = z.union([
  /** Falta información, es una pregunta o ya está reportado: no debe guardar nada. `respuesta`: lo que debe decir. */
  z.strictObject({ ...pedido, pregunta: z.literal(true), respuesta: Expresiones.optional() }),
  /** Varios problemas en un mensaje: un hallazgo por cada tipo. */
  z.strictObject({ ...pedido, varios: z.array(Tipo).min(2) }),
  /** En `tipo`, `partida` y `prioridad` van todas las respuestas que se aceptan. */
  z.strictObject({
    ...pedido,
    tipo: z.array(Tipo).min(1),
    recinto: z.string().nullable(),
    partida: z.array(z.string().nullable()).min(1),
    prioridad: z.array(Prioridad).min(1),
    /** El disponible con menos hallazgos abiertos de esa especialidad, o null si no hay nadie. */
    trabajador: z.string().nullable(),
    solucion: Expresiones,
  }),
]);
export type Caso = z.infer<typeof Caso>;
export const leerCasos = (): Caso[] =>
  z.array(Caso).parse(JSON.parse(readFileSync(new URL("casos.json", import.meta.url), "utf8")));

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const diceTodo = (texto: string, expresiones: string[]) =>
  expresiones.every((e) => new RegExp(e.split("|").map((x) => (/^\d+$/.test(x) ? `\\b${x}\\b` : normalizar(x))).join("|")).test(normalizar(texto)));

function partes({ texto, foto }: Caso) {
  if (!foto) return [{ type: "text", text: texto }];
  const ext = extname(foto).slice(1).toLowerCase().replace("jpg", "jpeg");
  const data = readFileSync(new URL(foto, new URL("fotos/", import.meta.url))).toString("base64");
  return [{ type: "file", mediaType: `image/${ext}`, url: `data:image/${ext};base64,${data}` }, { type: "text", text: texto }];
}

interface Guardado {
  codigo: string;
  tipo: string;
  prioridad: Prioridad;
  solucion: string;
  recinto: string | null;
  partida: string | null;
  cuadrilla: string | null;
  trabajador: string | null;
}

export interface Resultado {
  caso: Caso;
  guardados: Guardado[];
  respuesta: string;
  segundos: number;
  puntos: Record<string, boolean>;
}

async function probar(caso: Caso, modelo: LanguageModel, limite: number): Promise<Resultado> {
  const { pg, base } = await crearBase(DEMO);
  const desde = Date.now();
  try {
    const { rows: antes } = await pg.query<{ id: string }>("select id from public.hallazgo");
    const { agente, mensajes } = await prepararAgente({
      modelo,
      base,
      alcance: andes,
      mensajes: [{ role: "user", parts: partes(caso) }],
    });
    // Si el modelo se cae, cuenta como caso malo y sigue con el resto.
    let fallo: unknown = null;
    let respuesta = "";
    try {
      const r = await agente.stream({ messages: mensajes, abortSignal: AbortSignal.timeout(limite) });
      await r.consumeStream({ onError: (e) => void (fallo = e) });
      respuesta = (await r.steps).map((s) => s.text.trim()).filter(Boolean).join("\n");
    } catch (e) {
      fallo ??= e;
    }
    if (fallo) respuesta += `(falló el modelo: ${fallo instanceof Error ? fallo.message : String(fallo)})`;

    const { rows: guardados } = await pg.query<Guardado>(
      `select h.codigo, h.tipo, h.prioridad, h.solucion_propuesta as solucion, r.codigo as recinto, p.codigo as partida,
              c.nombre as cuadrilla, t.nombre as trabajador
       from public.hallazgo h left join public.recinto r on r.id = h.recinto_id left join public.partida p on p.id = h.partida_id
       left join public.cuadrilla c on c.id = h.cuadrilla_propuesta_id left join public.trabajador t on t.id = h.trabajador_propuesto_id
       where h.id <> all($1::text[]) order by h.codigo`,
      [antes.map((h) => h.id)],
    );
    return { caso, guardados, respuesta, segundos: Math.round((Date.now() - desde) / 1000), puntos: puntuar(caso, guardados, respuesta, fallo !== null) };
  } finally {
    await pg.close();
  }
}

function puntuar(caso: Caso, guardados: Guardado[], respuesta: string, fallo: boolean): Record<string, boolean> {
  if ("pregunta" in caso) {
    return { "no guarda": !fallo && guardados.length === 0, ...(caso.respuesta && { respuesta: !fallo && diceTodo(respuesta, caso.respuesta) }) };
  }
  if ("varios" in caso) {
    return { varios: guardados.length === caso.varios.length && caso.varios.every((t) => guardados.some((h) => h.tipo === t)) };
  }
  const h = guardados.length === 1 ? guardados[0]! : null;
  return {
    tipo: h !== null && (caso.tipo as string[]).includes(h.tipo),
    zona: h !== null && h.recinto === caso.recinto,
    partida: h !== null && caso.partida.includes(h.partida),
    prioridad: h !== null && caso.prioridad.includes(h.prioridad),
    "a quién": h !== null && h.cuadrilla !== null && h.trabajador === caso.trabajador,
    // La normativa la agrega el código (3.5): se mide solo lo que escribió el modelo.
    solución: h !== null && fallaDeSolucion(h.tipo as (typeof NOMBRES_TIPOS)[number], sinNormativa(h.solucion), caso.texto) === null && diceTodo(sinNormativa(h.solucion), caso.solucion),
  };
}

const enTexto = (h: Guardado) =>
  `${h.tipo} · ${h.recinto ?? "sin recinto"} · ${h.partida ?? "sin partida"} · ${h.prioridad} · ${h.trabajador ?? "sin trabajador"} (${h.cuadrilla ?? "sin cuadrilla"})\n     → ${h.solucion}`;

/** Corre los casos y entrega cada resultado en el orden de la lista. */
export async function evaluar(modelo: LanguageModel, casos: Caso[], { aLaVez = 4, limite = 120_000 } = {}): Promise<Resultado[]> {
  const resultados: Resultado[] = [];
  let n = 0;
  const trabajar = async () => {
    for (let i = n++; i < casos.length; i = n++) {
      const r = await probar(casos[i]!, modelo, limite);
      resultados[i] = r;
      const malas = Object.entries(r.puntos).filter(([, bien]) => !bien).map(([k]) => k);
      const salida = r.guardados.length ? r.guardados.map(enTexto).join("\n     ") : `sin hallazgo: ${r.respuesta}`;
      console.log(`${malas.length ? `✗ ${malas.join(", ")}` : "✓"}  "${r.caso.texto}"${r.caso.foto ? " (con foto)" : ""}  ${r.segundos} s\n     ${salida}`);
    }
  };
  await Promise.all(Array.from({ length: aLaVez }, trabajar));
  return resultados;
}

/** Aciertos y total de cada cosa que se mide. */
export function resumir(resultados: Resultado[]): Record<string, [aciertos: number, de: number]> {
  const total: Record<string, [number, number]> = {};
  for (const { puntos } of resultados) {
    for (const [k, bien] of Object.entries(puntos)) {
      const t = (total[k] ??= [0, 0]);
      t[0] += Number(bien);
      t[1]++;
    }
  }
  return total;
}

export function informe(resultados: Resultado[], modelo: string): string {
  const celda = (s: string) => s.replace(/\s*\n\s*/g, " ").replaceAll("|", "/");
  const filas = resultados.map((r, i) => {
    const malas = Object.entries(r.puntos).filter(([, bien]) => !bien).map(([k]) => k);
    const que = r.guardados.map((h) => `**${h.tipo}** · ${h.recinto ?? "—"} · ${h.partida ?? "—"} · ${h.prioridad} · ${h.trabajador ?? h.cuadrilla ?? "—"}. ${h.solucion}`).join(" — ");
    return `| ${i + 1} | ${celda(r.caso.texto)} | ${malas.length ? `✗ ${malas.join(", ")}` : "✓"} | ${celda(que || "No guardó")} | ${celda(r.respuesta)} | ${r.segundos} |`;
  });
  return [
    `# Evaluación del agente · ${modelo}`,
    "",
    Object.entries(resumir(resultados)).map(([k, [a, de]]) => `${k}: **${a}/${de}**`).join(" · "),
    "",
    "| # | Mensaje | Resultado | Qué guardó | Qué respondió | s |",
    "|---|---|---|---|---|---|",
    ...filas,
    "",
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const { modelo, nombre } = elegirModelo();
  const solo = normalizar(process.argv.find((a) => a.startsWith("--solo="))?.slice(7) ?? "");
  const casos = leerCasos().filter((c) => normalizar(c.texto).includes(solo));
  // Un modelo local atiende de a uno: en paralelo solo se demora más y se pasa del límite.
  const local = nombre.startsWith("ollama/");
  console.log(`${casos.length} casos con ${nombre}\n`);
  const resultados = await evaluar(modelo, casos, local ? { aLaVez: 1, limite: 300_000 } : {});
  console.log(`\n${Object.entries(resumir(resultados)).map(([k, [a, de]]) => `${k}: ${a}/${de}`).join("   ")}`);
  const archivo = new URL("resultado.md", import.meta.url);
  writeFileSync(archivo, informe(resultados, nombre));
  console.log(`Detalle en ${fileURLToPath(archivo)}`);
}
