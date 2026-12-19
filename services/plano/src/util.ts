export function redondear(n: number, decimales = 3): number {
  const f = 10 ** decimales;
  return Math.round(n * f) / f + 0; // + 0 evita -0
}

/**
 * Mínimo y máximo con un bucle: `Math.min(...arreglo)` revienta la pila («Maximum call stack size
 * exceeded») desde unos 125.000 valores, y un plano CAD llega fácil a eso. Igual que Math.min/max:
 * vacío da Infinity / -Infinity y un NaN da NaN.
 */
export function minimo(valores: Iterable<number>): number {
  let m = Infinity;
  for (const v of valores) {
    if (Number.isNaN(v)) return NaN;
    if (v < m) m = v;
  }
  return m;
}

export function maximo(valores: Iterable<number>): number {
  let m = -Infinity;
  for (const v of valores) {
    if (Number.isNaN(v)) return NaN;
    if (v > m) m = v;
  }
  return m;
}
