import type { Registro } from "@trenoma/contracts";
import { ROL, type RegistroVista } from "@trenoma/ui";
import { cuandoLegible } from "./cuando.ts";

/** Del contrato a lo que dibuja `<Registro>` de @trenoma/ui. */
export function vistaDeRegistro(r: Registro, ahora: Date): RegistroVista {
  return {
    id: r.id,
    quien: r.quien.tipo === "agente" ? "Agente MODUAR" : `${r.quien.nombre} · ${ROL[r.quien.rol]}`,
    que: r.que,
    cuando: cuandoLegible(r.cuando, ahora),
    porque: r.por_que ?? undefined,
    esAgente: r.quien.tipo === "agente",
  };
}
