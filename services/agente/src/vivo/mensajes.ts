import type { PersonaRef, Prioridad, RecibidoInterno, Token } from "@trenoma/contracts";
import type { Base } from "../base.ts";
import { decidirEncargo } from "./encargos.ts";
import { entender, revisarFoto, type Intencion } from "./ia.ts";
import { anotar, escribirJefas, leerFilas, LUGAR, normal, soltar, type Contexto, type FilaPersona, type Motor } from "./motor.ts";
import * as textos from "./textos.ts";

/** Lo que llega por WhatsApp para el agente de fondo: trabajadores, que no tienen cuenta, y el visto bueno de la jefa. */

const MAX_FOTO = 3_000_000;
const CODIGO = /\bh[\s-]*0*(\d{1,6})\b/;

const limpio = (texto: string) => normal(texto).replace(/[^a-z0-9ñ\s-]/g, " ").replace(/\s+/g, " ").trim();
const numeroDe = (codigo: string) => Number(codigo.replace(/\D/g, ""));

/** El código que nombra un mensaje ("listo H-014" → 14), o null. */
export function codigoNombrado(texto: string): number | null {
  const m = CODIGO.exec(limpio(texto));
  return m ? Number(m[1]) : null;
}

const FRASES: [RegExp, Intencion][] = [
  [/^(ya )?(llegue|llegando|estoy en (la )?obra|aqui estoy|presente|entrada)\b/, "llegada"],
  [/^((ya )?me (voy|fui|retiro)|salida|chao)\b/, "salida"],
  [/^(3|listo|lista la pega|termine|terminado|ya termine|ya esta|hecho|quedo listo|quedo protegido)$/, "termino"],
  [/^(2|no|no puedo( ahora| hoy)?|no alcanzo)$/, "no_puede"],
  [/^(1|si|ok|oka|okey|dale|voy|ya|ya voy|voy altiro|voy al tiro|bueno|listo voy)$/, "acepta"],
  [/^(lista|mi lista|que tengo|pendientes|mis tareas|tareas)$/, "lista"],
];

/** Lo que se entiende sin preguntarle al modelo. null: no está claro. */
export function leerIntencion(texto: string): Intencion | null {
  const t = limpio(limpio(texto).replace(CODIGO, " "));
  return FRASES.find(([patron]) => patron.test(t))?.[1] ?? null;
}

interface Trabajador extends PersonaRef {
  obra_id: string;
  autonomia: string;
  pausado: boolean;
}

const HORA = "to_char(now() at time zone 'America/Santiago', 'HH24:MI')";

/** Marca la llegada, si no estaba marcada hoy. `por`: quién la marcó a mano, o null si fue el trabajador. */
export async function marcarLlegada({ q, empresa, obra }: Contexto, trabajador_id: string, por: string | null): Promise<boolean> {
  // Lo que quedó abierto de otro día, o en otra obra, se cierra.
  await q(
    `update public.asistencia set salida = least(now(), entrada + interval '12 hours') where empresa_id = $1 and trabajador_id = $2 and salida is null
       and (obra_id <> $3 or id not in (select id from public.en_obra))`,
    [empresa, trabajador_id, obra],
  );
  const [fila] = await q(
    "insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen, registrada_por) values ($1, $2, $3, $4, $5) on conflict do nothing returning id",
    [empresa, obra, trabajador_id, por ? "app" : "whatsapp", por],
  );
  return fila !== undefined;
}

export const marcarSalida = async ({ q, empresa, obra }: Contexto, trabajador_id: string): Promise<boolean> =>
  (await q("update public.asistencia set salida = now() where empresa_id = $1 and obra_id = $2 and trabajador_id = $3 and salida is null returning id", [empresa, obra, trabajador_id])).length > 0;

/** Se fue: lo rojo no puede esperar a mañana, y lo demás queda en su lista. */
export async function alSalir(c: Contexto, t: PersonaRef) {
  const fila = (await leerFilas(c, t.id)).get(t.id) ?? [];
  for (const e of fila.filter((x) => x.prioridad === "rojo")) {
    await soltar(c, e, "no_puede", "Se fue de la obra");
    await anotar(c, "reasigno", `Busca a otra persona para ${e.codigo}`, `${t.nombre} se fue de la obra y es rojo.`, e.hallazgo_id);
  }
  await c.q("update public.encargo set estado = 'en_fila' where empresa_id = $1 and trabajador_id = $2 and estado in ('enviado', 'aceptado')", [c.empresa, t.id]);
}

/** La foto final de un encargo que hay que mirar con el modelo, fuera de la transacción. */
interface PorRevisar {
  encargo_id: string;
  foto: RecibidoInterno["foto"];
}

