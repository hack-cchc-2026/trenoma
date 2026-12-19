/**
 * Cálculos del visor del plano, sin React: sirven igual para el 2D (SVG) y el 3D (three.js).
 * El plano viene en metros, con origen arriba a la izquierda (igual que SVG).
 */
import type { CapaPlanoId, ElementoPlano, Hallazgo, Nivel, Plano, Prioridad, Punto, Recinto } from "@trenoma/contracts";

/** Orden en que se dibujan las capas: lo de abajo primero. */
export const ORDEN_CAPAS: CapaPlanoId[] = ["arquitectura", "estructura", "sanitaria", "gas", "clima", "electrica"];

/** Estados que siguen abiertos y se ven en el plano. Rechazado y cerrado no se dibujan. */
export const ESTADOS_ABIERTOS: ReadonlySet<Hallazgo["estado"]> = new Set(["propuesto", "aprobado", "modificado"]);

const PESO: Record<Prioridad, number> = { rojo: 3, amarillo: 2, verde: 1 };

/** La prioridad más urgente de una lista, o null si está vacía. */
export function masUrgente(prioridades: Iterable<Prioridad>): Prioridad | null {
  let peor: Prioridad | null = null;
  for (const p of prioridades) if (peor === null || PESO[p] > PESO[peor]) peor = p;
  return peor;
}

/** Puntos para el atributo `points` o el `d` de un path, ya escalados. */
export function puntosSvg(puntos: Punto[], escala: number): string {
  return puntos.map((p) => `${redondear(p.x * escala)},${redondear(p.y * escala)}`).join(" ");
}

/** Centro del área de un polígono simple; si el área es 0, el promedio de los vértices. */
export function centroide(poligono: Punto[]): Punto {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poligono.length; i++) {
    const a = poligono[i]!;
    const b = poligono[(i + 1) % poligono.length]!;
    const cruz = a.x * b.y - b.x * a.y;
    area += cruz;
    cx += (a.x + b.x) * cruz;
    cy += (a.y + b.y) * cruz;
  }
  if (Math.abs(area) < 1e-9) {
    const n = poligono.length || 1;
    return { x: poligono.reduce((s, p) => s + p.x, 0) / n, y: poligono.reduce((s, p) => s + p.y, 0) / n };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export function cajaDe(poligono: Punto[]): Caja {
  const xs = poligono.map((p) => p.x);
  const ys = poligono.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, ancho: Math.max(...xs) - x, alto: Math.max(...ys) - y };
}

/** Niveles del plano de arriba hacia abajo, como se leen en un corte: Piso 2, Piso 1, Subterráneo 1. */
export function nivelesOrdenados(plano: Plano): Nivel[] {
  return [...plano.niveles].sort((a, b) => b.numero - a.numero);
}

/**
 * Piso con el que abre el visor: el del hallazgo abierto más urgente; si no hay,
 * el Piso 1; si no existe, el primero del plano.
 */
export function nivelInicial(plano: Plano, hallazgos: Hallazgo[] = []): number {
  const numeros = new Set(plano.niveles.map((n) => n.numero));
  const abiertos = hallazgos.filter((h) => ESTADOS_ABIERTOS.has(h.estado) && h.zona && numeros.has(h.zona.nivel));
  const peor = masUrgente(abiertos.map((h) => h.prioridad));
  if (peor) return abiertos.find((h) => h.prioridad === peor)!.zona!.nivel;
  if (numeros.has(1)) return 1;
  return plano.niveles[0]!.numero;
}

export const recintosDelNivel = (plano: Plano, nivel: number): Recinto[] => plano.recintos.filter((r) => r.nivel === nivel);

/**
 * Pisos que quedan bajo `nivel` (cota menor), del más cercano al más profundo. Sirven de referencia:
 * en una galería o un piso abierto, ver las piezas de abajo dice dónde queda cada cosa.
 */
export function nivelesDeAbajo(plano: Plano, nivel: number): Nivel[] {
  const actual = plano.niveles.find((n) => n.numero === nivel);
  if (!actual) return [];
  return plano.niveles.filter((n) => n.cota < actual.cota && recintosDelNivel(plano, n.numero).length > 0).sort((a, b) => b.cota - a.cota);
}

export function elementosDelNivel(plano: Plano, capa: CapaPlanoId, nivel: number): ElementoPlano[] {
  return plano.capas.find((c) => c.id === capa)?.elementos.filter((e) => e.nivel === nivel) ?? [];
}

