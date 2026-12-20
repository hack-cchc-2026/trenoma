import type { Autonomia, EstadoHallazgo, Prioridad } from "@trenoma/contracts";
import type { Alcance, Base, Consultar } from "../base.ts";
import { ErrorHerramienta } from "../errores.ts";
import { anotar, escribir, leerFilas, LUGAR, type FilaPersona, type Motor } from "./motor.ts";
import * as textos from "./textos.ts";

/**
 * Lo que el agente del chat sabe y puede pedirle al de fondo. No decide nada nuevo: quién, en qué orden y si parte solo
 * o espera a la jefa lo siguen resolviendo el motor, la autonomía de la obra y la base.
 */

/** Entre un aviso y otro por el mismo trabajo, aunque lo pidan varias veces. */
const ENTRE_AVISOS_MIN = 10;

const COMO_TRABAJA: Record<Autonomia, string> = {
  apagado: "Solo propone: no asigna ni le escribe a nadie. La jefa de obra lo cambia en la app, en Reportar.",
  aprobacion: "Pregunta todo: elige a la persona y le pide el visto bueno a la jefa de obra. Cuando ella aprueba, le avisa a la persona por WhatsApp.",
  por_color:
    "Según el color: lo amarillo y verde lo asigna y lo avisa por WhatsApp sin esperar. En rojo le pide a alguien que proteja la zona, y la reparación parte cuando aprueba la jefa de obra.",
};

async function leerModo(q: Consultar, ids: string[]): Promise<{ autonomia: Autonomia; pausado: boolean }> {
  const [obra] = await q<{ autonomia: Autonomia; pausado: boolean }>("select autonomia, agente_pausado as pausado from public.obra where empresa_id = $1 and id = $2", ids);
  if (!obra) throw new ErrorHerramienta("No se encontró la obra");
  return obra;
}

/** Qué pasa con un hallazgo recién propuesto, para que el agente lo cuente sin adivinar. */
export async function queSigue(q: Consultar, ids: string[], prioridad: Prioridad): Promise<string> {
  const { autonomia } = await leerModo(q, ids);
  if (autonomia === "apagado") return "Espera a la jefa de obra. En esta obra el agente no le avisa a nadie por su cuenta";
  if (autonomia === "aprobacion") return "Ahora el agente elige a la persona y le pide el visto bueno a la jefa de obra. Cuando ella aprueba, le avisa por WhatsApp";
  return prioridad === "rojo"
    ? "Si hay alguien en la obra, ahora el agente le pide por WhatsApp que proteja la zona. La reparación espera el visto bueno de la jefa de obra"
    : "Ahora el agente le asigna el trabajo a la persona más indicada y le avisa por WhatsApp, sin esperar a la jefa de obra. Puede no ser la misma que se propuso";
}

const NO_LE_LLEGO = "todavía no sabe: el WhatsApp no le llegó. Hay que avisarle en persona";

const EN_QUE: Record<FilaPersona["estado"], string> = { en_fila: "en su lista", enviado: "se le pidió y no ha respondido", aceptado: "lo está haciendo" };

