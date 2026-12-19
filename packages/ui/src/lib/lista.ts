/** Reglas de las listas desplegables, sin React: buscar al escribir, filtrar y moverse con las flechas. */

const plano = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

/** La siguiente opción que se puede elegir hacia `paso`, o la misma si no hay más. */
export function mover(apagadas: readonly boolean[], desde: number, paso: 1 | -1): number {
  for (let i = desde + paso; i >= 0 && i < apagadas.length; i += paso) if (!apagadas[i]) return i;
  return desde;
}

/** La opción que empieza con lo que se escribió, o -1. Repetir una letra pasa a la siguiente que empieza con ella. */
export function alEscribir(textos: readonly string[], apagadas: readonly boolean[], escrito: string, desde: number): number {
  const letras = plano(escrito);
  if (!letras) return -1;
  const repetida = [...letras].every((l) => l === letras[0]);
  const busca = repetida ? letras[0]! : letras;
  const inicio = repetida ? desde + 1 : Math.max(desde, 0);
  for (let n = 0; n < textos.length; n++) {
    const i = (inicio + n) % textos.length;
    if (!apagadas[i] && plano(textos[i]!).startsWith(busca)) return i;
  }
  return -1;
}

/** Sugerencias que calzan con lo escrito. Si ya es una de ellas, se muestran todas para poder cambiarla. */
export function sugerir(sugerencias: readonly string[], escrito: string): string[] {
  const unicas = [...new Set(sugerencias)];
  const busca = plano(escrito);
  return !busca || unicas.some((s) => plano(s) === busca) ? unicas : unicas.filter((s) => plano(s).includes(busca));
}
