import type { EntradaAgente, EntradaDecision, EstadoAgente, EstadoHallazgo, Hallazgo, Registro, Token } from "@trenoma/contracts";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorAgente } from "./errores.ts";

/**
 * Lo que hacen las personas en la app: ver hallazgos, decidir y pausar el agente. Aquí no interviene el modelo.
 * La base escribe el registro sola, a nombre de la persona del token.
 */

/** Una obra de otra empresa responde igual que una que no existe. */
export async function exigirObra(consultar: Consultar, { token, obra_id }: Alcance): Promise<{ agente_pausado: boolean }> {
  const [obra] = await consultar<{ agente_pausado: boolean }>(
    "select agente_pausado from public.obra where empresa_id = $1 and id = $2",
    [token.empresa_id, obra_id],
  );
  if (!obra) throw new ErrorAgente("no_existe", "Esa obra no existe");
  return obra;
}

const leer = <T>(base: Base, alcance: Alcance, sql: string): Promise<T[]> =>
  base.comoUsuario(alcance.token, async (consultar) => {
    await exigirObra(consultar, alcance);
    const filas = await consultar<{ dato: T }>(sql, [alcance.token.empresa_id, alcance.obra_id]);
    return filas.map((f) => f.dato);
  });

/** En el orden del día: abiertos primero, luego por prioridad y antigüedad. */
export const listarHallazgos = (base: Base, alcance: Alcance) =>
  leer<Hallazgo>(base, alcance, "select dato from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2 order by orden");

/** Lo más nuevo primero. */
export const listarRegistro = (base: Base, alcance: Alcance) =>
  leer<Registro>(base, alcance, "select dato from public.registro_contrato where empresa_id = $1 and obra_id = $2 order by cuando desc, id");

export const verAgente = (base: Base, alcance: Alcance): Promise<EstadoAgente> =>
  base.comoUsuario(alcance.token, async (consultar) => ({ activo: !(await exigirObra(consultar, alcance)).agente_pausado }));

export const pausarAgente = (base: Base, token: Token, { obra_id, activo, motivo }: EntradaAgente): Promise<EstadoAgente> =>
  base.comoUsuario(token, async (consultar) => {
    const [obra] = await consultar(
      "update public.obra set agente_pausado = not $3::boolean, agente_motivo = $4 where empresa_id = $1 and id = $2 returning id",
      [token.empresa_id, obra_id, activo, motivo ?? null],
    );
    if (!obra) throw new ErrorAgente("no_existe", "Esa obra no existe");
    return { activo };
  });

/** Desde qué estados se puede tomar cada decisión. */
const DESDE: Record<EntradaDecision["accion"], EstadoHallazgo[]> = {
  aprobar: ["propuesto"],
  cambiar: ["propuesto"],
  rechazar: ["propuesto"],
  cerrar: ["aprobado", "modificado"],
};

interface Fila {
  obra_id: string;
  codigo: string;
  estado: EstadoHallazgo;
  cuadrilla_propuesta_id: string | null;
  trabajador_propuesto_id: string | null;
}

export const decidir = (base: Base, token: Token, id: string, decision: EntradaDecision): Promise<Hallazgo> =>
  base.comoUsuario(token, async (consultar) => {
    const ids = [token.empresa_id, id];
    // `for update`: si dos personas deciden a la vez, la segunda ve lo que hizo la primera.
    const [h] = await consultar<Fila>(
      `select obra_id, codigo, estado, cuadrilla_propuesta_id, trabajador_propuesto_id
       from public.hallazgo where empresa_id = $1 and id = $2 for update`,
      ids,
    );
    if (!h) throw new ErrorAgente("no_existe", "Ese hallazgo no existe");
    if (!DESDE[decision.accion].includes(h.estado)) {
      const aviso = h.estado === "propuesto" ? "todavía no está aprobado" : `ya está ${h.estado}`;
      throw new ErrorAgente("estado_invalido", `No se puede ${decision.accion} ${h.codigo}: ${aviso}`);
    }

    switch (decision.accion) {
      case "aprobar":
        if (h.cuadrilla_propuesta_id === null) {
          throw new ErrorAgente("estado_invalido", `${h.codigo} no trae cuadrilla propuesta. Usa Cambiar para asignar una`);
        }
        // La base copia la asignación propuesta.
        await consultar("update public.hallazgo set estado = 'aprobado' where empresa_id = $1 and id = $2", ids);
        break;
      case "cambiar": {
        const cuadrilla = decision.asignacion?.cuadrilla_id ?? h.cuadrilla_propuesta_id;
        const trabajador = decision.asignacion ? decision.asignacion.trabajador_id : h.trabajador_propuesto_id;
        if (cuadrilla === null) throw new ErrorAgente("entrada_invalida", "Falta elegir la cuadrilla");
        if (decision.asignacion) {
          const asignada = await leerAsignacion(consultar, [token.empresa_id, h.obra_id], cuadrilla, trabajador);
          if (!asignada) throw new ErrorAgente("entrada_invalida", "Esa cuadrilla no es de esta obra");
          if (trabajador !== null && asignada.disponible === null) {
            throw new ErrorAgente("entrada_invalida", "Ese trabajador no es de esa cuadrilla");
          }
        }
        await consultar(
          `update public.hallazgo set estado = 'modificado', motivo_decision = $3, cuadrilla_id = $4, trabajador_id = $5,
             prioridad = coalesce($6::public.prioridad, prioridad)
           where empresa_id = $1 and id = $2`,
          [...ids, decision.motivo, cuadrilla, trabajador, decision.prioridad ?? null],
        );
        break;
      }
      case "rechazar":
        await consultar(
          "update public.hallazgo set estado = 'rechazado', motivo_decision = $3 where empresa_id = $1 and id = $2",
          [...ids, decision.motivo],
        );
        break;
      case "cerrar":
        await consultar("update public.hallazgo set estado = 'cerrado' where empresa_id = $1 and id = $2", ids);
    }

    const [fila] = await consultar<{ dato: Hallazgo }>(
      "select dato from public.hallazgo_contrato where empresa_id = $1 and id = $2",
      ids,
    );
    return fila!.dato;
  });

/** La cuadrilla, si es de esta obra. `disponible` es null si el trabajador no es de ella o no se pidió. */
export async function leerAsignacion(consultar: Consultar, ids: string[], cuadrilla_id: string, trabajador_id: string | null) {
  const [fila] = await consultar<{ especialidad: string; disponible: boolean | null }>(
    `select c.especialidad, t.disponible from public.cuadrilla c
     left join public.trabajador t on t.empresa_id = c.empresa_id and t.cuadrilla_id = c.id and t.id = $4
     where c.empresa_id = $1 and c.obra_id = $2 and c.id = $3`,
    [...ids, cuadrilla_id, trabajador_id],
  );
  return fila;
}