/** La lista de cada persona, en el orden en que le toca, y lo que está detenido. `calza` filtra por persona o código. */
export async function verTrabajos(q: Consultar, { token, obra_id }: Alcance, calza: (texto: string) => boolean = () => true) {
  const ids = [token.empresa_id, obra_id];
  const { autonomia, pausado } = await leerModo(q, ids);
  const filas = await leerFilas({ q, empresa: token.empresa_id, obra: obra_id });
  // Cómo le fue al último mensaje de cada uno: sin celular o sin WhatsApp hay que avisarle en persona.
  const avisos = new Map(
    (
      await q<{ trabajador_id: string; con_celular: boolean; estado: string | null }>(
        `select t.id as trabajador_id, t.telefono is not null as con_celular,
                (select m.estado from public.mensaje_agente m where m.empresa_id = t.empresa_id and m.obra_id = $2 and m.trabajador_id = t.id and m.direccion = 'sale'
                 order by m.creado_en desc limit 1) as estado
         from public.trabajador t where t.empresa_id = $1`,
        ids,
      )
    ).map((t) => [t.trabajador_id, t]),
  );
  const aviso = (p: FilaPersona) => {
    const t = avisos.get(p.trabajador_id);
    if (!t?.con_celular) return "no tiene celular cargado: hay que avisarle en persona";
    if (t.estado === "sin_whatsapp" || t.estado === "fallido") return NO_LE_LLEGO;
    if (t.estado === "pendiente") return "el mensaje está por salir";
    return t.estado === "enviado" ? "se le mandó por WhatsApp" : "todavía no se le escribe";
  };
  const personas = [...filas.values()]
    .map((fila) => ({ fila, dicho: aviso(fila[0]!) }))
    .map(({ fila, dicho }) => ({
      nombre: fila[0]!.nombre,
      en_obra: fila[0]!.en_obra,
      aviso: dicho,
      lista: fila.map((e, i) => ({
        orden: i + 1, codigo: e.codigo, tipo: e.tipo, lugar: e.lugar, prioridad: e.prioridad,
        que: e.tipo_encargo === "proteger" ? "proteger la zona" : "reparar",
        // Sin esto decía a la vez que se le pidió y que no le llegó.
        estado: e.estado === "enviado" && dicho === NO_LE_LLEGO ? "falta avisarle" : EN_QUE[e.estado], vence_en: e.vence_en,
      })),
    }))
    .filter((p) => calza(`${p.nombre} ${p.lista.map((e) => e.codigo).join(" ")}`))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const detenidos = await q<{ codigo: string; tipo: string; lugar: string | null; prioridad: Prioridad; h_estado: EstadoHallazgo; manual: boolean; estado: string | null; nombre: string | null }>(
    `select h.codigo, h.tipo, ${LUGAR} as lugar, h.prioridad, h.estado as h_estado, h.manual, e.estado, t.nombre
     from public.hallazgo h
     left join public.encargo e on e.hallazgo_id = h.id and e.empresa_id = h.empresa_id and e.tipo = 'reparar'
       and e.estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado', 'terminado')
     left join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     where h.empresa_id = $1 and h.obra_id = $2 and h.estado in ('propuesto', 'aprobado', 'modificado')
       and (e.id is null or e.estado in ('por_aprobar', 'terminado'))
     order by h.prioridad, h.creado_en`,
    ids,
  );
  const suyos = detenidos.filter((d) => calza(`${d.nombre ?? ""} ${d.codigo}`));
  const corto = ({ codigo, tipo, lugar, prioridad }: (typeof detenidos)[number]) => ({ codigo, tipo, lugar, prioridad });
  const esperan = suyos
    .filter((d) => d.estado !== null)
    .map((d) => ({
      ...corto(d),
      persona: d.nombre,
      falta: d.estado === "por_aprobar" ? `que la jefa de obra apruebe: por WhatsApp responde "OK ${d.codigo}", o en la app` : `que la jefa de obra lo cierre, ya está terminado: por WhatsApp responde "OK ${d.codigo}", o en la app`,
    }));
  const sin = suyos
    .filter((d) => d.estado === null)
    .map((d) => ({ ...corto(d), falta: d.manual || autonomia === "apagado" ? "que la jefa de obra decida en la app, en Aprobar" : "encontrar a quién encargárselo" }));
  const MAX = 25;
  return {
    como_trabaja: pausado ? "En pausa: la jefa de obra detuvo al agente." : COMO_TRABAJA[autonomia],
    orden: "Cada lista va en el orden en que le toca: proteger, rojo, lo que ya empezó, y después por color, plazo y piso.",
    personas: personas.slice(0, MAX),
    esperan_a_la_jefa: esperan.slice(0, MAX),
    sin_persona: sin.slice(0, MAX),
    ...([personas, esperan, sin].some((l) => l.length > MAX) && { aviso: "Hay más. Afina con un nombre o un código." }),
  };
}

/** Cuánto se espera al agente de fondo al guardar. Si demora más, sigue solo y se dice que todavía no se sabe. */
const ESPERA_AVISO_MS = 20_000;