/** Acepta, no puede o terminó. `por`: quién lo registró en la app, si el trabajador lo dijo en persona. */
export async function responderEncargo(
  c: Contexto,
  e: FilaPersona,
  respuesta: "acepta" | "no_puede" | "termino",
  { texto = null, foto = null, por = null }: { texto?: string | null; foto?: RecibidoInterno["foto"]; por?: string | null },
): Promise<{ decir: string; revisar: PorRevisar | null }> {
  const { q, empresa } = c;
  const registro = por ? `Lo registró ${por}.` : null;
  if (respuesta === "acepta") {
    await q("update public.encargo set estado = 'aceptado', respondido_en = now(), respuesta = $3 where empresa_id = $1 and id = $2", [empresa, e.id, texto]);
    await anotar(c, "respuesta", `${e.nombre} va con ${e.codigo}`, registro, e.hallazgo_id);
    const fin = e.tipo_encargo === "proteger" ? "Cuando quede protegido, responde *3*." : "Cuando termines, responde *3* con una foto de cómo quedó.";
    return { decir: `Gracias, ${e.nombre}. ${fin}`, revisar: null };
  }
  if (respuesta === "no_puede") {
    await soltar(c, e, "no_puede", texto);
    const dicho = texto && leerIntencion(texto) === null ? `Dijo: "${texto.slice(0, 200)}".` : registro;
    await anotar(c, "reasigno", `${e.nombre} no puede con ${e.codigo}: busca a otra persona`, dicho, e.hallazgo_id);
    return { decir: `Gracias por avisar. Le paso ${e.codigo} a otra persona.`, revisar: null };
  }

  await q("update public.encargo set estado = 'terminado', orden = null, respondido_en = coalesce(respondido_en, now()), terminado_en = now() where empresa_id = $1 and id = $2", [empresa, e.id]);
  await anotar(c, "termino", e.tipo_encargo === "proteger" ? `${e.nombre} dejó protegida la zona de ${e.codigo}` : `${e.nombre} terminó ${e.codigo}`, registro, e.hallazgo_id);
  if (e.tipo_encargo === "proteger") {
    await escribirJefas(c, `${e.nombre} dejó protegida la zona de *${textos.titulo(e)}*. La reparación sigue esperando lo que decidas.`, e.id);
    return { decir: "Gracias, quedó anotado que la zona está protegida.", revisar: null };
  }
  if (foto) {
    await q(
      "insert into public.encargo_foto (encargo_id, empresa_id, tipo, datos) values ($1, $2, $3, $4) on conflict (encargo_id) do update set tipo = excluded.tipo, datos = excluded.datos",
      [e.id, empresa, foto.tipo, foto.datos],
    );
  }
  return { decir: `Gracias, ${e.nombre}. Le aviso a la jefa de obra para que cierre ${e.codigo}.`, revisar: { encargo_id: e.id, foto } };
}

/** Mira la foto final y le pide a la jefa que cierre. */
export async function pedirCierre(motor: Motor, empresa: string, obra: string, { encargo_id, foto }: PorRevisar) {
  const leer = (c: Contexto) =>
    c.q<{ codigo: string; tipo: string; lugar: string | null; prioridad: Prioridad; solucion: string; nombre: string }>(
      `select h.codigo, h.tipo, ${LUGAR} as lugar, h.prioridad, h.solucion_propuesta as solucion, t.nombre from public.encargo e
       join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
       join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
       left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
       where e.empresa_id = $1 and e.id = $2 and e.estado = 'terminado' and h.estado <> 'cerrado'`,
      [empresa, encargo_id],
    );
  const [e] = await motor.conObra(empresa, obra, leer);
  if (!e) return;
  const revision = foto ? await revisarFoto(await motor.modeloPara(empresa), e, foto) : null;
  await motor.conObra(empresa, obra, async (c) => {
    if ((await leer(c)).length === 0) return;
    if (revision) await c.q("update public.encargo set revision = $3 where empresa_id = $1 and id = $2", [empresa, encargo_id, revision]);
    await escribirJefas(c, textos.pedirCierre(e, e.nombre, revision, foto !== null), encargo_id);
  });
}

