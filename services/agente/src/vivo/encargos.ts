import type { Encargo, EntradaAsistencia, EntradaAutonomia, EntradaEncargo, Listo, MensajeAgente, PasoAgente, PersonaEnObra, PersonaRef, Token, VistaAgente } from "@trenoma/contracts";
import type { Alcance, Base } from "../base.ts";
import { ErrorAgente } from "../errores.ts";
import { exigirObra } from "../hallazgos.ts";
import { alSalir, marcarLlegada, marcarSalida, pedirCierre, responderEncargo } from "./mensajes.ts";
import { anotar, escribir, leerFilas, LUGAR, type Motor } from "./motor.ts";
import * as textos from "./textos.ts";

/** Lo que hacen las personas desde el panel del agente (Reportar). Todo corre con los permisos de quien lo pide. */

const LISTO: Listo = { ok: true };
const persona = "json_build_object('id', t.id, 'nombre', t.nombre)";

export const verVivo = (base: Base, { token, obra_id }: Alcance): Promise<VistaAgente> =>
  base.comoUsuario(token, async (q) => {
    await exigirObra(q, { token, obra_id });
    const ids = [token.empresa_id, obra_id];
    const datos = async <T>(sql: string) => (await q<{ dato: T }>(sql, ids)).map((f) => f.dato);

    const [obra] = await q<{ activo: boolean; autonomia: VistaAgente["autonomia"]; autonomia_por: PersonaRef | null }>(
      `select not o.agente_pausado as activo, o.autonomia,
              case when u.id is not null then json_build_object('id', u.id, 'nombre', u.nombre) end as autonomia_por
       from public.obra o left join public.usuario u on u.id = o.autonomia_por and u.empresa_id = o.empresa_id
       where o.empresa_id = $1 and o.id = $2`,
      ids,
    );
    const personas = await datos<PersonaEnObra>(
      `select json_build_object('trabajador', ${persona}, 'cuadrilla', c.nombre, 'especialidad', c.especialidad, 'disponible', t.disponible,
                'con_celular', t.telefono is not null, 'llego_en', a.entrada) as dato
       from public.trabajador t
       join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
       left join public.en_obra a on a.trabajador_id = t.id and a.obra_id = c.obra_id
       where t.empresa_id = $1 and c.obra_id = $2 order by a.entrada is null, t.nombre`,
    );
    const encargos = await datos<Encargo>(
      `select json_build_object(
                'id', e.id,
                'hallazgo', json_build_object('id', h.id, 'codigo', h.codigo, 'tipo', h.tipo, 'prioridad', h.prioridad,
                                              'lugar', ${LUGAR}, 'vence_en', app.vence_en(h.prioridad, h.creado_en)),
                'trabajador', ${persona}, 'tipo', e.tipo, 'estado', e.estado, 'orden', e.orden, 'motivo', e.motivo, 'candidatos', e.candidatos,
                'respuesta', nullif(e.respuesta, 'listo'), 'revision', e.revision,
                'con_foto', exists (select 1 from public.encargo_foto f where f.encargo_id = e.id),
                'autonomo', h.asignado_por_agente and e.estado in ('en_fila', 'enviado', 'aceptado'),
                'creado_en', e.creado_en) as dato
       from public.encargo e
       join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
       join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
       left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
       where e.empresa_id = $1 and e.obra_id = $2
         and (e.estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado') or (e.estado = 'terminado' and h.estado <> 'cerrado') or e.creado_en > now() - interval '1 day')
       order by h.prioridad, e.orden nulls last, e.creado_en desc limit 200`,
    );
    const pasos = await datos<PasoAgente>(
      `select json_build_object('id', p.id, 'clase', p.clase, 'codigo', h.codigo, 'que', p.que, 'por_que', p.por_que, 'cuando', p.cuando) as dato
       from public.paso_agente p left join public.hallazgo h on h.id = p.hallazgo_id and h.empresa_id = p.empresa_id
       where p.empresa_id = $1 and p.obra_id = $2 order by p.cuando desc limit 60`,
    );
    const mensajes = await datos<MensajeAgente>(
      `select json_build_object('id', m.id, 'con', json_build_object('id', coalesce(t.id, u.id), 'nombre', coalesce(t.nombre, u.nombre)),
                'direccion', m.direccion, 'texto', m.texto, 'estado', m.estado, 'cuando', m.creado_en) as dato
       from public.mensaje_agente m
       left join public.trabajador t on t.id = m.trabajador_id and t.empresa_id = m.empresa_id
       left join public.usuario u on u.id = m.usuario_id and u.empresa_id = m.empresa_id
       where m.empresa_id = $1 and m.obra_id = $2 and coalesce(t.id, u.id) is not null order by m.creado_en desc limit 60`,
    );
    return { ...obra!, personas, encargos, pasos, mensajes };
  });