/** A quién le salió un WhatsApp desde `desde`. Con `codigo`, solo los de ese hallazgo. */
async function leerEnviados(q: Consultar, ids: string[], desde: string, codigo: string | null) {
  const filas = await q<{ nombre: string; estado: string }>(
    `select coalesce(t.nombre, u.nombre || ' (jefa de obra)') as nombre, m.estado
     from public.mensaje_agente m
     left join public.trabajador t on t.id = m.trabajador_id and t.empresa_id = m.empresa_id
     left join public.usuario u on u.id = m.usuario_id and u.empresa_id = m.empresa_id
     where m.empresa_id = $1 and m.obra_id = $2 and m.direccion = 'sale' and m.creado_en >= $3::timestamptz
       and ($4::text is null or position($4 in m.texto) > 0) order by m.creado_en`,
    [...ids, desde, codigo],
  );
  const de = (...estados: string[]) => [...new Set(filas.filter((f) => f.nombre && estados.includes(f.estado)).map((f) => f.nombre))];
  return { enviados: de("enviado"), sin_llegar: de("sin_whatsapp", "fallido"), por_salir: de("pendiente") };
}

/**
 * Recién guardado: el agente de fondo asigna y escribe ahora, y se devuelve a quién le salió de verdad. Así reportar y
 * avisar pasa con un solo mensaje, y quien reportó sabe cómo quedó. Nunca lanza: el hallazgo ya está guardado.
 */
export async function avisarNuevo(motor: Motor, base: Base, { token, obra_id }: Alcance, { codigo, creado_en }: { codigo: string; creado_en: string }) {
  const ids = [token.empresa_id, obra_id];
  let reloj: NodeJS.Timeout | undefined;
  try {
    await Promise.race([motor.revisar(token.empresa_id, obra_id), new Promise((listo) => (reloj = setTimeout(listo, ESPERA_AVISO_MS)))]);
    return await base.comoUsuario(token, async (q) => {
      await q("set transaction read only");
      const w = await leerEnviados(q, ids, creado_en, codigo);
      return { ...w, ...(w.enviados.length === 0 && { aviso: "No salió ningún WhatsApp por este hallazgo. No digas que se le avisó a alguien" }) };
    });
  } catch (e) {
    console.error("[vivo] no se supo a quién se avisó:", e);
    return { enviados: [], sin_llegar: [], por_salir: [], aviso: "No se sabe si salió algún WhatsApp. No digas que se le avisó a alguien" };
  } finally {
    clearTimeout(reloj);
  }
}

