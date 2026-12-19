/** Cuentas del visor de planos CAD, sin React, para probarlas con node. */

/** Trazos de una capa en un solo atributo `d` de SVG: "M x0 y0 x1 y1 …" por cada trazo. */
export function trazosADibujo(trazos: number[][]): string {
  let d = "";
  for (const t of trazos) if (t.length >= 4) d += `M${t.join(" ")}`;
  return d;
}

/**
 * Barra de escala: un largo redondo (1, 2 o 5 por potencia de 10) que ocupe cerca de 120 px.
 * `pxPorMetro` es cuántos píxeles de pantalla mide un metro con el zoom actual.
 */
export function largoEscalaCad(pxPorMetro: number, objetivoPx = 120): { metros: number; px: number; texto: string } | null {
  if (!(pxPorMetro > 0) || !Number.isFinite(pxPorMetro)) return null;
  const objetivo = objetivoPx / pxPorMetro;
  const potencia = 10 ** Math.floor(Math.log10(objetivo));
  const metros = [5, 2, 1].map((f) => f * potencia).find((m) => m <= objetivo) ?? potencia;
  const texto = metros >= 1000 ? `${(metros / 1000).toLocaleString("es-CL")} km` : metros >= 1 ? `${metros.toLocaleString("es-CL")} m` : `${Math.round(metros * 100).toLocaleString("es-CL")} cm`;
  return { metros, px: Math.round(metros * pxPorMetro), texto };
}
