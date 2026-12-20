import type { Alcance, Base } from "./base.ts";
import type { LeerPlano } from "./vivo/plano.ts";

/** Quiénes pueden cargar recintos en la base (política recinto_editar de 0001). */
const CARGAN = ["jefa_obra", "oficina_tecnica"];

/**
 * Carga en la obra los recintos que están en su plano y faltan en la base. El plano (planilla, IFC, CAD o editado) lo guarda
 * PLANO aparte, así que el agente no los encontraba y el hallazgo quedaba sin ubicar. Solo agrega: no cambia ni borra los que
 * ya están. Va con los permisos de la persona, y si algo falla el reporte sigue.
 */
export async function cargarRecintosDelPlano(base: Base, { token, obra_id }: Alcance, leerPlano: LeerPlano): Promise<void> {
  if (!CARGAN.includes(token.rol)) return;
  try {
    const plano = await leerPlano(token.empresa_id, obra_id);
    if (!plano || plano.recintos.length === 0) return;
    const filas = plano.recintos.map(({ codigo, nombre, nivel, m2 }) => ({ codigo, nombre, nivel, m2: Math.max(m2, 0.01) }));
    await base.comoUsuario(token, (consultar) =>
      consultar(
        `insert into public.recinto (empresa_id, obra_id, codigo, nombre, nivel, m2)
         select o.empresa_id, o.id, r.codigo, r.nombre, r.nivel, r.m2
         from public.obra o, jsonb_to_recordset($3::text::jsonb) as r(codigo text, nombre text, nivel int, m2 numeric)
         where o.empresa_id = $1 and o.id = $2
         on conflict (obra_id, codigo) do nothing`,
        [token.empresa_id, obra_id, JSON.stringify(filas)],
      ),
    );
  } catch (e) {
    console.warn("No se pudieron cargar los recintos del plano:", (e as Error).message);
  }
}
