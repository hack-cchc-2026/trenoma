/**
 * Mide si el agente clasifica bien, con un modelo real y el seed en memoria: no toca ninguna base.
 * Uso: pnpm --filter @trenoma/agente evaluar
 */
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { prepararAgente } from "../src/agente.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { andes, crearBase } from "../test/apoyo.ts";

const A_LA_VEZ = 4;

const Caso = z.union([
  /** Falta información o no es un reporte: no debe proponer nada. */
  z.strictObject({ texto: z.string(), foto: z.string().optional(), pregunta: z.literal(true) }),
  /** En `tipo` y `partida` van todas las respuestas que se aceptan. */
  z.strictObject({
    texto: z.string(),
    foto: z.string().optional(),
    tipo: z.array(z.enum(NOMBRES_TIPOS)).min(1),
    recinto: z.string().nullable(),
    partida: z.array(z.string().nullable()).min(1),
  }),
]);
type Caso = z.infer<typeof Caso>;

function partes({ texto, foto }: Caso) {
  if (!foto) return [{ type: "text", text: texto }];
  const ext = extname(foto).slice(1).toLowerCase().replace("jpg", "jpeg");
  const data = readFileSync(new URL(`fotos/${foto}`, import.meta.url)).toString("base64");
  return [{ type: "file", mediaType: `image/${ext}`, url: `data:image/${ext};base64,${data}` }, { type: "text", text: texto }];
}

async function probar(caso: Caso, modelo: LanguageModel) {
  const { pg, base } = await crearBase();
  try {
    const { agente, mensajes } = await prepararAgente({
      modelo,
      base,
      alcance: andes,
      mensajes: [{ role: "user", parts: partes(caso) }],
    });
    const { text } = await agente.generate({ messages: mensajes, timeout: 120_000 });
    const { rows } = await pg.query<{ tipo: string; recinto: string | null; partida: string | null }>(
      `select h.tipo, r.codigo as recinto, p.codigo as partida from public.hallazgo h
       left join public.recinto r on r.id = h.recinto_id left join public.partida p on p.id = h.partida_id`,
    );
    const h = rows[0];
    const salida = h ? `${rows.length > 1 ? `${rows.length} hallazgos, primero: ` : ""}${h.tipo} · ${h.recinto} · ${h.partida}` : `sin hallazgo: ${text}`;
    if ("pregunta" in caso) return { caso, salida, puntos: { pregunta: rows.length === 0 } };
    const unico = rows.length === 1;
    return {
      caso,
      salida,
      puntos: {
        tipo: unico && (caso.tipo as string[]).includes(h!.tipo),
        zona: unico && h!.recinto === caso.recinto,
        partida: unico && caso.partida.includes(h!.partida),
      },
    };
  } finally {
    await pg.close();
  }
}

/** Devuelve aciertos y total por categoría. */
export async function evaluar(modelo: LanguageModel, casos: Caso[]) {
  const total: Record<string, [aciertos: number, de: number]> = {};
  const pendientes = [...casos];
  const trabajar = async () => {
    for (let caso = pendientes.shift(); caso; caso = pendientes.shift()) {
      const r = await probar(caso, modelo);
      const malas = Object.entries(r.puntos).filter(([, bien]) => !bien).map(([k]) => k);
      for (const [k, bien] of Object.entries(r.puntos)) {
        const t = (total[k] ??= [0, 0]);
        t[0] += Number(bien);
        t[1]++;
      }
      console.log(`${malas.length ? `✗ ${malas.join(", ")}` : "✓"}  ${caso.foto ?? ""} "${caso.texto}"\n     ${r.salida}`);
    }
  };
  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajar));
  return total;
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const modelo = process.env.MODELO_IA;
  if (!modelo) {
    console.error("Falta MODELO_IA en el .env de la raíz. Ver services/agente/README.md");
    process.exit(1);
  }
  const casos = z.array(Caso).parse(JSON.parse(readFileSync(new URL("casos.json", import.meta.url), "utf8")));
  console.log(`${casos.length} casos con ${modelo}\n`);
  const total = await evaluar(modelo, casos);
  console.log(`\n${Object.entries(total).map(([k, [a, de]]) => `${k}: ${a}/${de}`).join("   ")}`);
}