/** Un mensaje de alguien sin cuenta. `respuesta` null: no es un trabajador de una obra que el agente coordine. */
export async function recibirDeTrabajador(motor: Motor, base: Base, { empresa_id, telefono, texto, foto }: RecibidoInterno): Promise<{ respuesta: string | null; despues?: () => Promise<void> }> {
  const { t, fila } = await base.comoAgente(empresa_id, async (q) => {
    const [t] = await q<Trabajador>(
      `select t.id, t.nombre, o.id as obra_id, o.autonomia, o.agente_pausado as pausado from public.trabajador t
       join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
       join public.obra o on o.id = c.obra_id and o.empresa_id = c.empresa_id
       where t.empresa_id = $1 and regexp_replace(t.telefono, '[^0-9]', '', 'g') = $2 and o.autonomia <> 'apagado'
       order by exists (select 1 from public.encargo e where e.trabajador_id = t.id and e.estado in ('en_fila', 'enviado', 'aceptado')) desc, o.agente_pausado, t.id limit 1`,
      [empresa_id, telefono],
    );
    return { t, fila: t ? ((await leerFilas({ q, empresa: empresa_id, obra: t.obra_id }, t.id)).get(t.id) ?? []) : [] };
  });
  if (!t) return { respuesta: null };

  const pendiente = fila.find((e) => e.estado !== "en_fila");
  // Una foto sola, con algo en curso, es "así quedó".
  const intencion = (!texto.trim() ? (foto ? "termino" : "otra") : leerIntencion(texto)) ?? (await entender(await motor.modeloPara(empresa_id), texto, pendiente ? textos.titulo(pendiente) : null));

  let revisar: PorRevisar | null = null;
  const respuesta = await motor.conObra(empresa_id, t.obra_id, async (c) => {
    const guardar = (direccion: "entra" | "sale", dicho: string, encargo: string | null) =>
      c.q("insert into public.mensaje_agente (empresa_id, obra_id, encargo_id, trabajador_id, direccion, texto, estado) values ($1, $2, $3, $4, $5, $6, 'enviado')", [
        empresa_id, t.obra_id, encargo, t.id, direccion, dicho,
      ]);
    // Se lee de nuevo con el candado: mientras tanto pudo cambiar.
    const suya = (await leerFilas(c, t.id)).get(t.id) ?? [];
    const nombrado = codigoNombrado(texto);
    const actual = (nombrado !== null ? suya.find((e) => numeroDe(e.codigo) === nombrado) : undefined) ?? suya.find((e) => e.estado !== "en_fila");
    await guardar("entra", [foto && "📷 Foto", texto.trim().slice(0, 1000)].filter(Boolean).join(" · ") || "(sin texto)", actual?.id ?? null);

    const contestar = async (): Promise<string> => {
      if (intencion === "llegada") {
        const nueva = await marcarLlegada(c, t.id, null);
        const [{ hora }] = (await c.q<{ hora: string }>(`select ${HORA} as hora`)) as [{ hora: string }];
        if (nueva) await anotar(c, "llegada", `${t.nombre} llegó a la obra`);
        if (t.pausado) return `Hola, ${t.nombre}. Marqué tu llegada a las ${hora}. ${textos.EN_PAUSA}`;
        const que = suya.length === 0 ? textos.NADA : "Ahora te mando lo que tienes.";
        return nueva ? `Hola, ${t.nombre}. Marqué tu llegada a las ${hora}. ${que}` : `Ya tenía tu llegada, ${t.nombre}. ${suya.length === 0 ? textos.NADA : textos.lista(suya) || `Tienes ${textos.titulo(suya[0]!)}.`}`;
      }
      if (intencion === "salida") {
        const salio = await marcarSalida(c, t.id);
        if (salio) await anotar(c, "salida", `${t.nombre} se fue de la obra`);
        await alSalir(c, t);
        return `Chao, ${t.nombre}. ${salio ? "Marqué tu salida." : "No tenía tu llegada de hoy."}`;
      }
      if (t.pausado) return textos.EN_PAUSA;
      if (intencion === "lista") return suya.length === 0 ? textos.NADA : textos.lista(suya) || `Tienes solo ${textos.titulo(suya[0]!)}.`;
      if (intencion === "otra") return textos.AYUDA;
      if (!actual) return suya.length === 0 ? textos.NADA : `Todavía no te toca nada. ${textos.lista(suya)}`.trim();

      const pesada = foto !== null && foto.datos.length > MAX_FOTO;
      const fotoPedida = async () =>
        (await c.q<{ ya: boolean }>("select coalesce(respuesta = 'listo', false) as ya from public.encargo where empresa_id = $1 and id = $2", [empresa_id, actual.id]))[0]?.ya ?? false;
      // Ya dijo que terminó y se le pidió la foto: "no" o "no puedo" es que no puede sacarla, no que suelte el trabajo.
      const sinFoto = intencion === "no_puede" && actual.tipo_encargo === "reparar" && actual.estado === "aceptado" && (await fotoPedida());
      const respuesta = sinFoto ? "termino" : intencion;
      if (respuesta === "termino" && actual.tipo_encargo === "reparar" && (!foto || pesada)) {
        // Se le pide la foto una vez. Si insiste, se le cree y decide la jefa.
        if (!sinFoto && !(await fotoPedida())) {
          await c.q("update public.encargo set estado = 'aceptado', respondido_en = coalesce(respondido_en, now()), respuesta = 'listo' where empresa_id = $1 and id = $2", [empresa_id, actual.id]);
          return pesada ? "La foto es muy pesada. Mándala de nuevo como foto, no como archivo." : `¿Me mandas una foto de cómo quedó ${actual.codigo}? Si no puedes sacarla, responde *3* otra vez.`;
        }
      }
      const r = await responderEncargo(c, actual, respuesta, { texto: texto.trim().slice(0, 300) || null, foto: pesada ? null : foto });
      revisar = r.revisar;
      return r.decir;
    };
    const dicho = await contestar();
    await guardar("sale", dicho, actual?.id ?? null);
    return dicho;
  });

  return {
    respuesta,
    despues: async () => {
      // La respuesta sale por WhatsApp antes que lo siguiente que le toque.
      await motor.respiro();
      await motor.revisar(empresa_id, t.obra_id);
      if (revisar) await pedirCierre(motor, empresa_id, t.obra_id, revisar);
      await motor.revisar(empresa_id, t.obra_id);
    },
  };
}

