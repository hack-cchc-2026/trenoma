/**
 * Tokens de MODUAR en JS/TS.
 *
 * Úsalos donde no llega Tailwind: SVG generado a mano, three.js /
 * react-three-fiber, canvas, gráficos. En JSX normal usa las clases de
 * Tailwind (bg-rojo, text-capa-electrica, etc.), no estos valores.
 *
 * Fuente de verdad compartida con src/styles/theme.css.
 * `pnpm ui:check` falla si los dos archivos no coinciden.
 */

/** Neutros: papel y tinta de plano. */
export const neutro = {
  papel: "#f6f5f1",
  superficie: "#ffffff",
  hundido: "#eceae4",
  borde: "#d9d6ce",
  bordeFuerte: "#b8b4aa",
  tintaSuave: "#5a5e66",
  tinta: "#16181d",
} as const;

/** Azul plano: color de marca y de acción principal. */
export const plano = {
  azul: "#1d3fbf",
  azulHover: "#17339b",
  azulSuave: "#e6ebfb",
  azulTinta: "#122a80",
} as const;

/**
 * Semáforo de prioridad. Rojo, amarillo y verde se usan SOLO para prioridad.
 * - fill: relleno del ícono, punto o polígono en el plano
 * - suave: fondo de badge o fila
 * - tinta: texto sobre `suave` (contraste AA)
 */
export const semaforo = {
  rojo: { fill: "#d92d20", suave: "#fde8e6", tinta: "#a3170d" },
  amarillo: { fill: "#f5b700", suave: "#fff4d1", tinta: "#7a5a00" },
  verde: { fill: "#1e9e57", suave: "#e3f5ea", tinta: "#116236" },
} as const;

/** Error de sistema y acciones destructivas (no es prioridad). */
export const destructivo = "#b42318";

/** Capas del plano multicapa (2D y 3D). */
export const capa = {
  arquitectura: "#1d3fbf",
  estructura: "#4b5160",
  electrica: "#7c4ddb",
  sanitaria: "#0b8aa0",
  clima: "#b4489b",
  recinto: "#e4e9f7",
  cuadricula: "#d3dae6",
} as const;

export type Prioridad = keyof typeof semaforo;
export type CapaId = keyof typeof capa;

/** Alturas y grosores por defecto para extruir el plano en 3D (metros). */
export const plano3d = {
  alturaPiso: 2.4,
  grosorMuro: 0.15,
  /** Altura a la que flota el marcador de un hallazgo sobre el piso. */
  alturaMarcador: 2.8,
} as const;
