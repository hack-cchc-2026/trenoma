import type { Token } from "@trenoma/contracts";
import postgres from "postgres";

export type Consultar = <Fila>(sql: string, valores?: (string | number | boolean | null)[]) => Promise<Fila[]>;

/** Quién pide y en qué obra. Sale del token y de la ruta, nunca del modelo. */
export interface Alcance {
  token: Token;
  obra_id: string;
}

/** A nombre de quién queda en el registro de acciones. Los permisos son siempre los de la persona. */
export type Actor = "persona" | "agente";

export interface Base {
  /** Corre `hacer` en una transacción con los permisos del usuario: la base filtra por su empresa. */
  comoUsuario<T>(token: Token, hacer: (consultar: Consultar) => Promise<T>, actor?: Actor): Promise<T>;
  /**
   * Corre como el agente de fondo (0010): no es ninguna persona, no tiene rol y la base le deja hacer solo lo suyo.
   * Con `null` no ve ninguna empresa: sirve únicamente para preguntar qué obras revisar.
   */
  comoAgente<T>(empresa_id: string | null, hacer: (consultar: Consultar) => Promise<T>): Promise<T>;
}

export const claimsAgente = (empresa_id: string | null): string =>
  JSON.stringify({ role: "authenticated", actor: "agente", ...(empresa_id !== null && { app_metadata: { empresa_id } }) });

/** Lo que leen las reglas RLS, con la forma del token de Supabase. */
export function claims({ sub, empresa_id, rol, nombre }: Token, actor: Actor = "persona"): string {
  return JSON.stringify({ sub, role: "authenticated", ...(actor === "agente" && { actor }), app_metadata: { empresa_id, rol, nombre } });
}

/** Las fechas salen con la hora de la obra: la app muestra la hora tal como viene. */
export const ZONA_HORARIA = "America/Santiago";

export function conectar(url: string): Base {
  // prepare: false permite usar el pooler de Supabase.
  const sql = postgres(url, { prepare: false });
  const correr = async <T>(datos: string, hacer: (consultar: Consultar) => Promise<T>): Promise<T> => {
    const resultado = await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${datos}, true), set_config('timezone', ${ZONA_HORARIA}, true)`;
      await tx`set local role authenticated`;
      return { valor: await hacer(async (texto, valores = []) => [...(await tx.unsafe(texto, valores))] as never) };
    });
    return resultado.valor;
  };
  return {
    comoUsuario: (token, hacer, actor) => correr(claims(token, actor), hacer),
    comoAgente: (empresa_id, hacer) => correr(claimsAgente(empresa_id), hacer),
  };
}
