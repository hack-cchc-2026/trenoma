/**
 * Planos de ejemplo para el visor, validados contra el contrato. Datos ficticios.
 * - aromos: el de `@trenoma/contracts/ejemplos`, con las 5 capas y hallazgos.
 * - medidas / soloM2: copias de `services/plano/ejemplos` (lo que genera PLANO desde la planilla).
 *   Si PLANO cambia, se vuelven a copiar desde ahí.
 */
import { Plano } from "@trenoma/contracts";
import { hallazgos, plano as planoAromos } from "@trenoma/contracts/ejemplos";
import conMedidas from "./plano-con-medidas.json" with { type: "json" };
import soloM2 from "./plano-solo-m2.json" with { type: "json" };

export interface PlanoEjemplo {
  id: string;
  nombre: string;
  /** Para los botones de la pantalla. */
  corto: string;
  plano: Plano;
  hallazgos: typeof hallazgos;
}

export const planosEjemplo: PlanoEjemplo[] = [
  { id: "aromos", nombre: "Los Aromos · 5 capas y hallazgos", corto: "Los Aromos", plano: planoAromos, hallazgos },
  { id: "medidas", nombre: "Planilla con medidas · 2 pisos", corto: "Con medidas", plano: Plano.parse(conMedidas), hallazgos: [] },
  { id: "solo-m2", nombre: "Planilla solo con m² · subterráneo", corto: "Solo m²", plano: Plano.parse(soloM2), hallazgos: [] },
];
