import type { Token } from "@trenoma/contracts";
import postgres from "postgres";

export type Consultar = <Fila>(sql: string, valores?: (string | number | null)[]) => Promise<Fila[]>;

/** Quién pide y en qué obra. Sale del token y de la ruta, nunca del modelo. */
export interface Alcance {
  token: Token;
  obra_id: string;
}

export interface Base {
  /** Corre `hacer` en una transacción con los permisos del usuario: la base filtra por su empresa. */
  comoUsuario<T>(token: Token, hacer: (consultar: Consultar) => Promise<T>): Promise<T>;
}

/** Lo que leen las reglas RLS, con la forma del token de Supabase. `actor` deja en el registro que fue el agente. */
export function claims({ sub, empresa_id, rol, nombre }: Token): string {
  return JSON.stringify({ sub, role: "authenticated", actor: "agente", app_metadata: { empresa_id, rol, nombre } });
}

/** Las fechas salen con la hora de la obra: la app muestra la hora tal como viene. */
export const ZONA_HORARIA = "America/Santiago";

export function conectar(url: string): Base {
  // prepare: false permite usar el pooler de Supabase.
  const sql = postgres(url, { prepare: false });
  return {
    comoUsuario: async (token, hacer) => {
      const resultado = await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${claims(token)}, true), set_config('timezone', ${ZONA_HORARIA}, true)`;
        await tx`set local role authenticated`;
        return { valor: await hacer(async (texto, valores = []) => [...(await tx.unsafe(texto, valores))] as never) };
      });
      return resultado.valor;
    },
  };
}