export async function cambiarAutonomia(motor: Motor, base: Base, token: Token, { obra_id, autonomia }: EntradaAutonomia): Promise<Listo> {
  const filas = await base.comoUsuario(token, (q) => q("update public.obra set autonomia = $3 where empresa_id = $1 and id = $2 returning id", [token.empresa_id, obra_id, autonomia]));
  if (filas.length === 0) throw new ErrorAgente("no_existe", "Esa obra no existe");
  motor.despertar(token.empresa_id, obra_id);
  return LISTO;
}

export async function marcarAsistencia(motor: Motor, base: Base, token: Token, entrada: EntradaAsistencia): Promise<Listo> {
  await marcar(motor, base, token, entrada);
  return LISTO;
}

/** Marca la llegada o la salida a nombre de quien la registra. `como` completa el porqué: "con su credencial". */
export async function marcar(motor: Motor, base: Base, token: Token, { obra_id, trabajador_id, presente }: EntradaAsistencia, como = "") {
  const { t, cambio, cuando } = await base.comoUsuario(token, async (q) => {
    const [t] = await q<PersonaRef & { cuadrilla: string }>(
      `select t.id, t.nombre, c.nombre as cuadrilla from public.trabajador t join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
       where t.empresa_id = $1 and c.obra_id = $2 and t.id = $3`,
      [token.empresa_id, obra_id, trabajador_id],
    );
    if (!t) throw new ErrorAgente("no_existe", "Esa persona no está en esta obra");
    const c = { q, empresa: token.empresa_id, obra: obra_id };
    const cambio = presente ? await marcarLlegada(c, t.id, token.sub) : await marcarSalida(c, t.id);
    const [fila] = await q<{ cuando: string }>(
      `select to_json(coalesce((select ${presente ? "entrada" : "salida"} from public.asistencia
                               where empresa_id = $1 and trabajador_id = $2 order by entrada desc limit 1), now())) as cuando`,
      [token.empresa_id, t.id],
    );
    return { t, cambio, cuando: fila!.cuando };
  });
  if (cambio) {
    await motor.conObra(token.empresa_id, obra_id, async (c) => {
      await anotar(c, presente ? "llegada" : "salida", `${t.nombre} ${presente ? "llegó a" : "se fue de"} la obra`, `Lo marcó ${token.nombre}${como && ` ${como}`}.`);
      if (!presente) await alSalir(c, t);
    });
    motor.despertar(token.empresa_id, obra_id);
  }
  return { trabajador: { id: t.id, nombre: t.nombre }, cuadrilla: t.cuadrilla, cambio, cuando };
}

interface Fila {
  obra_id: string;
  tipo: "proteger" | "reparar";
  estado: Encargo["estado"];
  cuadrilla_id: string;
  trabajador_id: string;
  nombre: string;
  motivo: string;
  hallazgo_id: string;
  codigo: string;
  h_estado: string;
  como_se_propuso: boolean;
}

