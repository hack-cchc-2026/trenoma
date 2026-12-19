import { EstadoHallazgo, Especialidad, Prioridad, type Hallazgo } from "@trenoma/contracts";
import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorHerramienta } from "./errores.ts";
import { leerAsignacion } from "./hallazgos.ts";
import type { Conversacion } from "./mensajes.ts";
import { revisarPrioridad } from "./prioridad.ts";
import { NOMBRES_TIPOS } from "./tipos.ts";

const MAX_FILAS = 50;
/** Tope de hallazgos por mensaje: un texto malicioso no puede llenar el tablero. */
const MAX_PROPUESTAS = 3;

/** Los modelos chicos mandan números como texto. Aquí "3" es 3, y lo que no es un número se rechaza. */
const Entero = z.preprocess((v) => (typeof v === "string" && /^\s*-?\d+\s*$/.test(v) ? Number(v) : v), z.int());

/** Un dato que puede no saberse. Omitirlo, dejarlo vacío o escribir "null" es lo mismo que null. */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (typeof v === "string" && ["", "null"].includes(v.trim()) ? null : v), esquema.nullable()).default(null);

/**
 * Herramientas del agente para una obra y un usuario.
 *
 * Reglas para agregar una:
 * - La entrada es `z.strictObject` y nunca pide empresa, obra ni usuario: salen de `alcance`.
 * - Toda consulta filtra por `empresa_id = $1 and obra_id = $2`, además de las reglas RLS de la base.
 * - Lo que el modelo puede no saber va con `opcional`, para aceptar a los que omiten esas llaves.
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
      return await base.comoUsuario(alcance.token, hacer, "agente");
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
        texto: z.string().default("").describe('Palabras del código o nombre, como "304 baño". Vacío trae todos.'),
        nivel: opcional(Entero).describe("Número de piso, o null si no se sabe"),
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
        texto: z.string().default("").describe("Palabras del código o el nombre. Vacío trae todas."),
        especialidad: opcional(Especialidad).describe("null para todas"),
      }),
      execute: ({ texto, especialidad }) =>
        correr(async (consultar) => {
          const filas = await consultar<{ codigo: string; nombre: string; especialidad: string }>(
            `select codigo, nombre, especialidad from public.partida
             where empresa_id = $1 and obra_id = $2 and ($3::text is null or especialidad::text = $3) order by codigo`,
            [...ids, especialidad],
          );
          const calzan = filas.filter((p) => calza(texto, `${p.codigo} ${p.nombre}`));
          // Los nombres del presupuesto no son los de terreno ("baranda" es "Protecciones colectivas"):
          // si ninguna calza, se muestran las de la especialidad para que el modelo elija.
          if (calzan.length === 0 && texto.trim() !== "" && filas.length > 0) {
            return { ...recortar("partidas", filas), aviso: `Ninguna partida tiene las palabras "${texto}". Estas son ${especialidad === null ? "todas" : `las de ${especialidad}`}: elige la que corresponde al trabajo o deja null.` };
          }
          return recortar("partidas", calzan);
        }),
    }),

    ver_cuadrillas: tool({
      description:
        "Lista las cuadrillas de esta obra con sus trabajadores, si están disponibles y cuántos hallazgos abiertos tienen. Primero van los disponibles con menos trabajo.",
      inputSchema: z.strictObject({
        especialidad: opcional(Especialidad).describe("La de la partida, o null para todas"),
      }),
      execute: ({ especialidad }) =>
        correr(async (consultar) => {
          const filas = await consultar(
            `select c.id, c.nombre, c.especialidad,
                    coalesce(json_agg(json_build_object('id', t.id, 'nombre', t.nombre, 'disponible', t.disponible, 'abiertos', a.n)
                                      order by t.disponible desc, a.n, t.nombre)
                             filter (where t.id is not null), '[]') as trabajadores
             from public.cuadrilla c
             left join public.trabajador t on t.cuadrilla_id = c.id and t.empresa_id = c.empresa_id
             left join lateral (
               select count(*)::int as n from public.hallazgo h
               where h.empresa_id = c.empresa_id and h.estado in ('propuesto', 'aprobado', 'modificado')
                 and coalesce(h.trabajador_id, h.trabajador_propuesto_id) = t.id
                 and (h.cuadrilla_id is null or h.trabajador_id is not null)
             ) a on true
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
        codigo_recinto: opcional(z.string()).describe("null para toda la obra"),
        estado: opcional(EstadoHallazgo).describe("null para todos"),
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
        frase: z.string().default("").describe("Copia textual de lo que escribió la persona sobre este problema. Vacío si solo hay foto."),
        foto: opcional(Entero).describe("Número de la foto que muestra este problema, o null si no hay"),
        tipo: z.enum(NOMBRES_TIPOS),
        codigo_recinto: opcional(z.string()).describe("null si no se pudo ubicar en el plano"),
        codigo_partida: opcional(z.string()).describe("null si ninguna corresponde"),
        prioridad: Prioridad.describe("rojo: hoy, hay riesgo para personas. amarillo: esta semana. verde: leve. El código la sube si el tipo lo exige"),
        solucion: z.string().min(1).max(1000).describe("Qué hacer, en una o dos frases"),
        cuadrilla_id: opcional(z.string()).describe("De la misma especialidad que la partida. null solo si no hay ninguna"),
        trabajador_id: opcional(z.string()).describe("De esa cuadrilla y disponible. null solo si no hay nadie"),
      }),
      execute: async (p, { messages }) => {
        // Dejar la zona o la partida en null vale después de buscarlas, no en vez de buscarlas.
        const falta = [
          p.codigo_recinto === null && !vioResultado(messages, "buscar_recintos") && "buscar_recintos",
          p.codigo_partida === null && !vioResultado(messages, "buscar_partidas") && "buscar_partidas",
        ].filter(Boolean);
        if (falta.length) throw new ErrorHerramienta(`Usa primero ${falta.join(" y ")}, espera el resultado y después guarda el hallazgo`);

        // Si la última búsqueda encontró uno solo, dejarlo en null es un descuido del modelo, no una decisión (#5).
        const unico = (herramienta: string, lista: string) => {
          const codigos = ultimosCodigos(messages, herramienta, lista);
          return codigos?.length === 1 ? codigos[0] : null;
        };
        const sinUsar = [
          p.codigo_recinto === null && unico("buscar_recintos", "recintos"),
          p.codigo_partida === null && unico("buscar_partidas", "partidas"),
        ];
        if (sinUsar.some(Boolean)) {
          const [recinto, partida] = sinUsar;
          throw new ErrorHerramienta(
            [recinto && `buscar_recintos encontró solo ${recinto}: ponlo en codigo_recinto`, partida && `buscar_partidas encontró solo ${partida}: ponla en codigo_partida`]
              .filter(Boolean)
              .join(". ") + ". Si no corresponde, busca de nuevo con otras palabras y después guarda.",
          );
        }

        if (propuestas >= MAX_PROPUESTAS) throw new ErrorHerramienta(`Máximo ${MAX_PROPUESTAS} hallazgos por mensaje`);
        propuestas++; // Antes de esperar a la base, porque el modelo puede llamar varias veces a la vez.
        // Piso de prioridad según el tipo (2.2): un riesgo para las personas nunca queda bajo rojo.
        const revisada = revisarPrioridad(p.tipo, p.prioridad);
        const hallazgo = await correr(async (consultar) => {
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

          await revisarAsignacion(consultar, p);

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
              revisada.prioridad, p.solucion, p.cuadrilla_id, p.trabajador_id,
            ],
          );
          if (!guardado) throw new ErrorHerramienta("La jefa de obra pausó el agente. El hallazgo no se guardó");

          const [fila] = await consultar<{ dato: Hallazgo }>(
            "select dato from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2 and id = $3",
            [...ids, guardado.id],
          );
          return fila!.dato;
        }).catch((e) => {
          propuestas--; // No se guardó: puede corregir e intentar de nuevo.
          throw e;
        });
        // La ruta de Storage no sirve como enlace, y la foto ya se ve en el chat.
        alProponer({ ...hallazgo, foto_url: null });
        const { codigo, estado, tipo, prioridad, zona, partida, asignacion_propuesta, foto_url } = hallazgo;
        return {
          codigo, estado, tipo, prioridad,
          zona: zona?.nombre ?? null,
          partida: partida?.nombre ?? null,
          cuadrilla: asignacion_propuesta?.cuadrilla.nombre ?? null,
          trabajador: asignacion_propuesta?.trabajador?.nombre ?? null,
          con_foto: foto_url !== null,
          plazo: revisada.plazo,
          ...(revisada.subida && { aviso: `La prioridad se subió de ${p.prioridad} a ${prioridad} porque "${tipo}" siempre es al menos ${prioridad}` }),
        };
      },
    }),
  };

  /** Cruza la partida con la cuadrilla. Son reglas fijas: no dependen de que el modelo las recuerde. */
  async function revisarAsignacion(
    consultar: Consultar,
    p: { codigo_partida: string | null; cuadrilla_id: string | null; trabajador_id: string | null },
  ): Promise<void> {
    const [partida] = await consultar<{ especialidad: string; con_cuadrilla: boolean }>(
      `select p.especialidad, exists (
         select 1 from public.cuadrilla c
         where c.empresa_id = p.empresa_id and c.obra_id = p.obra_id and c.especialidad = p.especialidad
       ) as con_cuadrilla
       from public.partida p where p.empresa_id = $1 and p.obra_id = $2 and p.codigo = $3`,
      [...ids, p.codigo_partida],
    );

    if (p.cuadrilla_id === null) {
      if (p.trabajador_id !== null) throw new ErrorHerramienta("Falta la cuadrilla del trabajador");
      if (partida?.con_cuadrilla) {
        throw new ErrorHerramienta(`Falta la cuadrilla: hay de ${partida.especialidad}, la especialidad de la partida`);
      }
      return;
    }

    const cuadrilla = await leerAsignacion(consultar, ids, p.cuadrilla_id, p.trabajador_id);
    if (!cuadrilla) throw new ErrorHerramienta("Esa cuadrilla no existe en esta obra");
    if (partida && cuadrilla.especialidad !== partida.especialidad) {
      throw new ErrorHerramienta(`Esa cuadrilla es de ${cuadrilla.especialidad} y la partida es de ${partida.especialidad}`);
    }
    if (p.trabajador_id === null) {
      const [libre] = await consultar(
        "select id from public.trabajador where empresa_id = $1 and cuadrilla_id = $2 and disponible limit 1",
        [ids[0]!, p.cuadrilla_id],
      );
      if (libre) throw new ErrorHerramienta("Falta el trabajador: en esa cuadrilla hay gente disponible");
      return;
    }
    if (cuadrilla.disponible === null) throw new ErrorHerramienta("Ese trabajador no es de esa cuadrilla");
    if (!cuadrilla.disponible) throw new ErrorHerramienta("Ese trabajador no está disponible");
  }

  /** La ruta la manda la app: solo vale si la foto está en la carpeta de esta empresa y esta obra. */
  function rutaPropia(ruta: string | null): string | null {
    const carpeta = `${ids.join("/")}/`;
    return ruta?.startsWith(carpeta) && /^[\w-]+\.(jpg|png|webp)$/.test(ruta.slice(carpeta.length)) ? ruta : null;
  }
}

/**
 * El modelo ya recibió lo que devolvió esa herramienta. No basta con que haya terminado: si la llamó
 * junto con la propuesta, escribió la propuesta sin ver el resultado.
 */
const vioResultado = (mensajes: ModelMessage[], herramienta: string): boolean =>
  mensajes.some(
    (m) =>
      m.role === "tool" &&
      m.content.some((c) => c.type === "tool-result" && c.toolName === herramienta && !c.output.type.startsWith("error")),
  );

/** Códigos que devolvió la última llamada a esa búsqueda en este mensaje, o null si no hubo. */
function ultimosCodigos(mensajes: ModelMessage[], herramienta: string, lista: string): string[] | null {
  for (const m of [...mensajes].reverse()) {
    if (m.role !== "tool") continue;
    for (const c of [...m.content].reverse()) {
      if (c.type !== "tool-result" || c.toolName !== herramienta || c.output.type !== "json") continue;
      const filas = (c.output.value as Record<string, unknown> | null)?.[lista];
      return Array.isArray(filas) ? filas.map((f) => String((f as { codigo: unknown }).codigo)) : null;
    }
  }
  return null;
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