export function contarElementos(plano: Plano, nivel: number): Record<CapaPlanoId, number> {
  const cuenta = { arquitectura: 0, estructura: 0, electrica: 0, sanitaria: 0, clima: 0, gas: 0 };
  for (const c of plano.capas) cuenta[c.id] += c.elementos.filter((e) => e.nivel === nivel).length;
  return cuenta;
}

export interface MarcadorHallazgo {
  hallazgo: Hallazgo;
  /**
   * Recinto del plano donde cae. Puede tener otro id que `hallazgo.zona.recinto_id`: la base usa
   * sus propios ids y el plano generado usa `rec-<codigo>`, así que se ubica también por código.
   */
  recinto: Recinto;
  /** En metros. */
  punto: Punto;
}

/**
 * Hallazgos abiertos del nivel, con su punto en el plano. Sin `zona.punto` van al
 * centro del recinto. Los que no tienen zona, o cuyo recinto no está en este plano,
 * quedan en `sinUbicar`.
 */
export function hallazgosDelNivel(plano: Plano, hallazgos: Hallazgo[], nivel: number) {
  const recintos = new Map(plano.recintos.map((r) => [r.id, r]));
  const porCodigo = new Map(plano.recintos.map((r) => [r.codigo, r]));
  const marcadores: MarcadorHallazgo[] = [];
  const sinUbicar: Hallazgo[] = [];
  for (const h of hallazgos) {
    if (!ESTADOS_ABIERTOS.has(h.estado)) continue;
    const recinto = h.zona ? (recintos.get(h.zona.recinto_id) ?? porCodigo.get(h.zona.codigo)) : undefined;
    if (!h.zona || !recinto) {
      sinUbicar.push(h);
      continue;
    }
    if (recinto.nivel !== nivel) continue;
    marcadores.push({ hallazgo: h, recinto, punto: h.zona.punto ?? centroide(recinto.poligono) });
  }
  // Los más urgentes se dibujan al final, encima de los demás.
  marcadores.sort((a, b) => PESO[a.hallazgo.prioridad] - PESO[b.hallazgo.prioridad]);
  return { marcadores, sinUbicar };
}

/** Prioridad más urgente de los hallazgos abiertos de cada recinto del plano (por su id): el semáforo por zona. */
export function semaforoPorRecinto(marcadores: MarcadorHallazgo[]): Map<string, Prioridad> {
  const porRecinto = new Map<string, Prioridad[]>();
  for (const { hallazgo, recinto } of marcadores) {
    porRecinto.set(recinto.id, [...(porRecinto.get(recinto.id) ?? []), hallazgo.prioridad]);
  }
  return new Map([...porRecinto].map(([id, ps]) => [id, masUrgente(ps)!]));
}

/** Cuántos hallazgos abiertos hay en cada nivel, para el selector de piso. */
export function abiertosPorNivel(plano: Plano, hallazgos: Hallazgo[]): Map<number, number> {
  const cuenta = new Map<number, number>();
  for (const n of plano.niveles) cuenta.set(n.numero, hallazgosDelNivel(plano, hallazgos, n.numero).marcadores.length);
  return cuenta;
}

/** Tamaño en metros del área que se dibuja. Con el mismo marco, todos los planos se ven a la misma escala. */
export interface Marco {
  ancho: number;
  largo: number;
}

/** El marco que cabe a todos estos planos: el ancho y el largo más grandes. */
export function marcoDe(planos: Plano[]): Marco {
  return { ancho: Math.max(0, ...planos.map((p) => p.ancho)), largo: Math.max(0, ...planos.map((p) => p.largo)) };
}

/**
 * Área que se dibuja para un plano: la del marco si es más grande, con el plano al centro.
 * `dx` y `dy` son los metros de holgura a cada lado. Sin marco, es el plano justo.
 */
export function areaDibujo(plano: Plano, marco?: Marco): Marco & { dx: number; dy: number } {
  const ancho = Math.max(plano.ancho, marco?.ancho ?? 0);
  const largo = Math.max(plano.largo, marco?.largo ?? 0);
  return { ancho, largo, dx: (ancho - plano.ancho) / 2, dy: (largo - plano.largo) / 2 };
}

/** Largo "redondo" de la barra de escala (1, 2 o 5 × 10ⁿ m) cerca de un quinto del ancho. */
export function largoEscala(anchoPlano: number): number {
  const objetivo = anchoPlano / 5;
  const potencia = 10 ** Math.floor(Math.log10(objetivo));
  for (const f of [5, 2, 1]) if (f * potencia <= objetivo) return f * potencia;
  return potencia;
}

/** m² como en la obra: "12,5 m²". */
export function formatoM2(m2: number): string {
  return `${m2.toLocaleString("es-CL", { maximumFractionDigits: 1 })} m²`;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
