import { AccionRegistro, CARPETAS, CarpetaArchivo, EstadoHallazgo, Especialidad, Prioridad, rutaLegible, type Hallazgo } from "@trenoma/contracts";
import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import { buscarArchivos, type MisPlanos } from "./archivos.ts";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorHerramienta } from "./errores.ts";
import { leerAsignacion } from "./hallazgos.ts";
import { PEDIR_ZONA, type Conversacion } from "./mensajes.ts";
import { conNormativa, reglasDe, sinNormativa } from "./normativa.ts";
import { revisarPrioridad } from "./prioridad.ts";
import { cargarRecintosDelPlano } from "./recintos.ts";
import { conProteccion, fallaDeSolucion, PAUTAS } from "./soluciones.ts";
import { NOMBRES_TIPOS } from "./tipos.ts";
import { avisarNuevo, avisarTrabajos, queSigue, verTrabajos } from "./vivo/chat.ts";
import { LUGAR, type Motor } from "./vivo/motor.ts";
import type { LeerPlano } from "./vivo/plano.ts";

const MAX_FILAS = 50;
/** El registro es largo: basta lo último para responder. */
const MAX_REGISTRO = 20;
/** Archivos que se devuelven por búsqueda: basta para elegir, y más llenan la conversación. */
const MAX_ARCHIVOS = 15;
/** Textos de terreno recortados, para no llenar la conversación de un modelo chico. */
const MAX_TEXTO = 160;
/** Tope de hallazgos por mensaje: un texto malicioso no puede llenar el tablero. */
const MAX_PROPUESTAS = 3;
/** Cuántas soluciones se devuelven para corregir en un mensaje. Después se guarda igual: peor es perder el reporte. */
const MAX_CORRECCIONES = 2;
/** Hallazgos parecidos que se muestran para proponer la solución. */
const MAX_ANTERIORES = 5;
/** Mensajes sueltos por WhatsApp en una respuesta: un texto malicioso no puede mandar una ola de mensajes. */
const MAX_MENSAJES = 3;
const MAX_LARGO_MENSAJE = 500;
/** Tareas programadas activas por obra (0013 pone el mismo tope en la base). */
const MAX_TAREAS = 10;
/** Quiénes programan tareas: las que mandan WhatsApp a nombre de alguien. */
const PROGRAMAN = ["jefa_obra", "capataz"];
const HORA_CHILE = "America/Santiago";

/** Los modelos chicos mandan números como texto. Aquí "3" es 3, y lo que no es un número se rechaza. */
const Entero = z.preprocess((v) => (typeof v === "string" && /^\s*-?\d+\s*$/.test(v) ? Number(v) : v), z.int());

/** Los modelos chicos mandan "true" o "sí" como texto. */
const Booleano = z.preprocess((v) => {
  if (typeof v !== "string") return v;
  const t = v.trim().toLowerCase();
  return ["true", "si", "sí"].includes(t) ? true : ["false", "no"].includes(t) ? false : v;
}, z.boolean());

/** Con null, vacío u omitido queda el valor por defecto. */
const conDefecto = <T extends z.ZodType>(esquema: T, defecto: z.output<T>) =>
  z.preprocess((v) => (v === null || (typeof v === "string" && ["", "null"].includes(v.trim())) ? undefined : v), esquema.default(defecto as never));

/** Nivel de servicio de `hallazgo_contrato` (0006). */
const Servicio = z.enum(["a_tiempo", "por_vencer", "vencido", "cumplido", "atrasado"]);

/** Hallazgos que siguen pendientes: falta decidir o falta cerrar. */
const ABIERTOS = "h.estado in ('propuesto', 'aprobado', 'modificado')";

/**
 * Lo que puede agrupar `contar_hallazgos`. El modelo elige la llave; el SQL es fijo y está aquí,
 * nunca lo escribe el modelo.
 */
const GRUPOS = {
  estado: "h.estado::text",
  prioridad: "h.prioridad::text",
  servicio: "coalesce(v.servicio, 'rechazado')",
  tipo: "h.tipo",
  nivel: "case when r.id is null then 'Sin recinto' else 'Piso ' || r.nivel end",
  recinto: "coalesce(r.codigo || ' · ' || r.nombre, 'Sin recinto')",
  partida: "coalesce(p.codigo || ' · ' || p.nombre, 'Sin partida')",
  especialidad: "coalesce(p.especialidad::text, 'Sin partida')",
  cuadrilla: "coalesce(c.nombre, 'Sin cuadrilla')",
  trabajador: "coalesce(t.nombre, 'Sin trabajador')",
} as const;

/**
 * Hallazgos con su recinto, partida y a quién le toca: la asignación de la jefa si aprobó o cambió,
 * si no la que propuso el agente. Mismo criterio que la carga de `ver_cuadrillas`.
 */
const HALLAZGOS_CON_DATOS = `
  from public.hallazgo_contrato v
  join public.hallazgo h on h.id = v.id and h.empresa_id = v.empresa_id
  left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
  left join public.partida p on p.id = h.partida_id and p.empresa_id = h.empresa_id
  left join public.cuadrilla c on c.id = coalesce(h.cuadrilla_id, h.cuadrilla_propuesta_id) and c.empresa_id = h.empresa_id
  left join public.trabajador t on t.empresa_id = h.empresa_id
    and t.id = case when h.cuadrilla_id is not null then h.trabajador_id else h.trabajador_propuesto_id end
  where v.empresa_id = $1 and v.obra_id = $2`;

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
 * - Ninguna aprueba, cambia, cierra ni borra. Eso lo decide una persona en la app. `avisar_trabajos` solo hace correr al
 *   agente de fondo, que asigna hasta donde la jefa lo autorizó en esa obra.
 * - Las que solo consultan usan `leer`: la transacción queda de solo lectura y la base rechaza cualquier escritura.
 * - Si agrupan u ordenan por algo que elige el modelo, el SQL sale de una lista fija como `GRUPOS`.
 * - Las fallas se lanzan como error: si se devuelven, la app las muestra como un paso terminado.
 *
 * @param alProponer recibe cada hallazgo guardado, para mostrarlo en el chat
 * @param motor el agente de fondo (3.28). Sin él no hay a quién pedirle que avise
 * @param planos los planos CAD de la obra (3.30), con la sesión de la persona
 * @param mapa la persona puede marcar el recinto en el plano (3.31): existe `pedir_zona`
 * @param leerPlano el plano de la obra, para cargar los recintos que falten en la base
 */