/** Hace correr al agente de fondo ahora y, si se nombra un hallazgo, le insiste a quien lo tiene. Devuelve qué hizo. */
export async function avisarTrabajos(motor: Motor, base: Base, alcance: Alcance, codigo: string | null) {
  const { token, obra_id } = alcance;
  const ids = [token.empresa_id, obra_id];
  const antes = await base.comoUsuario(token, async (q) => {
    const { autonomia, pausado } = await leerModo(q, ids);
    if (pausado) throw new ErrorHerramienta("La jefa de obra pausó el agente: no se le avisó a nadie");
    if (autonomia === "apagado") throw new ErrorHerramienta(`No se le avisó a nadie. El agente está en "Solo propone" en esta obra: la jefa de obra lo cambia en la app, en Reportar`);
    if (codigo !== null) {
      const [h] = await q<{ estado: EstadoHallazgo }>("select estado from public.hallazgo where empresa_id = $1 and obra_id = $2 and codigo = $3", [...ids, codigo]);
      if (!h) throw new ErrorHerramienta(`No hay hallazgo ${codigo} en esta obra. Búscalo con ver_hallazgos`);
      if (h.estado === "cerrado" || h.estado === "rechazado") throw new ErrorHerramienta(`${codigo} ya está ${h.estado}: no hay nada que avisar`);
    }
    const [{ hora }] = (await q<{ hora: string }>("select clock_timestamp()::text as hora")) as [{ hora: string }];
    return hora;
  });

  await motor.revisar(...(ids as [string, string]));
  let detalle: string | null = null;
  /** Ya se le escribió hace poco por lo mismo: no se repite, pero está avisada. */
  let yaSabe: string | null = null;
  if (codigo !== null) {
    detalle = await motor.conObra(token.empresa_id, obra_id, async (c) => {
      const e = [...(await leerFilas(c)).values()].flat().find((x) => x.codigo === codigo);
      if (!e) return null; // Espera a la jefa o no tiene a nadie: lo dice `verTrabajos`.
      if (e.estado === "en_fila") return e.en_obra ? `${e.nombre} lo tiene en su lista, pero antes le toca otra cosa` : `${e.nombre} no ha marcado llegada: lo recibe al llegar a la obra`;
      const [ultimo] = await c.q<{ estado: string }>(
        `select estado from public.mensaje_agente where empresa_id = $1 and encargo_id = $2 and trabajador_id = $3 and direccion = 'sale'
           and creado_en > now() - make_interval(mins => ${ENTRE_AVISOS_MIN}) order by creado_en desc limit 1`,
        [c.empresa, e.id, e.trabajador_id],
      );
      if (ultimo?.estado === "enviado") yaSabe = e.nombre;
      if (ultimo) return ultimo.estado === "enviado" ? `A ${e.nombre} ya se le escribió hace menos de ${ENTRE_AVISOS_MIN} minutos` : `A ${e.nombre} no le llegó el mensaje: hay que avisarle en persona`;
      if (e.estado === "enviado") await c.q("update public.encargo set recordado_en = now() where empresa_id = $1 and id = $2", [c.empresa, e.id]);
      await escribir(c, { trabajador_id: e.trabajador_id }, e.estado === "enviado" ? textos.recordar(e.nombre, e) : textos.comoVas(e.nombre, e), e.id);
      await anotar(c, "recordo", `Le insistió a ${e.nombre} por ${e.codigo}`, `Lo pidió ${token.nombre}.`, e.hallazgo_id);
      return null;
    });
    await motor.revisar(...(ids as [string, string]));
  }

  return base.comoUsuario(token, async (q) => {
    await q("set transaction read only");
    const hizo = await q<{ que: string; por_que: string | null }>(
      `select p.que, p.por_que from public.paso_agente p left join public.hallazgo h on h.id = p.hallazgo_id and h.empresa_id = p.empresa_id
       where p.empresa_id = $1 and p.obra_id = $2 and p.cuando >= $3::timestamptz and ($4::text is null or h.codigo = $4) order by p.cuando limit 20`,
      [...ids, antes, codigo],
    );
    // El paso se anota antes de mandar: si el mensaje no salió, el agente no puede contar que avisó.
    const sinLlegar = await q<{ nombre: string }>(
      `select distinct t.nombre from public.mensaje_agente m join public.trabajador t on t.id = m.trabajador_id and t.empresa_id = m.empresa_id
       where m.empresa_id = $1 and m.obra_id = $2 and m.direccion = 'sale' and m.creado_en >= $3::timestamptz and m.estado in ('sin_whatsapp', 'fallido') order by 1`,
      [...ids, antes],
    );
    const { enviados } = await leerEnviados(q, ids, antes, null);
    const [{ abiertos }] = (await q<{ abiertos: number }>(
      "select count(*)::int as abiertos from public.hallazgo where empresa_id = $1 and obra_id = $2 and estado in ('propuesto', 'aprobado', 'modificado')",
      ids,
    )) as [{ abiertos: number }];
    return {
      whatsapp: {
        enviados,
        ...(yaSabe !== null && { ya_sabian: [yaSabe] }),
        ...(enviados.length === 0 && { aviso: "Ahora no salió ningún WhatsApp. No digas que le avisaste a alguien" }),
      },
      ...(sinLlegar.length > 0 && { no_le_llego: `${sinLlegar.map((t) => t.nombre).join(", ")}: se intentó, pero el WhatsApp no salió. No digas que se le avisó. Hay que avisarle en persona` }),
      hizo_ahora:
        hizo.length > 0
          ? hizo
          : abiertos === 0
            ? "Nada: en esta obra no hay ningún trabajo abierto, así que no hay de qué avisar. Dilo así y no nombres trabajos"
            : "Nada nuevo: lo que se podía asignar y avisar ya estaba hecho",
      ...(detalle !== null && { detalle }),
      ...(await verTrabajos(q, alcance, codigo === null ? undefined : (texto) => texto.split(" ").includes(codigo))),
    };
  });
}
