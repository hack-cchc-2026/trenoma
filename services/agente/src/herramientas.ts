import { CapaPlanoId, EstadoHallazgo, Prioridad } from "@trenoma/contracts";
import { tool } from "ai";
import { z } from "zod";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorHerramienta } from "./errores.ts";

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
 *
 * @param frases lo que escribió la persona en esta conversación, en orden
 */
export function crearHerramientas(base: Base, alcance: Alcance, frases: string[]) {
  const ids = [alcance.token.empresa_id, alcance.obra_id];
  let propuestas = 0;

  /** Corre con los permisos del usuario. Al modelo le llegan solo los errores que puede corregir. */
  async function correr<T>(hacer: (consultar: Consultar) => Promise<T>): Promise<T | { error: string }> {
    try {
      return await base.comoUsuario(alcance.token, hacer);
    } catch (e) {
      if (e instanceof ErrorHerramienta) return { error: e.message };
      console.error(e);
      return { error: "No se pudo consultar la base. No insistas: avisa a la persona que hubo una falla." };
    }
  }

  return {
    buscar_recintos: tool({
      description: "Busca recintos del plano de esta obra por código o nombre, para ubicar lo que se reporta.",
      inputSchema: z.strictObject({
        texto: z.string().describe('Palabras del código o nombre, como "304 baño". Vacío trae todos.'),
        piso: z.int().nullable().describe("null si no se sabe"),
      }),
      execute: ({ texto, piso }) =>
        correr(async (consultar) => {
          const filas = await consultar<{ codigo: string; nombre: string; piso: number; m2: string | null }>(
            `select codigo, nombre, piso, m2 from public.recinto
             where empresa_id = $1 and obra_id = $2 and ($3::int is null or piso = $3::int) order by piso, codigo`,
            [...ids, piso],
          );
          return recortar("recintos", filas.filter((r) => calza(texto, `${r.codigo} ${r.nombre}`)));
        }),
    }),

    buscar_partidas: tool({
      description: "Busca partidas del presupuesto de esta obra, para saber a cuál corresponde el trabajo.",
      inputSchema: z.strictObject({
        texto: z.string().describe("Palabras del código o la descripción. Vacío trae todas."),
        capa: CapaPlanoId.nullable().describe("Especialidad de la partida, o null para todas"),
      }),
      execute: ({ texto, capa }) =>
        correr(async (consultar) => {
          const filas = await consultar<{ codigo: string; descripcion: string; capa: string | null }>(
            `select codigo, descripcion, capa from public.partida
             where empresa_id = $1 and obra_id = $2 and ($3::text is null or capa::text = $3) order by codigo`,
            [...ids, capa],
          );
          return recortar("partidas", filas.filter((p) => calza(texto, `${p.codigo} ${p.descripcion}`)));
        }),
    }),

    ver_cuadrillas: tool({
      description: "Lista las cuadrillas de esta obra con sus trabajadores y oficios.",
      inputSchema: z.strictObject({
        especialidad: CapaPlanoId.nullable().describe("La capa de la partida, o null para todas"),
      }),
      execute: ({ especialidad }) =>
        correr(async (consultar) => {
          const filas = await consultar(
            `select c.id, c.nombre, c.especialidad,
                    coalesce(json_agg(json_build_object('id', t.id, 'nombre', t.nombre, 'oficio', t.oficio) order by t.nombre)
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
            `select h.texto, h.tipo, h.estado, h.prioridad, h.creado_en, r.codigo as codigo_recinto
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
        tipo: z.string().min(1).max(80).describe('Nombre corto del problema, como "Filtración" o "Falta baranda"'),
        codigo_recinto: z.string().nullable().describe("null si no se pudo ubicar en el plano"),
        codigo_partida: z.string().nullable(),
        prioridad: Prioridad.describe("rojo: hoy, hay riesgo para personas. amarillo: esta semana. verde: leve"),
        solucion: z.string().min(1).max(1000).describe("Qué hacer, en una o dos frases"),
        cuadrilla_id: z.string().nullable(),
        trabajador_id: z.string().nullable().describe("Debe ser de esa cuadrilla"),
      }),
      execute: (p) =>
        correr(async (consultar) => {
          if (propuestas >= MAX_PROPUESTAS) throw new ErrorHerramienta(`Máximo ${MAX_PROPUESTAS} hallazgos por mensaje`);
          propuestas++;

          const buscar = async (tabla: "recinto" | "partida", codigo: string | null) => {
            if (codigo === null) return null;
            const [fila] = await consultar<{ id: string; capa: string | null; nombre: string | null }>(
              `select id, ${tabla === "partida" ? "capa, null as nombre" : "null as capa, nombre"} from public.${tabla}
               where empresa_id = $1 and obra_id = $2 and codigo = $3`,
              [...ids, codigo],
            );
            if (!fila) throw new ErrorHerramienta(`No existe ${tabla} con código ${codigo} en esta obra`);
            return fila;
          };
          const recinto = await buscar("recinto", p.codigo_recinto);
          const partida = await buscar("partida", p.codigo_partida);

          if (p.trabajador_id !== null && p.cuadrilla_id === null) throw new ErrorHerramienta("Falta la cuadrilla del trabajador");
          if (p.cuadrilla_id !== null) {
            const [asignacion] = await consultar<{ con_trabajador: boolean }>(
              `select exists (select 1 from public.trabajador t
                              where t.empresa_id = c.empresa_id and t.cuadrilla_id = c.id and t.id::text = $4) as con_trabajador
               from public.cuadrilla c where c.empresa_id = $1 and c.obra_id = $2 and c.id::text = $3`,
              [...ids, p.cuadrilla_id, p.trabajador_id],
            );
            if (!asignacion) throw new ErrorHerramienta("Esa cuadrilla no existe en esta obra");
            if (p.trabajador_id !== null && !asignacion.con_trabajador) {
              throw new ErrorHerramienta("Ese trabajador no es de esa cuadrilla");
            }
          }

          // Queda 'propuesto' por defecto. Si pausaron el agente a mitad de camino, no se guarda.
          const [guardado] = await consultar<{ id: string }>(
            `insert into public.hallazgo
               (empresa_id, obra_id, reportado_por, texto, recinto_id, zona, tipo, capa, partida_id,
                prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id)
             select o.empresa_id, o.id, $3::uuid, $4, $5::uuid, $6, $7, $8::public.capa, $9::uuid,
                    $10::public.prioridad, $11, $12::uuid, $13::uuid
             from public.obra o where o.empresa_id = $1 and o.id = $2 and not o.agente_pausado
             returning id`,
            [
              ...ids, alcance.token.sub, textoOriginal(p.frase, frases), recinto?.id ?? null, recinto?.nombre ?? null,
              p.tipo, partida?.capa ?? null, partida?.id ?? null, p.prioridad, p.solucion, p.cuadrilla_id, p.trabajador_id,
            ],
          );
          if (!guardado) throw new ErrorHerramienta("La jefa de obra pausó el agente. El hallazgo no se guardó");
          return { hallazgo_id: guardado.id, estado: "propuesto" };
        }),
    }),
  };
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