export function crearHerramientas(
  base: Base,
  alcance: Alcance,
  { frases, fotos, zona: marcada = null, zonaPedida = false, preguntado = false }: Pick<Conversacion, "frases" | "fotos" | "zona" | "zonaPedida" | "preguntado">,
  alProponer: (hallazgo: Hallazgo) => void = () => {},
  motor?: Motor,
  planos: MisPlanos = null,
  mapa = false,
  leerPlano?: LeerPlano,
) {
  const ids = [alcance.token.empresa_id, alcance.obra_id];
  const esJefa = alcance.token.rol === "jefa_obra";
  let mensajes = 0;
  let propuestas = 0;
  let correcciones = 0;
  let recordoFoto = false;
  /** Una vez por mensaje: los recintos del plano que faltan en la base. */
  let carga: Promise<void> | null = null;
  const cargarRecintos = () => (carga ??= leerPlano ? cargarRecintosDelPlano(base, alcance, leerPlano) : Promise.resolve());
  const hayRecinto = (codigo: string) =>
    leer(async (consultar) => (await consultar("select 1 from public.recinto where empresa_id = $1 and obra_id = $2 and codigo = $3", [...ids, codigo])).length > 0);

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

  /** Para las herramientas que solo consultan: la base rechaza cualquier escritura en esa transacción. */
  const leer = <T>(hacer: (consultar: Consultar) => Promise<T>): Promise<T> =>
    correr(async (consultar) => {
      await consultar("set transaction read only");
      return hacer(consultar);
    });

  /**
   * Si la búsqueda no trajo nada y la obra no tiene ninguno cargado, se lo dice al modelo. Sin esto,
   * un modelo chico repite la misma búsqueda con otras palabras hasta gastar los pasos.
   */
  const siNoHay = async <T extends object>(consultar: Consultar, tabla: keyof typeof OBRA_SIN, resultado: T, vacio: boolean) => {
    if (!vacio) return resultado;
    const [fila] = await consultar<{ hay: boolean }>(`select exists (select 1 from public.${tabla} where empresa_id = $1 and obra_id = $2) as hay`, ids);
    return fila?.hay ? resultado : { ...resultado, aviso: OBRA_SIN[tabla] };
  };

  /**
   * A quién se le puede escribir: un trabajador de esta obra o una cuenta activa de la empresa. Con `conmigo`, también quien
   * pide ("recuérdame"). Lanza si no calza nadie, calza más de uno o es un trabajador sin celular.
   */
  async function buscarPersona(consultar: Consultar, para: string, conmigo: boolean) {
    const gente = await consultar<{ trabajador_id: string | null; usuario_id: string | null; nombre: string; telefono: string | null }>(
      `select t.id as trabajador_id, null as usuario_id, t.nombre, t.telefono from public.trabajador t
         join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
         where t.empresa_id = $1 and c.obra_id = $2
       union all
       select null, u.id, u.nombre, null from public.usuario u where u.empresa_id = $1 and u.activo and ($4 or u.id <> $3)`,
      [...ids, alcance.token.sub, conmigo],
    );
    const exacta = gente.filter((g) => normalizar(g.nombre) === normalizar(para));
    const calzan = exacta.length > 0 ? exacta : gente.filter((g) => calza(para, g.nombre));
    if (calzan.length !== 1) {
      const nombres = calzan.length > 1 ? calzan.map((g) => g.nombre).join(", ") : "nadie de esta obra";
      throw new ErrorHerramienta(`${calzan.length === 0 ? "No hay nadie con ese nombre" : "Calza más de una persona"} (${nombres}). Pregunta a quién`);
    }
    const destino = calzan[0]!;
    if (destino.trabajador_id && !destino.telefono) {
      throw new ErrorHerramienta(`${destino.nombre} no tiene celular cargado: no se le puede escribir. Hay que avisarle en persona o cargar su celular en DB, Trabajadores`);
    }
    return destino;
  }

  const puedeProgramar = () => {
    if (!PROGRAMAN.includes(alcance.token.rol)) throw new ErrorHerramienta("Solo la jefa de obra o el capataz programan tareas del agente. Dile que se lo pida a ellos");
  };

  return {
    buscar_recintos: tool({
      description: "Busca recintos del plano de esta obra por código, nombre o piso, con sus m². Sirve para ubicar lo que se reporta y para decir qué recintos tiene un piso.",
      inputSchema: z.strictObject({
        texto: z.string().default("").describe('Palabras del código o nombre, como "304 baño". Vacío trae todos.'),
        nivel: opcional(Entero).describe("Número de piso, o null si no se sabe"),
      }),
      execute: async ({ texto, nivel }) => {
        const buscar = () =>
          leer(async (consultar) => {
            const filas = await consultar<{ codigo: string; nombre: string; nivel: number; m2: number }>(
              `select codigo, nombre, nivel, m2::float8 as m2 from public.recinto
               where empresa_id = $1 and obra_id = $2 and ($3::int is null or nivel = $3::int) order by nivel, codigo`,
              [...ids, nivel],
            );
            const calzan = filas.filter((r) => calza(texto, `${r.codigo} ${r.nombre}`));
            return { hay: calzan.length > 0, resultado: await siNoHay(consultar, "recinto", recortar("recintos", calzan), filas.length === 0) };
          });
        const primera = await buscar();
        if (primera.hay || !leerPlano) return primera.resultado;
        // Puede estar en el plano y faltar en la base: se carga y se busca de nuevo.
        await cargarRecintos();
        return (await buscar()).resultado;
      },
    }),

    buscar_partidas: tool({
      description: "Busca partidas del presupuesto de esta obra, para saber a cuál corresponde el trabajo.",
      inputSchema: z.strictObject({
        texto: z.string().default("").describe("Palabras del código o el nombre. Vacío trae todas."),
        especialidad: opcional(Especialidad).describe("null para todas"),
      }),
      execute: ({ texto, especialidad }) =>
        leer(async (consultar) => {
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
          return siNoHay(consultar, "partida", recortar("partidas", calzan), filas.length === 0);
        }),
    }),

    ver_cuadrillas: tool({
      description:
        "Lista las cuadrillas de esta obra con sus trabajadores, si están disponibles, si hoy están en la obra (en_obra, null si no se sabe) y cuántos hallazgos abiertos tienen. Primero van los disponibles que están en la obra y con menos trabajo. Sirve para asignar y para ver la carga o en qué cuadrilla está alguien.",
      inputSchema: z.strictObject({
        especialidad: opcional(Especialidad).describe("La de la partida, o null para todas"),
        texto: z.string().default("").describe("Nombre de la cuadrilla o de un trabajador. Vacío trae todas."),
      }),
      execute: ({ especialidad, texto }) =>
        leer(async (consultar) => {
          const filas = await consultar<{ nombre: string; trabajadores: { nombre: string }[] }>(
            `select c.id, c.nombre, c.especialidad,
                    coalesce(json_agg(json_build_object('id', t.id, 'nombre', t.nombre, 'disponible', t.disponible, 'en_obra', e.aqui, 'abiertos', a.n)
                                      order by t.disponible desc, e.aqui desc nulls last, a.n, t.nombre)
                             filter (where t.id is not null), '[]') as trabajadores
             from public.cuadrilla c
             left join public.trabajador t on t.cuadrilla_id = c.id and t.empresa_id = c.empresa_id
             left join lateral (
               select count(*)::int as n from public.hallazgo h
               where h.empresa_id = c.empresa_id and h.estado in ('propuesto', 'aprobado', 'modificado')
                 and coalesce(h.trabajador_id, h.trabajador_propuesto_id) = t.id
                 and (h.cuadrilla_id is null or h.trabajador_id is not null)
             ) a on true
             -- Si nadie ha marcado llegada hoy, no se sabe quién está: null, no false.
             left join lateral (
               select bool_or(o.trabajador_id = t.id) as aqui from public.en_obra o where o.empresa_id = c.empresa_id and o.obra_id = c.obra_id
             ) e on true
             where c.empresa_id = $1 and c.obra_id = $2 and ($3::text is null or c.especialidad::text = $3)
             group by c.id order by c.nombre`,
            [...ids, especialidad],
          );
          const calzan = filas.filter((c) => calza(texto, [c.nombre, ...c.trabajadores.map((t) => t.nombre)].join(" ")));
          return siNoHay(consultar, "cuadrilla", recortar("cuadrillas", calzan), filas.length === 0);
        }),
    }),

    ver_hallazgos: tool({
      description:
        "Lista hallazgos de esta obra con su estado, prioridad, plazo y a quién le tocan. Sirve para no repetir uno ya reportado y para responder qué está pendiente, vencido o asignado a alguien.",
      inputSchema: z.strictObject({
        codigo_recinto: opcional(z.string()).describe("null para toda la obra"),
        estado: opcional(EstadoHallazgo).describe("null para todos"),
        abiertos: opcional(Booleano).describe("true: solo los que faltan decidir o cerrar. null para todos"),
        prioridad: opcional(Prioridad).describe("null para todas"),
        servicio: opcional(Servicio).describe("vencido, por_vencer o a_tiempo para los abiertos; cumplido o atrasado para los cerrados. null para todos"),
        nivel: opcional(Entero).describe("Número de piso, o null para todos"),
        texto: z.string().default("").describe("Palabras del problema, tipo, cuadrilla o trabajador. Vacío trae todos."),
        orden: conDefecto(z.enum(["recientes", "urgentes"]), "recientes").describe("recientes: lo último primero. urgentes: abiertos primero, rojos primero y más antiguos primero"),
      }),
      execute: ({ codigo_recinto, estado, abiertos, prioridad, servicio, nivel, texto, orden }) =>
        leer(async (consultar) => {
          const filas = await consultar<Record<string, unknown> & { texto: string }>(
            `select h.codigo, h.tipo, h.estado, h.prioridad, v.servicio, v.vence_en, h.creado_en,
                    r.codigo as codigo_recinto, r.nivel, left(h.texto, ${MAX_TEXTO}) as texto,
                    c.nombre as cuadrilla, t.nombre as trabajador
             ${HALLAZGOS_CON_DATOS}
               and ($3::text is null or r.codigo = $3) and ($4::text is null or h.estado::text = $4)
               and ($5::boolean is null or (${ABIERTOS}) = $5) and ($6::text is null or h.prioridad::text = $6)
               and ($7::text is null or v.servicio = $7) and ($8::int is null or r.nivel = $8::int)
             order by ${orden === "urgentes" ? "v.orden" : "h.creado_en desc"} limit 500`,
            [...ids, codigo_recinto, estado, abiertos, prioridad, servicio, nivel],
          );
          const calzan = filas.filter((h) => calza(texto, [h.codigo, h.tipo, h.texto, h.codigo_recinto, h.cuadrilla, h.trabajador].join(" ")));
          return recortar("hallazgos", calzan);
        }),
    }),

    ver_soluciones: tool({
      description:
        "Cómo resolver un tipo de problema: la pauta (qué hacer primero, los pasos y cómo comprobar), la normativa chilena que aplica y cómo se resolvió antes en esta obra, con lo que cambió o rechazó la jefa de obra y por qué. Úsala antes de proponer la solución.",
      inputSchema: z.strictObject({
        tipo: z.enum(NOMBRES_TIPOS).describe("El mismo que vas a usar en proponer_hallazgo"),
      }),
      execute: ({ tipo }) =>
        leer(async (consultar) => {
          // Solo lo que ya decidió una persona: una propuesta sin revisar no enseña nada.
          const anteriores = await consultar<{ solucion: string } & Record<string, unknown>>(
            `select h.codigo, h.estado, r.codigo as codigo_recinto, left(h.texto, ${MAX_TEXTO}) as texto,
                    h.solucion_propuesta as solucion, left(h.motivo_decision, ${MAX_TEXTO}) as motivo_jefa
             ${HALLAZGOS_CON_DATOS}
               and h.tipo = $3 and h.estado <> 'propuesto'
             order by (h.estado = 'cerrado') desc, h.creado_en desc limit ${MAX_ANTERIORES}`,
            [...ids, tipo],
          );
          // Sin la normativa que agregó el código: el modelo no escribe normas en la solución, las pone el código.
          const conSolucion = anteriores.map((h) => ({ ...h, solucion: sinNormativa(h.solucion).slice(0, MAX_TEXTO * 2) }));
          const normativa = reglasDe(tipo).map(({ norma, exige }) => ({ norma, exige }));
          return { tipo, pauta: PAUTAS[tipo], normativa, anteriores: conSolucion };
        }),
    }),

    ver_hallazgo: tool({
      description:
        "Muestra un hallazgo por su código, como H-003: qué es, dónde, solución, a quién se asignó, quién decidió, plazo y su historial en el registro.",
      inputSchema: z.strictObject({
        codigo: z.string().min(1).describe('Código del hallazgo, como "H-003"'),
      }),
      execute: ({ codigo }) =>
        leer(async (consultar) => {
          const buscado = codigoHallazgo(codigo);
          const [fila] = await consultar<{ id: string; dato: Hallazgo; vence_en: string; servicio: string | null; motivo_decision: string | null }>(
            `select v.id, v.dato, v.vence_en, v.servicio, h.motivo_decision
             from public.hallazgo_contrato v
             join public.hallazgo h on h.id = v.id and h.empresa_id = v.empresa_id
             where v.empresa_id = $1 and v.obra_id = $2 and h.codigo = $3`,
            [...ids, buscado],
          );
          if (!fila) throw new ErrorHerramienta(`No hay hallazgo ${buscado} en esta obra. Búscalo con ver_hallazgos`);
          const historial = await consultar<FilaRegistro>(
            `select v.cuando, v.accion, v.dato -> 'quien' as quien, v.dato ->> 'que' as que, v.dato ->> 'por_que' as por_que
             from public.registro_contrato v
             where v.empresa_id = $1 and v.obra_id = $2 and v.hallazgo_id = $3
             order by v.cuando, v.id limit ${MAX_REGISTRO}`,
            [...ids, fila.id],
          );
          const h = fila.dato;
          const asignacion = (a: Hallazgo["asignacion"]) => a && { cuadrilla: a.cuadrilla.nombre, trabajador: a.trabajador?.nombre ?? null };
          return {
            codigo: h.codigo,
            tipo: h.tipo,
            estado: h.estado,
            prioridad: h.prioridad,
            servicio: fila.servicio,
            vence_en: fila.vence_en,
            texto: h.texto,
            con_foto: h.foto_url !== null,
            zona: h.zona && { codigo: h.zona.codigo, nombre: h.zona.nombre, nivel: h.zona.nivel },
            partida: h.partida && { codigo: h.partida.codigo, nombre: h.partida.nombre },
            solucion: h.solucion_propuesta,
            asignacion_propuesta: asignacion(h.asignacion_propuesta),
            asignacion: asignacion(h.asignacion),
            reportado_por: h.reportado_por.nombre,
            creado_en: h.creado_en,
            decidido_por: h.aprobado_por?.nombre ?? null,
            decidido_en: h.aprobado_en,
            motivo_decision: fila.motivo_decision,
            cerrado_en: h.cerrado_en,
            historial: historial.map(lineaRegistro),
          };
        }),
    }),

    contar_hallazgos: tool({
      description:
        "Cuenta los hallazgos de esta obra agrupados por estado, prioridad, servicio (plazo), tipo, piso, recinto, partida, especialidad, cuadrilla o trabajador, con cuántos son rojos, amarillos, verdes y vencidos. Sirve para resúmenes y para ver la carga de cada cuadrilla o trabajador.",
      inputSchema: z.strictObject({
        agrupar: conDefecto(z.enum(Object.keys(GRUPOS) as [keyof typeof GRUPOS, ...(keyof typeof GRUPOS)[]]), "estado").describe("Por qué agrupar"),
        abiertos: opcional(Booleano).describe("true: solo los que faltan decidir o cerrar. null para todos"),
        prioridad: opcional(Prioridad).describe("null para todas"),
        dias: opcional(Entero.pipe(z.int().min(1).max(365))).describe("Solo los reportados en los últimos N días, o null para todos"),
      }),
      execute: ({ agrupar, abiertos, prioridad, dias }) =>
        leer(async (consultar) => {
          const grupos = await consultar<{ grupo: string; total: number }>(
            `select ${GRUPOS[agrupar]} as grupo, count(*)::int as total,
                    count(*) filter (where h.prioridad = 'rojo')::int as rojo,
                    count(*) filter (where h.prioridad = 'amarillo')::int as amarillo,
                    count(*) filter (where h.prioridad = 'verde')::int as verde,
                    count(*) filter (where v.servicio = 'vencido')::int as vencidos
             ${HALLAZGOS_CON_DATOS}
               and ($3::boolean is null or (${ABIERTOS}) = $3) and ($4::text is null or h.prioridad::text = $4)
               and ($5::int is null or h.creado_en >= now() - make_interval(days => $5::int))
             group by 1 order by total desc, grupo`,
            [...ids, abiertos, prioridad, dias],
          );
          return { agrupado_por: agrupar, total: grupos.reduce((n, g) => n + g.total, 0), ...recortar("grupos", grupos) };
        }),
    }),

    ver_registro: tool({
      description:
        "Muestra el registro de acciones de esta obra, lo más nuevo primero: quién propuso, aprobó, cambió, rechazó o cerró qué hallazgo, cuándo y por qué, y las pausas del agente.",
      inputSchema: z.strictObject({
        codigo_hallazgo: opcional(z.string()).describe('Como "H-003", o null para toda la obra'),
        accion: opcional(AccionRegistro).describe("null para todas"),
        quien: opcional(z.enum(["agente", "persona"])).describe("agente: lo que hizo el agente. persona: lo que decidió la gente. null para todos"),
        dias: opcional(Entero.pipe(z.int().min(1).max(365))).describe("Solo los últimos N días, o null"),
      }),
      execute: ({ codigo_hallazgo, accion, quien, dias }) =>
        leer(async (consultar) => {
          const filas = await consultar<FilaRegistro & { codigo: string | null }>(
            `select v.cuando, v.accion, v.dato -> 'quien' as quien, v.dato ->> 'que' as que, v.dato ->> 'por_que' as por_que, h.codigo
             from public.registro_contrato v
             left join public.hallazgo h on h.id = v.hallazgo_id and h.empresa_id = v.empresa_id
             where v.empresa_id = $1 and v.obra_id = $2
               and ($3::text is null or h.codigo = $3) and ($4::text is null or v.accion::text = $4)
               and ($5::text is null or v.dato -> 'quien' ->> 'tipo' = $5)
               and ($6::int is null or v.cuando >= now() - make_interval(days => $6::int))
             order by v.cuando desc, v.id limit ${MAX_REGISTRO + 1}`,
            [...ids, codigo_hallazgo === null ? null : codigoHallazgo(codigo_hallazgo), accion, quien, dias],
          );
          const acciones = filas.slice(0, MAX_REGISTRO).map((f) => ({ ...lineaRegistro(f), hallazgo: f.codigo }));
          return { acciones, ...(filas.length > MAX_REGISTRO && { aviso: "Hay más acciones. Afina con hallazgo, acción, quién o días." }) };
        }),
    }),

    ver_obra: tool({
      description:
        "Resumen de esta obra: nombre, empresa, fecha y hora actual, pisos con recintos y m², partidas por especialidad, cuadrillas y trabajadores disponibles, y hallazgos por aprobar, en curso, vencidos y por prioridad.",
      inputSchema: z.strictObject({}),
      execute: () =>
        leer(async (consultar) => {
          const [obra] = await consultar<{ obra: string; empresa: string; ahora: string }>(
            `select o.nombre as obra, e.nombre as empresa, to_char(now(), 'YYYY-MM-DD HH24:MI') as ahora
             from public.obra o join public.empresa e on e.id = o.empresa_id
             where o.empresa_id = $1 and o.id = $2`,
            ids,
          );
          if (!obra) throw new ErrorHerramienta("No se encontró la obra");
          const pisos = await consultar(
            `select nivel, count(*)::int as recintos, sum(m2)::float8 as m2 from public.recinto
             where empresa_id = $1 and obra_id = $2 group by nivel order by nivel`,
            ids,
          );
          const partidas = await consultar<{ especialidad: string; n: number }>(
            `select especialidad::text, count(*)::int as n from public.partida
             where empresa_id = $1 and obra_id = $2 group by 1 order by 1`,
            ids,
          );
          const [equipo] = await consultar(
            `select count(distinct c.id)::int as cuadrillas, count(t.id)::int as trabajadores,
                    count(t.id) filter (where t.disponible)::int as disponibles
             from public.cuadrilla c left join public.trabajador t on t.cuadrilla_id = c.id and t.empresa_id = c.empresa_id
             where c.empresa_id = $1 and c.obra_id = $2`,
            ids,
          );
          const [hallazgos] = await consultar(
            `select count(*)::int as total,
                    count(*) filter (where h.estado = 'propuesto')::int as por_aprobar,
                    count(*) filter (where h.estado in ('aprobado', 'modificado'))::int as en_curso,
                    count(*) filter (where h.estado = 'cerrado')::int as cerrados,
                    count(*) filter (where h.estado = 'rechazado')::int as rechazados,
                    count(*) filter (where ${ABIERTOS} and h.prioridad = 'rojo')::int as abiertos_rojo,
                    count(*) filter (where ${ABIERTOS} and h.prioridad = 'amarillo')::int as abiertos_amarillo,
                    count(*) filter (where ${ABIERTOS} and h.prioridad = 'verde')::int as abiertos_verde,
                    count(*) filter (where v.servicio = 'vencido')::int as vencidos,
                    count(*) filter (where v.servicio = 'por_vencer')::int as por_vencer
             from public.hallazgo_contrato v join public.hallazgo h on h.id = v.id and h.empresa_id = v.empresa_id
             where v.empresa_id = $1 and v.obra_id = $2`,
            ids,
          );
          return {
            ...obra,
            pisos,
            partidas: Object.fromEntries(partidas.map((p) => [p.especialidad, p.n])),
            equipo,
            hallazgos,
          };
        }),
    }),

    buscar_archivos: tool({
      description:
        "Busca en los archivos de la obra y de la empresa que esta persona puede abrir: contratos y papeles de cada trabajador, documentos de la empresa, propuestas, informes y reportes diarios que escribe el agente, planos y fotos. Devuelve nombre, carpeta, fecha y quién lo subió. No lee lo que dice adentro.",
      inputSchema: z.strictObject({
        texto: z.string().max(200).default("").describe('Palabras del nombre, el tipo, la carpeta o un código, como "contrato" o "H-003". Vacío trae lo más nuevo.'),
        carpeta: opcional(CarpetaArchivo).describe("trabajadores, documentos, planos o fotos. null para todas"),
        trabajador: z.string().max(100).default("").describe("Nombre de la persona si piden los papeles o informes de alguien. Vacío para todos"),
      }),
      execute: ({ texto, carpeta, trabajador }) =>
        leer(async (consultar) => {
          const { archivos, aviso } = await buscarArchivos(consultar, alcance, { texto, trabajador, ...(carpeta && { carpeta }) }, planos);
          const avisos = [
            aviso && `${aviso}. Dile que puede haber otros`,
            archivos.length > MAX_ARCHIVOS && "Hay más archivos. Afina con otras palabras, la carpeta o la persona",
            archivos.length === 0 &&
              (alcance.token.rol === "jefa_obra"
                ? "No está en los archivos de la obra. Respóndele así, de tú: no está, y lo puedes subir en DB"
                : "No hay ninguno que esta persona pueda abrir. Puede existir y no estar compartido con ella: no digas que no existe, di que la jefa de obra puede compartírselo"),
          ].filter(Boolean);
          return {
            total: archivos.length,
            por_carpeta: Object.fromEntries(CARPETAS.map((c) => [c.nombre, archivos.filter((a) => a.ruta[0]!.id === c.id).length])),
            archivos: archivos.slice(0, MAX_ARCHIVOS).map((a) => ({
              nombre: a.nombre,
              tipo: a.tipo,
              carpeta: rutaLegible(a.ruta),
              fecha: a.creado_en,
              subido_por: a.subido_por?.nombre ?? "agente",
              trabajador: a.trabajador?.nombre ?? null,
              de_toda_la_empresa: a.obra_id === null,
              enlace: a.enlace,
            })),
            ...(avisos.length > 0 && { aviso: `${avisos.join(". ")}.` }),
          };
        }),
    }),

    ver_obras: tool({
      description:
        "Lista las obras (proyectos, torres, construcciones) de la empresa de esta persona: nombre, cuál es la de esta conversación, cuánto hace solo el agente y cuántos hallazgos hay por aprobar y abiertos en cada una.",
      inputSchema: z.strictObject({}),
      execute: () =>
        leer(async (consultar) => {
          // Única consulta fuera de la obra de la conversación: solo la empresa de la persona (y RLS), y solo conteos.
          const obras = await consultar(
            `select o.nombre, o.id = $2 as es_esta, o.autonomia::text as agente, o.agente_pausado as pausado,
                    (select count(*)::int from public.hallazgo h where h.empresa_id = o.empresa_id and h.obra_id = o.id and h.estado = 'propuesto') as por_aprobar,
                    (select count(*)::int from public.hallazgo h where h.empresa_id = o.empresa_id and h.obra_id = o.id and ${ABIERTOS}) as abiertos
             from public.obra o where o.empresa_id = $1 order by o.creado_en, o.nombre`,
            ids,
          );
          return { obras, como_cambiar: esJefa ? "Si pide cambiarse a otra, usa cambiar_obra." : "Solo la jefa de obra se cambia de obra por WhatsApp. En la app se elige arriba." };
        }),
    }),

    ver_personas: tool({
      description:
        "Lista las personas de la empresa: las cuentas de la app con su rol (jefa de obra, capataz) y los trabajadores con su cuadrilla y obra. A la jefa de obra también le muestra el celular de cada trabajador y el correo de cada cuenta.",
      inputSchema: z.strictObject({
        texto: z.string().default("").describe("Nombre, rol, cuadrilla u obra. Vacío trae a todos."),
      }),
      execute: ({ texto }) =>
        leer(async (consultar) => {
          const cuentas = await consultar<{ nombre: string; rol: string; correo: string }>(
            `select u.nombre, u.rol::text as rol, u.email as correo from public.usuario u where u.empresa_id = $1 and u.activo order by u.rol, u.nombre`,
            [ids[0]],
          );
          const trabajadores = await consultar<{ nombre: string; cuadrilla: string; obra: string; celular: string | null; disponible: boolean }>(
            `select t.nombre, c.nombre as cuadrilla, o.nombre as obra, t.telefono as celular, t.disponible
             from public.trabajador t
             join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
             join public.obra o on o.id = c.obra_id and o.empresa_id = c.empresa_id
             where t.empresa_id = $1 order by (o.id = $2) desc, o.nombre, c.nombre, t.nombre`,
            ids,
          );
          const ROL = { jefa_obra: "jefa de obra", capataz: "capataz" } as Record<string, string>;
          const lista = {
            cuentas: cuentas.filter((u) => calza(texto, `${u.nombre} ${ROL[u.rol] ?? u.rol}`)).map((u) => ({ nombre: u.nombre, rol: ROL[u.rol] ?? u.rol, ...(esJefa && { correo: u.correo }) })),
            trabajadores: trabajadores
              .filter((t) => calza(texto, `${t.nombre} trabajador ${t.cuadrilla} ${t.obra}`))
              .slice(0, MAX_FILAS)
              .map((t) => ({ nombre: t.nombre, rol: "trabajador", cuadrilla: t.cuadrilla, obra: t.obra, disponible: t.disponible, ...(esJefa && { celular: t.celular ?? "sin celular" }) })),
          };
          return {
            ...lista,
            aviso: esJefa
              ? "El WhatsApp de cada cuenta se registra en Ajustes y no está aquí."
              : "Los celulares y correos solo los ve la jefa de obra: no los des.",
          };
        }),
    }),

    cambiar_obra: tool({
      description:
        "Cambia la obra de esta conversación a otra de la misma empresa, cuando la jefa de obra lo pide (\"cámbiame a Torre C\", \"quiero ver la otra torre\"). Devuelve lo que tiene por aprobar en esa obra.",
      inputSchema: z.strictObject({
        nombre: z.string().min(1).max(100).describe("Nombre de la obra, como \"Torre C\""),
      }),
      execute: ({ nombre: obra }) =>
        leer(async (consultar) => {
          if (!esJefa) throw new ErrorHerramienta("Solo la jefa de obra puede cambiar de obra por aquí. Dile que en la app se elige la obra arriba");
          const obras = await consultar<{ id: string; nombre: string }>("select id, nombre from public.obra where empresa_id = $1 order by creado_en, nombre", [ids[0]]);
          const exacta = obras.filter((o) => normalizar(o.nombre) === normalizar(obra));
          const calzan = exacta.length > 0 ? exacta : obras.filter((o) => calza(obra, o.nombre));
          if (calzan.length !== 1) {
            throw new ErrorHerramienta(`${calzan.length === 0 ? "Ninguna obra se llama así" : "Calza más de una obra"}. Las obras son: ${obras.map((o) => o.nombre).join(", ")}. Pregúntale cuál`);
          }
          const elegida = calzan[0]!;
          const por_aprobar = await consultar(
            `select h.codigo, h.tipo, h.prioridad::text as prioridad, coalesce(${LUGAR}, 'sin lugar') as lugar
             from public.hallazgo h left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
             where h.empresa_id = $1 and h.obra_id = $2 and h.estado = 'propuesto'
             order by case h.prioridad when 'rojo' then 0 when 'amarillo' then 1 else 2 end, h.creado_en limit 10`,
            [ids[0], elegida.id],
          );
          return {
            obra_id: elegida.id,
            obra: elegida.nombre,
            ya_estaba: elegida.id === alcance.obra_id,
            por_aprobar,
            que_sigue:
              "Dile que desde ahora la conversación sigue en esa obra y muéstrale lo que tiene por aprobar ahí, lo rojo primero. Puede aprobar respondiendo \"OK\" y el código, o en la app, en Aprobar. En la app, la obra se elige arriba.",
          };
        }),
    }),

    mandar_mensaje: tool({
      description:
        "Le manda ahora un WhatsApp a una persona: un trabajador de esta obra o una cuenta de la empresa. Úsala cuando la jefa de obra o el capataz pide avisarle, decirle o recordarle algo a alguien. Sale con el nombre de quien lo pide.",
      inputSchema: z.strictObject({
        para: z.string().min(1).max(100).describe("Nombre de la persona, como \"C. Núñez\""),
        texto: z.string().min(1).max(MAX_LARGO_MENSAJE).describe("Lo que hay que decirle, corto y claro"),
      }),
      execute: async ({ para, texto }) => {
        if (!motor) throw new ErrorHerramienta("En este servidor el agente no puede mandar WhatsApp. No se le escribió a nadie");
        if (mensajes >= MAX_MENSAJES) throw new ErrorHerramienta(`Ya mandaste ${MAX_MENSAJES} mensajes en esta respuesta. Pide que lo repita después`);
        const destino = await leer((consultar) => buscarPersona(consultar, para, false));
        // Sale al tiro y se espera la respuesta del puente: así se le dice a quien lo pidió si de verdad salió.
        mensajes++;
        const a = destino.trabajador_id ? { trabajador_id: destino.trabajador_id } : { usuario_id: destino.usuario_id! };
        const estado = await motor.enviarAhora(ids[0]!, ids[1]!, a, `Mensaje de ${alcance.token.nombre}: ${texto.trim()}`);
        return { para: destino.nombre, ...comoSalio(estado, destino.nombre, !destino.trabajador_id) };
      },
    }),

    mandar_plano: tool({
      description:
        "Le manda ahora por WhatsApp la imagen del plano del piso con un recinto marcado, para que sepa dónde queda. Úsala cuando piden mandarle el plano a alguien (\"mándale el plano del D-101-B1 a M. Rojas\") o cuando alguien pregunta dónde queda un recinto: en ese caso, para es \"yo\". Cuenta como un mensaje.",
      inputSchema: z.strictObject({
        para: z.string().min(1).max(100).describe('Nombre de la persona, como "M. Rojas", o "yo" si es para quien escribe'),
        codigo_recinto: z.string().min(1).max(40).describe('Código del recinto, como "D-101-B1". Si no lo sabes, búscalo antes con buscar_recintos'),
        texto: opcional(z.string().max(MAX_LARGO_MENSAJE)).describe("Algo corto que va con el plano, o null"),
      }),
      execute: async ({ para, codigo_recinto, texto }) => {
        if (!motor?.dibujarPlano) throw new ErrorHerramienta("En este servidor el agente no puede mandar planos. No se le mandó nada");
        if (mensajes >= MAX_MENSAJES) throw new ErrorHerramienta(`Ya mandaste ${MAX_MENSAJES} mensajes en esta respuesta. Pide que lo repita después`);
        // "yo": quien pregunta dónde queda. Si no, alguien de la obra o de la empresa; sin celular, avisa.
        const destino = /^(yo|a mi|mi|me|a mi mismo|a mi misma)$/.test(normalizar(para))
          ? { trabajador_id: null, usuario_id: alcance.token.sub, nombre: alcance.token.nombre }
          : await leer((consultar) => buscarPersona(consultar, para, true));
        const propia = destino.usuario_id === alcance.token.sub;
        let dibujo: Awaited<ReturnType<NonNullable<Motor["dibujarPlano"]>>>;
        try {
          dibujo = await motor.dibujarPlano(ids[0]!, ids[1]!, codigo_recinto);
        } catch (e) {
          console.error(e);
          throw new ErrorHerramienta("No se pudo leer el plano de la obra ahora. No insistas: avisa a la persona que hubo una falla");
        }
        if (!dibujo) throw new ErrorHerramienta("Esta obra todavía no tiene plano cargado. Dile que lo suba en la app, en Plano");
        if (!("imagen" in dibujo)) {
          throw new ErrorHerramienta(
            `El recinto ${codigo_recinto} no está en el plano de esta obra.${dibujo.parecidos.length ? ` Parecidos: ${dibujo.parecidos.join(", ")}.` : ""} Búscalo con buscar_recintos o pregunta cuál es`,
          );
        }
        const { recinto, piso, imagen } = dibujo;
        const lugar = `*${recinto.codigo} · ${recinto.nombre.split(" · ").at(-1)}*, ${piso}`;
        const pie = propia ? `Plano de ${lugar}.` : `${alcance.token.nombre} te manda el plano de ${lugar}.`;
        const nota = texto?.trim();
        mensajes++;
        const estado = await motor.enviarAhora(
          ids[0]!,
          ids[1]!,
          destino.trabajador_id ? { trabajador_id: destino.trabajador_id } : { usuario_id: destino.usuario_id! },
          nota ? `${pie}\n${nota}` : pie,
          imagen,
        );
        const salio = comoSalio(estado, destino.nombre, !destino.trabajador_id && !propia);
        return {
          para: destino.nombre,
          recinto: `${recinto.codigo} · ${recinto.nombre}`,
          piso,
          ...salio,
          que_sigue: estado === "enviado" ? `Dile en una frase que le mandaste el plano y en qué piso queda (${piso}). Si no ha escrito al número en 24 horas, le llega cuando responda el aviso.` : salio.que_sigue,
        };
      },
    }),


    programar_tarea: tool({
      description:
        "Programa algo para más tarde o para que se repita, cuando la jefa de obra o el capataz lo pide. recordatorio: a esa hora le manda un WhatsApp a una persona (\"recuérdale a Núñez mañana a las 8 lo del H-001\", \"recuérdame a las 15:00 llamar al proveedor\"). revision: revisa lo vencido y le escribe a quien tiene cada trabajo (\"cada 2 horas revisa lo vencido\"). resumen: le manda cómo quedó la obra (\"mándame todos los días a las 18:00 cómo quedó la obra\"). La hora es de Chile.",
      inputSchema: z.strictObject({
        tipo: z.enum(["recordatorio", "revision", "resumen"]),
        hora: z
          .preprocess(normalizarHora, z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Escribe la hora como 08:00 o 18:30"))
          .describe('Hora de Chile, como "08:00" o "18:30". En una revisión que se repite, desde cuándo: si no la dice, la hora en punto que viene'),
        dia: opcional(z.string().max(20)).describe('"hoy", "mañana", "pasado mañana" o una fecha "2026-12-24". null es la próxima vez que sea esa hora'),
        cada_minutos: opcional(Entero).describe("Cada cuántos minutos se repite: 120 es cada 2 horas, 1440 todos los días, 10080 cada semana. null es una sola vez"),
        para: opcional(z.string().max(100)).describe("recordatorio: nombre de la persona. resumen: nombre de una cuenta. null es quien lo pide. En una revisión, null"),
        texto: conDefecto(z.string().max(MAX_LARGO_MENSAJE), "").describe("recordatorio: lo que hay que recordarle, corto y claro. En lo demás, vacío"),
      }),
      execute: async ({ tipo, hora, dia, cada_minutos, para, texto }) => {
        puedeProgramar();
        if (!motor) throw new ErrorHerramienta("En este servidor el agente no puede mandar WhatsApp. No se programó nada");
        if (cada_minutos !== null && (cada_minutos < 30 || cada_minutos > 10080)) {
          throw new ErrorHerramienta("Se puede repetir desde cada 30 minutos hasta una vez por semana (10080). Pregunta cada cuánto");
        }
        if (tipo === "recordatorio" && texto.trim() === "") throw new ErrorHerramienta("Falta qué hay que recordarle. Pregúntalo");
        const fecha = dia === null ? null : normalizar(dia);
        if (fecha !== null && !["hoy", "manana", "pasado manana"].includes(fecha) && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
          throw new ErrorHerramienta('El día va como "hoy", "mañana", "pasado mañana" o una fecha 2026-12-24');
        }
        return correr(async (consultar) => {
          const destino =
            tipo === "revision" ? null : para === null ? { trabajador_id: null, usuario_id: alcance.token.sub, nombre: alcance.token.nombre } : await buscarPersona(consultar, para, true);
          if (tipo === "resumen" && destino?.trabajador_id) throw new ErrorHerramienta("El resumen de la obra se le manda a una cuenta de la app (jefa de obra, capataz), no a un trabajador");

          const [cuando] = await consultar<{ proxima: string; paso: boolean; lejos: boolean; cuando: string; ahora: string }>(
            `select p.proxima::text as proxima, p.proxima <= now() as paso, p.proxima > now() + interval '366 days' as lejos,
                    to_char(p.proxima at time zone '${HORA_CHILE}', 'YYYY-MM-DD HH24:MI') as cuando, to_char(now() at time zone '${HORA_CHILE}', 'YYYY-MM-DD HH24:MI') as ahora
             from (select ((case
                      when $2::text is null then l.ahora::date + case when l.ahora::time < $1::time then 0 else 1 end
                      when $2 = 'hoy' then l.ahora::date
                      when $2 = 'manana' then l.ahora::date + 1
                      when $2 = 'pasado manana' then l.ahora::date + 2
                      else $2::date end) + $1::time) at time zone '${HORA_CHILE}' as proxima
                   from (select now() at time zone '${HORA_CHILE}' as ahora) l) p`,
            [hora, fecha],
          );
          if (cuando!.paso) throw new ErrorHerramienta(`Esa hora ya pasó: ahora son las ${cuando!.ahora}. Pregunta para cuándo`);
          if (cuando!.lejos) throw new ErrorHerramienta("Se programa hasta un año adelante");

          const [{ activas, numero }] = (await consultar<{ activas: number; numero: number }>(
            `select count(*) filter (where activa)::int as activas, coalesce(max(numero), 0)::int + 1 as numero
             from public.tarea_agente where empresa_id = $1 and obra_id = $2`,
            ids,
          )) as [{ activas: number; numero: number }];
          if (activas >= MAX_TAREAS) throw new ErrorHerramienta(`Ya hay ${MAX_TAREAS} tareas programadas en esta obra. Muéstralas con ver_tareas y pregunta cuál cancelar`);

          await consultar(
            `insert into public.tarea_agente (empresa_id, obra_id, numero, creada_por, tipo, trabajador_id, usuario_id, texto, proxima, cada_minutos)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10)`,
            [...ids, numero, alcance.token.sub, tipo, destino?.trabajador_id ?? null, destino?.usuario_id ?? null, tipo === "recordatorio" ? texto.trim() : "", cuando!.proxima, cada_minutos],
          );
          return {
            tarea: `T-${numero}`,
            tipo,
            para: tipo === "revision" ? "a quien tenga cada trabajo vencido, y a ti lo que hizo" : destino!.nombre,
            primera_vez: cuando!.cuando,
            repite: repeticion(cada_minutos),
            que_sigue: `Dile que quedó programada: qué, a quién y cuándo (hora de Chile)${cada_minutos ? " y cada cuánto se repite" : ""}. Para cancelarla, que pida cancelar la T-${numero}.`,
          };
        });
      },
    }),

    ver_tareas: tool({
      description: "Lista las tareas programadas de esta obra que siguen activas: recordatorios, revisiones y resúmenes, con su número (T-1), a quién, cuándo es la próxima y cada cuánto se repiten.",
      inputSchema: z.strictObject({}),
      execute: () => {
        puedeProgramar();
        return leer(async (consultar) => {
          const filas = await consultar<{ numero: number; tipo: string; para: string | null; texto: string; proxima: string; cada_minutos: number | null; creada_por: string; ultima_vez: string | null }>(
            `select t.numero, t.tipo, coalesce(tr.nombre, u.nombre) as para, t.texto, to_char(t.proxima at time zone '${HORA_CHILE}', 'YYYY-MM-DD HH24:MI') as proxima,
                    t.cada_minutos, c.nombre as creada_por, to_char(t.ultima_vez at time zone '${HORA_CHILE}', 'YYYY-MM-DD HH24:MI') as ultima_vez
             from public.tarea_agente t
             join public.usuario c on c.id = t.creada_por and c.empresa_id = t.empresa_id
             left join public.trabajador tr on tr.id = t.trabajador_id and tr.empresa_id = t.empresa_id
             left join public.usuario u on u.id = t.usuario_id and u.empresa_id = t.empresa_id
             where t.empresa_id = $1 and t.obra_id = $2 and t.activa order by t.proxima`,
            ids,
          );
          const tareas = filas.map((t) => ({
            tarea: `T-${t.numero}`,
            tipo: t.tipo,
            para: t.para ?? "a quien tenga cada trabajo vencido",
            ...(t.texto && { texto: t.texto.slice(0, MAX_TEXTO) }),
            proxima: t.proxima,
            repite: repeticion(t.cada_minutos),
            la_pidio: t.creada_por,
            ...(t.ultima_vez && { ultima_vez: t.ultima_vez }),
          }));
          return tareas.length > 0 ? { tareas } : { tareas, aviso: "No hay tareas programadas en esta obra." };
        });
      },
    }),

    cancelar_tarea: tool({
      description: "Cancela una tarea programada de esta obra por su número, como T-3, cuando la persona lo pide. La jefa de obra cancela cualquiera; el capataz, las suyas.",
      inputSchema: z.strictObject({
        tarea: z.preprocess((v) => (typeof v === "string" ? v.replace(/^\s*t\s*-?\s*/i, "") : v), Entero).describe('Número de la tarea, como 3 para "T-3"'),
      }),
      execute: ({ tarea: numero }) => {
        puedeProgramar();
        return correr(async (consultar) => {
          const [t] = await consultar<{ id: string; activa: boolean; creada_por: string }>(
            "select id, activa, creada_por from public.tarea_agente where empresa_id = $1 and obra_id = $2 and numero = $3",
            [...ids, numero],
          );
          if (!t) throw new ErrorHerramienta(`No hay tarea T-${numero} en esta obra. Muéstralas con ver_tareas`);
          if (!t.activa) throw new ErrorHerramienta(`La T-${numero} ya no está activa: ya se hizo o la cancelaron`);
          if (!esJefa && t.creada_por !== alcance.token.sub) throw new ErrorHerramienta(`La T-${numero} la programó otra persona: solo ella o la jefa de obra la cancelan`);
          await consultar("update public.tarea_agente set activa = false where empresa_id = $1 and id = $2", [ids[0], t.id]);
          return { cancelada: `T-${numero}`, que_sigue: "Dile que quedó cancelada y que no va a salir más." };
        });
      },
    }),

    ver_trabajos: tool({
      description:
        "Muestra qué tiene que hacer cada persona de la obra y en qué orden, si ya se le avisó por WhatsApp, si respondió, qué espera el visto bueno de la jefa y qué no tiene a nadie. También dice cuánto hace solo el agente en esta obra.",
      inputSchema: z.strictObject({
        texto: z.string().default("").describe("Nombre de una persona o código como H-003. Vacío trae todo."),
      }),
      execute: ({ texto }) => {
        const buscado = /\d/.test(texto) ? codigoHallazgo(texto) : texto;
        return leer((consultar) => verTrabajos(consultar, alcance, (donde) => calza(buscado, donde)));
      },
    }),

    avisar_trabajos: tool({
      description:
        "Reparte y avisa ahora: asigna lo que no tiene a nadie hasta donde lo permite la jefa de obra, ordena la lista de cada persona por prioridad y le escribe por WhatsApp a quien corresponde. Con un código, además le insiste a quien tiene ese hallazgo. Úsala solo si la persona pide avisar, asignar, repartir u ordenar. Devuelve lo que hizo y cómo quedó.",
      inputSchema: z.strictObject({
        codigo: opcional(z.string()).describe('Código del hallazgo, como "H-003", o null para toda la obra'),
      }),
      execute: async ({ codigo }) => {
        if (!motor) throw new ErrorHerramienta("En este servidor el agente no puede avisar. No se le escribió a nadie");
        try {
          return await avisarTrabajos(motor, base, alcance, codigo === null ? null : codigoHallazgo(codigo));
        } catch (e) {
          if (e instanceof ErrorHerramienta) throw e;
          console.error(e);
          throw new ErrorHerramienta("No se pudo terminar de avisar. Revisa con ver_trabajos qué alcanzó a salir");
        }
      },
    }),

    ...(mapa && {
      [PEDIR_ZONA]: tool({
        description:
          "Le muestra el plano de la obra a la persona para que marque dónde es. Úsala cuando reporta un problema y no se sabe en qué recinto está, o calzan varios. Después escribe una sola pregunta corta y espera su respuesta.",
        inputSchema: z.strictObject({}),
        execute: async () => ({ mapa: "a la vista", que_sigue: "Pídele en una frase que marque el recinto en el plano. No guardes el hallazgo hasta que responda." }),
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
        solucion: z.string().min(1).max(1000).describe("Qué tiene que hacer la cuadrilla, en orden: proteger, reparar y comprobar. Dos o tres frases, según ver_soluciones"),
        cuadrilla_id: opcional(z.string()).describe("De la misma especialidad que la partida. null solo si no hay ninguna"),
        trabajador_id: opcional(z.string()).describe("De esa cuadrilla y disponible. null solo si no hay nadie"),
      }),
      execute: async (p, { messages }) => {
        // Con el plano a la vista, el lugar lo marca la persona antes de guardar sin ubicar (3.31).
        const sinLugar = p.codigo_recinto === null && marcada === null;
        if (mapa && sinLugar && !zonaPedida && !sinRecintosCargados(messages)) {
          throw new ErrorHerramienta(
            vioResultado(messages, PEDIR_ZONA)
              ? "La persona todavía no marca el recinto. Pregúntale dónde es y espera su respuesta"
              : `Falta el lugar. Usa buscar_recintos si la persona lo dijo, o ${PEDIR_ZONA} para que lo marque en el plano`,
          );
        }
        // Sin mapa (WhatsApp) se pregunta al menos una vez: una foto sola no dice dónde es, y sin recinto no sale en el plano.
        if (!mapa && sinLugar && !preguntado && frases.every((f) => !f.trim()) && !sinRecintosCargados(messages)) {
          throw new ErrorHerramienta("Falta el lugar: la persona solo mandó la foto. No guardes todavía. Pregúntale en qué recinto es y espera su respuesta");
        }
        // Dejar la zona o la partida en null vale después de buscarlas, no en vez de buscarlas.
        const falta = [
          sinLugar && !vioResultado(messages, "buscar_recintos") && "buscar_recintos",
          p.codigo_partida === null && !vioResultado(messages, "buscar_partidas") && "buscar_partidas",
        ].filter(Boolean);
        if (falta.length) throw new ErrorHerramienta(`Usa primero ${falta.join(" y ")}, espera el resultado y después guarda el hallazgo`);

        // Si la última búsqueda encontró uno solo, dejarlo en null es un descuido del modelo, no una decisión (#5).
        const unico = (herramienta: string, lista: string) => {
          const codigos = ultimosCodigos(messages, herramienta, lista);
          return codigos?.length === 1 ? codigos[0] : null;
        };
        const sinUsar = [
          sinLugar && unico("buscar_recintos", "recintos"),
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

        // El modelo olvida la foto y el hallazgo queda sin ella. Se le recuerda una vez: puede que no sea de este problema.
        if (p.foto === null && !recordoFoto && fotos.some((f) => rutaPropia(f) !== null)) {
          recordoFoto = true;
          throw new ErrorHerramienta(
            `En la conversación hay ${fotos.length === 1 ? "una foto" : `${fotos.length} fotos`}. Si muestra este problema, guarda de nuevo con su número en foto (${fotos.map((_, i) => i + 1).join(", ")}). Si ninguna es de este problema, guarda igual con foto en null`,
          );
        }

        const falla = fallaDeSolucion(p.tipo, p.solucion, frases.join(" "));
        if (falla && correcciones < MAX_CORRECCIONES) {
          correcciones++;
          throw new ErrorHerramienta(falla);
        }

        const codigoRecinto = p.codigo_recinto ?? marcada;
        if (codigoRecinto !== null && leerPlano && !(await hayRecinto(codigoRecinto))) await cargarRecintos();

        if (propuestas >= MAX_PROPUESTAS) throw new ErrorHerramienta(`Máximo ${MAX_PROPUESTAS} hallazgos por mensaje`);
        propuestas++; // Antes de esperar a la base, porque el modelo puede llamar varias veces a la vez.
        // Piso de prioridad según el tipo (2.2): un riesgo para las personas nunca queda bajo rojo.
        const revisada = revisarPrioridad(p.tipo, p.prioridad);
        const protegida = conProteccion(p.tipo, revisada.prioridad, sinNormativa(p.solucion.trim()) || p.solucion.trim());
        const { agregado } = protegida;
        // Normativa del tipo (3.5): la cita el código al final, el modelo no la elige.
        const { solucion, citadas } = conNormativa(p.tipo, protegida.solucion);
        const { hallazgo, sigue, perdida } = await correr(async (consultar) => {
          const buscarId = async (tabla: "recinto" | "partida", codigo: string | null) => {
            if (codigo === null) return null;
            const [fila] = await consultar<{ id: string }>(
              `select id from public.${tabla} where empresa_id = $1 and obra_id = $2 and codigo = $3`,
              [...ids, codigo],
            );
            if (!fila) throw new ErrorHerramienta(`No hay ${tabla} con código ${codigo} en esta obra`);
            return fila.id;
          };
          // Si el modelo olvidó el recinto que marcó la persona, va ese. El plano puede tener códigos que la base no.
          const deLaMarca = p.codigo_recinto === null || p.codigo_recinto === marcada ? marcada : null;
          const recinto_id = await buscarId("recinto", p.codigo_recinto ?? deLaMarca).catch((e) => {
            if (deLaMarca === null) throw e;
            return null;
          });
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
              revisada.prioridad, solucion, p.cuadrilla_id, p.trabajador_id,
            ],
          );
          if (!guardado) throw new ErrorHerramienta("La jefa de obra pausó el agente. El hallazgo no se guardó");

          const [fila] = await consultar<{ dato: Hallazgo }>(
            "select dato from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2 and id = $3",
            [...ids, guardado.id],
          );
          return { hallazgo: fila!.dato, sigue: motor ? await queSigue(consultar, ids, revisada.prioridad) : null, perdida: deLaMarca !== null && recinto_id === null };
        }).catch((e) => {
          propuestas--; // No se guardó: puede corregir e intentar de nuevo.
          throw e;
        });
        // La ruta de Storage no sirve como enlace, y la foto ya se ve en el chat.
        alProponer({ ...hallazgo, foto_url: null });
        const { codigo, estado, tipo, prioridad, zona, partida, asignacion_propuesta, foto_url } = hallazgo;
        // Se asigna y se avisa ahora, no cuando termine la respuesta: así cuenta a quién le llegó de verdad.
        const whatsapp = motor ? await avisarNuevo(motor, base, alcance, hallazgo) : null;
        const avisos = [
          revisada.subida && `La prioridad se subió de ${p.prioridad} a ${prioridad} porque "${tipo}" siempre es al menos ${prioridad}`,
          perdida && `El recinto ${marcada} está en el plano, pero no en la lista de recintos de la obra: quedó sin ubicar. Díselo a la persona`,
          agregado && `Se agregó al principio de la solución: "${agregado}"`,
        ].filter(Boolean);
        return {
          codigo, estado, tipo, prioridad, solucion,
          zona: zona?.nombre ?? null,
          partida: partida?.nombre ?? null,
          cuadrilla: asignacion_propuesta?.cuadrilla.nombre ?? null,
          trabajador: asignacion_propuesta?.trabajador?.nombre ?? null,
          con_foto: foto_url !== null,
          plazo: revisada.plazo,
          ...(sigue !== null && { que_sigue: sigue }),
          ...(whatsapp && { whatsapp }),
          normativa: citadas.map((r) => r.norma),
          ...(avisos.length > 0 && { aviso: avisos.join(". ") }),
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

/** La búsqueda ya avisó que la obra no tiene recintos: marcar uno en el plano no serviría. */
const sinRecintosCargados = (mensajes: ModelMessage[]): boolean => JSON.stringify(mensajes.filter((m) => m.role === "tool")).includes(OBRA_SIN.recinto);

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

/** "8", "8 hrs", "18.30", "6 pm" → "08:00", "18:30", "18:00". Lo demás pasa tal cual y lo rechaza el esquema. */
function normalizarHora(v: unknown): unknown {
  if (typeof v !== "string") return v;
  let t = v.trim().toLowerCase().replace(/\s*(hrs?\.?|horas?|h)$/, "").replace(".", ":");
  const pm = /\s*p\.?\s*m\.?$/.test(t);
  t = t.replace(/\s*[ap]\.?\s*m\.?$/, "");
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t);
  if (!m) return t;
  const h = Number(m[1]) + (pm && Number(m[1]) < 12 ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** Cada cuánto, en palabras. */
function repeticion(minutos: number | null): string {
  if (minutos === null) return "una vez";
  if (minutos === 10080) return "cada semana";
  if (minutos % 1440 === 0) return minutos === 1440 ? "todos los días" : `cada ${minutos / 1440} días`;
  if (minutos % 60 === 0) return minutos === 60 ? "cada hora" : `cada ${minutos / 60} horas`;
  return `cada ${minutos} minutos`;
}

/**
 * Qué decirle a quien pidió un WhatsApp, según lo que respondió el puente. Nunca "va en camino" sin saberlo: si no
 * salió, el modelo lo tiene que decir.
 */
function comoSalio(estado: "enviado" | "sin_whatsapp" | "fallido", nombre: string, esCuenta: boolean) {
  if (estado === "enviado") {
    return { estado: "enviado por WhatsApp", que_sigue: "Dile que le llegó el WhatsApp. Si no ha escrito al número en 24 horas, primero le llega un aviso y el mensaje completo cuando lo toque." };
  }
  if (estado === "sin_whatsapp") {
    return {
      estado: "NO SALIÓ: no hay a qué celular mandarlo",
      que_sigue: esCuenta
        ? `Dile que el WhatsApp a ${nombre} NO salió: su cuenta en esta empresa no tiene celular registrado en Ajustes (puede tenerlo en otra cuenta). Que ${nombre} registre su WhatsApp en Ajustes de esta empresa, o que la jefa lo agregue.`
        : `Dile que el WhatsApp a ${nombre} NO salió: su celular no tiene WhatsApp o está mal cargado. Hay que revisarlo en DB, Trabajadores, o avisarle en persona.`,
    };
  }
  return { estado: "NO SALIÓ: WhatsApp falló", que_sigue: `Dile que el WhatsApp a ${nombre} NO salió ahora porque WhatsApp falló, y que lo pida de nuevo en un rato. No digas que lo mandaste.` };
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

/** "h-3", "3" o "H 003" son H-003, como los numera la base (0004). Lo demás se busca tal cual. */
function codigoHallazgo(codigo: string): string {
  const numero = /^\s*h?\s*-?\s*(\d{1,6})\s*$/i.exec(codigo)?.[1];
  return numero ? `H-${numero.padStart(3, "0")}` : codigo.trim().toUpperCase();
}

interface FilaRegistro {
  cuando: string;
  accion: string;
  quien: { tipo: "agente" } | { tipo: "persona"; nombre: string; rol: string };
  que: string;
  por_que: string | null;
}

/** Una acción del registro, corta y con quién la hizo en palabras. */
const lineaRegistro = ({ cuando, accion, quien, que, por_que }: FilaRegistro) => ({
  cuando,
  quien: quien.tipo === "agente" ? "agente" : `${quien.nombre} (${quien.rol})`,
  accion,
  que: que.slice(0, MAX_TEXTO * 2),
  por_que: por_que?.slice(0, MAX_TEXTO * 2) ?? null,
});

/** Lo que se le dice al modelo cuando la obra no tiene nada cargado en esa tabla. */
export const OBRA_SIN = {
  recinto:
    "Esta obra todavía no tiene recintos cargados. No vuelvas a buscar: usa codigo_recinto null y dile a la persona que falta cargar los recintos de la obra.",
  partida: "Esta obra todavía no tiene partidas cargadas. No vuelvas a buscar: usa codigo_partida null.",
  cuadrilla:
    "Esta obra todavía no tiene cuadrillas cargadas. No vuelvas a buscar: deja cuadrilla_id y trabajador_id en null y dile a la persona que la jefa de obra tendrá que asignar a alguien.",
} as const;

function recortar<T>(nombre: string, filas: T[]) {
  return { [nombre]: filas.slice(0, MAX_FILAS), ...(filas.length > MAX_FILAS && { aviso: "Hay más resultados. Afina la búsqueda." }) };
}
