import { EstadoHallazgo, Especialidad, Prioridad, type Hallazgo } from "@trenoma/contracts";
import { tool } from "ai";
import { z } from "zod";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorHerramienta } from "./errores.ts";
import type { Conversacion } from "./mensajes.ts";
import { NOMBRES_TIPOS } from "./tipos.ts";

const MAX_FILAS = 50;
/** Tope de hallazgos por mensaje: un texto malicioso no puede llenar el tablero. */
const MAX_PROPUESTAS = 3;

/**
 * Herramientas del agente para una obra y un usuario.
 *
 * Reglas para agregar una:
 * - La entrada es `z.strictObject` y nunca pide empresa, obra ni usuario: salen de `alcance`.
 * - Toda consulta filtra por `empresa_id = $1 and obra_id = $2`, además de las reglas RLS de la base.
 * - Ninguna aprueba, cambia, cierra ni borra. Eso lo decide una persona en la app.
 * - Las fallas se lanzan como error: si se devuelven, la app las muestra como un paso terminado.
 *
 * @param alProponer recibe cada hallazgo guardado, para mostrarlo en el chat
 */
export function crearHerramientas(
  base: Base,
  alcance: Alcance,
  { frases, fotos }: Pick<Conversacion, "frases" | "fotos">,
  alProponer: (hallazgo: Hallazgo) => void = () => {},
) {
  const ids = [alcance.token.empresa_id, alcance.obra_id];
  let propuestas = 0;

  /** Corre con los permisos del usuario. Al modelo le llega el detalle solo de los errores que puede corregir. */
  async function correr<T>(hacer: (consultar: Consultar) => Promise<T>): Promise<T> {
    try {
      return await base.comoUsuario(alcance.token, hacer);
    } catch (e) {
      if (e instanceof ErrorHerramienta) throw e;
      console.error(e);
      throw new ErrorHerramienta("No se pudo consultar la base. No insistas: avisa a la persona que hubo una falla");
    }
  }

  return {
    buscar_recintos: tool({
      description: "Busca recintos del plano de esta obra por código o nombre, para ubicar lo que se reporta.",
      inputSchema: z.strictObject({
        texto: z.string().describe('Palabras del código o nombre, como "304 baño". Vacío trae todos.'),
        nivel: z.int().nullable().describe("Número de piso, o null si no se sabe"),
      }),
      execute: ({ texto, nivel }) =>
        correr(async (consultar) => {
          const filas = await consultar<{ codigo: string; nombre: string; nivel: number }>(
            `select codigo, nombre, nivel from public.recinto
             where empresa_id = $1 and obra_id = $2 and ($3::int is null or nivel = $3::int) order by nivel, codigo`,
            [...ids, nivel],
          );
          return recortar("recintos", filas.filter((r) => calza(texto, `${r.codigo} ${r.nombre}`)));
        }),
    }),

    buscar_partidas: tool({
      description: "Busca partidas del presupuesto de esta obra, para saber a cuál corresponde el trabajo.",
      inputSchema: z.strictObject({
        texto: z.string().describe("Palabras del código o el nombre. Vacío trae todas."),
        especialidad: Especialidad.nullable().describe("null para todas"),
      }),
      execute: ({ texto, especialidad }) =>
        correr(async (consultar) => {
          const filas = await consultar<{ codigo: string; nombre: string; especialidad: string }>(
            `select codigo, nombre, especialidad from public.partida
             where empresa_id = $1 and obra_id = $2 and ($3::text is null or especialidad::text = $3) order by codigo`,
            [...ids, especialidad],
          );
          return recortar("partidas", filas.filter((p) => calza(texto, `${p.codigo} ${p.nombre}`)));
        }),
    }),

    ver_cuadrillas: tool({
      description: "Lista las cuadrillas de esta obra con sus trabajadores y si están disponibles.",
      inputSchema: z.strictObject({
        especialidad: Especialidad.nullable().describe("La de la partida, o null para todas"),
      }),
      execute: ({ especialidad }) =>
        correr(async (consultar) => {
          const filas = await consultar(
            `select c.id, c.nombre, c.especialidad,
                    coalesce(json_agg(json_build_object('id', t.id, 'nombre', t.nombre, 'disponible', t.disponible) order by t.nombre)
                             filter (where t.id is not null), '[]') as trabajadores
             from public.cuadrilla c
             left join public.trabajador t on t.cuadrilla_id = c.id and t.empresa_id = c.empresa_id
             where c.empresa_id = $1 and c.obra_id = $2 and ($3::text is null or c.especialidad::text = $3)
             group by c.id order by c.nombre`,
            [...ids, especialidad],
          );
          return recortar("cuadrillas", filas);
        }),
    }),

    ver_hallazgos: tool({
      description: "Lista los últimos hallazgos de esta obra, para no repetir uno que ya está reportado.",
      inputSchema: z.strictObject({
        codigo_recinto: z.string().nullable().describe("null para toda la obra"),
        estado: EstadoHallazgo.nullable().describe("null para todos"),
      }),
      execute: ({ codigo_recinto, estado }) =>
        correr(async (consultar) => {
          const filas = await consultar(
            `select h.codigo, h.texto, h.tipo, h.estado, h.prioridad, h.creado_en, r.codigo as codigo_recinto
             from public.hallazgo h
             left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
             where h.empresa_id = $1 and h.obra_id = $2
               and ($3::text is null or r.codigo = $3) and ($4::text is null or h.estado::text = $4)
             order by h.creado_en desc limit ${MAX_FILAS + 1}`,
            [...ids, codigo_recinto, estado],
          );
          return recortar("hallazgos", filas);
        }),
    }),

    proponer_hallazgo: tool({
      description:
        "Guarda el hallazgo como propuesta para que la jefa de obra lo apruebe, cambie o rechace. Úsala una vez por problema, con códigos e ids que hayan devuelto las otras herramientas.",
      inputSchema: z.strictObject({
        frase: z.string().describe("Copia textual de lo que escribió la persona sobre este problema. Vacío si solo hay foto."),
        foto: z.int().min(1).nullable().describe("Número de la foto que muestra este problema, o null si no hay"),
        tipo: z.enum(NOMBRES_TIPOS),
        codigo_recinto: z.string().nullable().describe("null si no se pudo ubicar en el plano"),
        codigo_partida: z.string().nullable().describe("null si ninguna corresponde"),
        prioridad: Prioridad.describe("rojo: hoy, hay riesgo para personas. amarillo: esta semana. verde: leve"),
        solucion: z.string().min(1).max(1000).describe("Qué hacer, en una o dos frases"),
        cuadrilla_id: z.string().nullable(),
        trabajador_id: z.string().nullable().describe("De esa cuadrilla y disponible. null si no hay nadie"),
      }),
      execute: (p) =>
        correr(async (consultar) => {
          if (propuestas >= MAX_PROPUESTAS) throw new ErrorHerramienta(`Máximo ${MAX_PROPUESTAS} hallazgos por mensaje`);
          propuestas++;

          const buscarId = async (tabla: "recinto" | "partida", codigo: string | null) => {
            if (codigo === null) return null;
            const [fila] = await consultar<{ id: string }>(
              `select id from public.${tabla} where empresa_id = $1 and obra_id = $2 and codigo = $3`,
              [...ids, codigo],
            );
            if (!fila) throw new ErrorHerramienta(`No hay ${tabla} con código ${codigo} en esta obra`);
            return fila.id;
          };
          const recinto_id = await buscarId("recinto", p.codigo_recinto);
          const partida_id = await buscarId("partida", p.codigo_partida);

          const foto = p.foto === null ? null : fotos[p.foto - 1];
          if (foto === undefined) throw new ErrorHerramienta(`No hay foto ${p.foto} en esta conversación`);

          if (p.trabajador_id !== null && p.cuadrilla_id === null) throw new ErrorHerramienta("Falta la cuadrilla del trabajador");
          if (p.cuadrilla_id !== null) {
            const [cuadrilla] = await consultar<{ disponible: boolean | null }>(
              `select t.disponible from public.cuadrilla c
               left join public.trabajador t on t.empresa_id = c.empresa_id and t.cuadrilla_id = c.id and t.id = $4
               where c.empresa_id = $1 and c.obra_id = $2 and c.id = $3`,
              [...ids, p.cuadrilla_id, p.trabajador_id],
            );
            if (!cuadrilla) throw new ErrorHerramienta("Esa cuadrilla no existe en esta obra");
            if (p.trabajador_id !== null && cuadrilla.disponible === null) {
              throw new ErrorHerramienta("Ese trabajador no es de esa cuadrilla");
            }
            if (cuadrilla.disponible === false) throw new ErrorHerramienta("Ese trabajador no está disponible");
          }

          // La base pone el código (H-001) y el estado 'propuesto'. Si pausaron el agente a mitad de camino, no se guarda.
          const [guardado] = await consultar<{ id: string }>(
            `insert into public.hallazgo
               (empresa_id, obra_id, reportado_por, texto, foto_url, recinto_id, tipo, partida_id,
                prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id)
             select o.empresa_id, o.id, $3, $4, $5, $6, $7, $8, $9::public.prioridad, $10, $11, $12
             from public.obra o where o.empresa_id = $1 and o.id = $2 and not o.agente_pausado
             returning id`,
            [
              ...ids, alcance.token.sub, textoOriginal(p.frase, frases), rutaPropia(foto), recinto_id, p.tipo, partida_id,
              p.prioridad, p.solucion, p.cuadrilla_id, p.trabajador_id,
            ],
          );
          if (!guardado) throw new ErrorHerramienta("La jefa de obra pausó el agente. El hallazgo no se guardó");

          const [fila] = await consultar<{ dato: Hallazgo }>(
            "select dato from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2 and id = $3",
            [...ids, guardado.id],
          );
          return fila!.dato;
        }).then((hallazgo) => {
          // Después de guardar de verdad. La ruta de Storage no sirve como enlace, y la foto ya se ve en el chat.
          alProponer({ ...hallazgo, foto_url: null });
          const { codigo, estado, tipo, prioridad, zona, partida, foto_url } = hallazgo;
          return { codigo, estado, tipo, prioridad, zona: zona?.nombre ?? null, partida: partida?.nombre ?? null, con_foto: foto_url !== null };
        }),
    }),
  };

  /** La ruta la manda la app: solo vale si la foto está en la carpeta de esta empresa y esta obra. */
  function rutaPropia(ruta: string | null): string | null {
    const carpeta = `${ids.join("/")}/`;
    return ruta?.startsWith(carpeta) && /^[\w-]+\.(jpg|png|webp)$/.test(ruta.slice(carpeta.length)) ? ruta : null;
  }
}

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Todas las palabras buscadas están, sin importar tildes ni mayúsculas. */
function calza(buscado: string, texto: string): boolean {
  const donde = normalizar(texto);
  return normalizar(buscado).split(" ").every((palabra) => donde.includes(palabra));
}

/** El hallazgo guarda lo que escribió la persona. Si el modelo no lo copió igual, queda su último mensaje. */
function textoOriginal(frase: string, frases: string[]): string {
  const literal = frase.trim();
  return literal && frases.some((f) => f.includes(literal)) ? literal : (frases.at(-1) ?? "");
}

function recortar<T>(nombre: string, filas: T[]) {
  return { [nombre]: filas.slice(0, MAX_FILAS), ...(filas.length > MAX_FILAS && { aviso: "Hay más resultados. Afina la búsqueda." }) };
}