const VISTO = /^(ok|oka|okey|si|dale|apruebo|aprobar|aprobado|cerrar|no|rechazar)(?: h[\s-]*0*(\d{1,6})| 0*(\d{1,6}))?$/;

/** "OK H-014" o "NO H-014". null si el mensaje no es eso, para que siga al chat de siempre. */
export function leerVisto(texto: string): { si: boolean; numero: number | null } | null {
  const m = VISTO.exec(limpio(texto));
  if (!m) return null;
  const numero = m[2] ?? m[3];
  return { si: m[1] !== "no" && m[1] !== "rechazar", numero: numero ? Number(numero) : null };
}

/** El visto bueno de la jefa por WhatsApp. Corre con su propia sesión: la base revisa que pueda. */
export async function responderJefa(motor: Motor, base: Base, token: Token, { texto, en_conversacion }: { texto: string; en_conversacion: boolean }): Promise<string | null> {
  const visto = leerVisto(texto);
  // Un "ok" suelto en medio de una conversación le contesta al chat, no aprueba nada.
  if (!visto || (visto.numero === null && en_conversacion)) return null;

  const todos = await base.comoUsuario(token, (q) =>
    q<{ id: string; obra_id: string; obra: string; codigo: string; estado: "por_aprobar" | "terminado"; nombre: string }>(
      `select e.id, e.obra_id, o.nombre as obra, h.codigo, e.estado, t.nombre from public.encargo e
       join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
       join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
       join public.obra o on o.id = e.obra_id and o.empresa_id = e.empresa_id
       where e.empresa_id = $1 and e.tipo = 'reparar' and o.autonomia <> 'apagado'
         and (e.estado = 'por_aprobar' or (e.estado = 'terminado' and h.estado in ('aprobado', 'modificado')))
       order by h.prioridad, e.creado_en`,
      [token.empresa_id],
    ),
  );
  const son = visto.numero === null ? todos : todos.filter((e) => numeroDe(e.codigo) === visto.numero);
  if (son.length === 0) return visto.numero === null || todos.length === 0 ? null : "Ese código no está esperando tu visto bueno. Revisa la app, en Reportar.";
  const que = (e: (typeof son)[number]) => (e.estado === "por_aprobar" ? `asignar a ${e.nombre}` : `cerrar, lo hizo ${e.nombre}`);
  if (son.length > 1) {
    return visto.numero === null
      ? `¿Cuál? Te esperan:\n${son.map((e) => `${e.codigo}: ${que(e)}`).join("\n")}\nResponde, por ejemplo, *OK ${son[0]!.codigo}*.`
      : `Hay un ${son[0]!.codigo} en más de una obra (${son.map((e) => e.obra).join(", ")}). Decídelo en la app, en Reportar.`;
  }

  const e = son[0]!;
  const accion = e.estado === "por_aprobar" ? (visto.si ? "aprobar" : "deshacer") : visto.si ? "cerrar" : "devolver";
  await decidirEncargo(motor, base, token, e.id, accion === "devolver" ? { accion, motivo: "Revísalo de nuevo, todavía falta." } : { accion });
  return {
    aprobar: `Listo. ${e.codigo} queda con ${e.nombre} y ya le aviso.`,
    deshacer: `Entendido. ${e.codigo} lo decides tú en la app, en Aprobar.`,
    cerrar: `Listo, ${e.codigo} quedó cerrado.`,
    devolver: `Entendido. Le digo a ${e.nombre} que en ${e.codigo} todavía falta.`,
  }[accion];
}
