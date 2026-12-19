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

/** Neutros del tema monocromo: blanco, grises y tinta casi negra. */
export const neutro = {
  papel: "#ffffff",
  superficie: "#ffffff",
  hundido: "#f5f5f5",
  borde: "#e5e5e5",
  bordeFuerte: "#d4d4d4",
  tintaSuave: "#525252",
  tinta: "#0a0a0a",
} as const;

/**
 * Color de marca y de acción principal. Se llama `azul` por historia: en el
 * tema minimalista es negro, para no cambiar nombres en las apps.
 */
export const plano = {
  azul: "#0a0a0a",
  azulHover: "#262626",
  azulSuave: "#f5f5f5",
  azulTinta: "#0a0a0a",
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
  arquitectura: "#8f8f8f",
  estructura: "#737373",
  electrica: "#7c4ddb",
  sanitaria: "#0b8aa0",
  clima: "#b4489b",
  /** 3.25 · Redes y artefactos de gas: ocre, lejos del amarillo y el rojo del semáforo. */
  gas: "#9a6a2f",
  recinto: "#f5f5f5",
  cuadricula: "#e5e5e5",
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