export async function decidirEncargo(motor: Motor, base: Base, token: Token, id: string, entrada: EntradaEncargo): Promise<Listo> {
  const e = await base.comoUsuario(token, async (q) => {
    const [e] = await q<Fila>(
      `select e.obra_id, e.tipo, e.estado, e.cuadrilla_id, e.trabajador_id, t.nombre, e.motivo, h.id as hallazgo_id, h.codigo, h.estado as h_estado,
              h.cuadrilla_propuesta_id is not distinct from e.cuadrilla_id and h.trabajador_propuesto_id is not distinct from e.trabajador_id as como_se_propuso
       from public.encargo e
       join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
       join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
       where e.empresa_id = $1 and e.id = $2 for update of h, e`,
      [token.empresa_id, id],
    );
    if (!e) throw new ErrorAgente("no_existe", "Ese encargo no existe");
    const exigir = (bien: boolean, porque: string) => {
      if (!bien) throw new ErrorAgente("estado_invalido", `${e.codigo}: ${porque}`);
    };
    const ids = [token.empresa_id, e.hallazgo_id];
    const ponerEncargo = (estado: string) => q("update public.encargo set estado = $3, orden = null where empresa_id = $1 and id = $2", [token.empresa_id, id, estado]);

    switch (entrada.accion) {
      case "aprobar":
        exigir(e.estado === "por_aprobar", "ya no espera tu aprobación");
        if (e.h_estado === "propuesto" && e.como_se_propuso) await q("update public.hallazgo set estado = 'aprobado' where empresa_id = $1 and id = $2", ids);
        else {
          await q("update public.hallazgo set estado = $3::public.estado_hallazgo, cuadrilla_id = $4, trabajador_id = $5, motivo_decision = $6 where empresa_id = $1 and id = $2", [
            ...ids, e.h_estado === "propuesto" ? "modificado" : e.h_estado, e.cuadrilla_id, e.trabajador_id, `Lo eligió el agente y lo aprobó la jefa de obra. ${e.motivo}`,
          ]);
        }
        await ponerEncargo("en_fila");
        break;
      case "deshacer":
        exigir(e.tipo === "reparar" && ["por_aprobar", "en_fila", "enviado", "aceptado"].includes(e.estado), "ya no se puede deshacer");
        // La base marca el hallazgo como manual. Lo demás (avisarle a la persona) lo hace el motor.
        await q(`update public.hallazgo set ${e.h_estado === "propuesto" ? "manual = true" : "estado = 'propuesto'"} where empresa_id = $1 and id = $2`, ids);
        break;
      case "cerrar":
        exigir(e.tipo === "reparar" && ["aprobado", "modificado"].includes(e.h_estado), "todavía no se puede cerrar");
        await q("update public.hallazgo set estado = 'cerrado' where empresa_id = $1 and id = $2", ids);
        break;
      case "devolver":
        exigir(e.tipo === "reparar" && e.estado === "terminado" && e.h_estado !== "cerrado", "no está esperando que lo cierres");
        await ponerEncargo("en_fila");
        await q("update public.encargo set respuesta = null, revision = null, terminado_en = null where empresa_id = $1 and id = $2", [token.empresa_id, id]);
        break;
      case "responder":
        exigir(["en_fila", "enviado", "aceptado"].includes(e.estado), "ya no está en la fila de esa persona");
    }
    return e;
  });

  const { empresa_id } = token;
  if (entrada.accion === "devolver") {
    await motor.conObra(empresa_id, e.obra_id, async (c) => {
      await escribir(c, { trabajador_id: e.trabajador_id }, textos.devuelto(e.nombre, e.codigo, entrada.motivo), id);
      await anotar(c, "respuesta", `La jefa de obra devolvió ${e.codigo} a ${e.nombre}`, entrada.motivo, e.hallazgo_id);
    });
  }
  if (entrada.accion === "responder") {
    const revisar = await motor.conObra(empresa_id, e.obra_id, async (c) => {
      const suyo = (await leerFilas(c, e.trabajador_id)).get(e.trabajador_id)?.find((x) => x.id === id);
      if (!suyo) throw new ErrorAgente("estado_invalido", `${e.codigo}: cambió mientras lo veías. Recarga`);
      return (await responderEncargo(c, suyo, entrada.respuesta, { texto: entrada.motivo || null, por: token.nombre })).revisar;
    });
    if (revisar) void pedirCierre(motor, empresa_id, e.obra_id, revisar).catch((err) => console.error("[vivo] no se pudo pedir el cierre:", err));
  }
  motor.despertar(empresa_id, e.obra_id);
  return LISTO;
}

export const fotoDeEncargo = (base: Base, token: Token, id: string): Promise<{ tipo: string; datos: string }> =>
  base.comoUsuario(token, async (q) => {
    const [foto] = await q<{ tipo: string; datos: string }>("select tipo, datos from public.encargo_foto where empresa_id = $1 and encargo_id = $2", [token.empresa_id, id]);
    if (!foto) throw new ErrorAgente("no_existe", "Ese encargo no tiene foto");
    return foto;
  });
