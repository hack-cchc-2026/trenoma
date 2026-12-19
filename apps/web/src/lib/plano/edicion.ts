/**
 * 3.23 · Cambios que se le hacen al plano desde el editor (`/plano/editar`). Funciones puras: reciben el
 * plano y devuelven uno nuevo, así el editor guarda el historial para deshacer y se prueban con node.
 */
import type { CapaPlanoId, ElementoPlano, Nivel, Plano, Punto, Recinto } from "@trenoma/contracts";

/** Herramientas de dibujo del editor y la capa en que dejan lo dibujado. */
export const HERRAMIENTAS = {
  recinto: { etiqueta: "Recinto", capa: null, minimo: 3 },
  muro: { etiqueta: "Muro", capa: "arquitectura", minimo: 2 },
  pilar: { etiqueta: "Pilar", capa: "estructura", minimo: 1 },
  sanitaria: { etiqueta: "Cañería", capa: "sanitaria", minimo: 2 },
  electrica: { etiqueta: "Canal eléctrico", capa: "electrica", minimo: 2 },
  clima: { etiqueta: "Ducto", capa: "clima", minimo: 2 },
} as const satisfies Record<string, { etiqueta: string; capa: CapaPlanoId | null; minimo: number }>;
export type Herramienta = keyof typeof HERRAMIENTAS;

/** Altura desde el piso a la que va cada instalación nueva (igual que el lector de CAD de PLANO). */
export const BASE_LINEA: Record<"sanitaria" | "electrica" | "clima", number> = { sanitaria: 0.3, electrica: 2.3, clima: 2.55 };
export const ESPESOR_MURO = 0.15;
export const LADO_PILAR = 0.3;

const r3 = (n: number) => Math.round(n * 1000) / 1000 + 0;
const id = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const ajustar = (p: Punto, paso: number | null): Punto =>
  paso ? { x: r3(Math.round(p.x / paso) * paso), y: r3(Math.round(p.y / paso) * paso) } : { x: r3(p.x), y: r3(p.y) };

export function area(pol: Punto[]): number {
  let s = 0;
  for (let i = 0; i < pol.length; i++) {
    const a = pol[i]!;
    const b = pol[(i + 1) % pol.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

/** Código libre del tipo "R-101" para un recinto nuevo del piso. */
export function siguienteCodigo(plano: Plano, nivel: number): string {
  const usados = new Set(plano.recintos.filter((r) => r.nivel === nivel).map((r) => r.codigo));
  const prefijo = nivel < 0 ? `S${-nivel}` : `${nivel}`;
  for (let i = 1; ; i++) {
    const c = `R-${prefijo}${String(i).padStart(2, "0")}`;
    if (!usados.has(c)) return c;
  }
}

/** Agranda el tamaño del plano si lo dibujado se sale. */
function crecer(plano: Plano, puntos: Punto[]): Plano {
  const ancho = Math.max(plano.ancho, ...puntos.map((p) => p.x));
  const largo = Math.max(plano.largo, ...puntos.map((p) => p.y));
  return ancho === plano.ancho && largo === plano.largo ? plano : { ...plano, ancho: r3(ancho), largo: r3(largo) };
}

function conElementos(plano: Plano, capa: CapaPlanoId, nuevos: ElementoPlano[]): Plano {
  const existe = plano.capas.some((c) => c.id === capa);
  const capas = existe
    ? plano.capas.map((c) => (c.id === capa ? { ...c, elementos: [...c.elementos, ...nuevos] } : c))
    : [...plano.capas, { id: capa, elementos: nuevos }];
  return crecer({ ...plano, capas }, nuevos.flatMap((e) => e.puntos));
}

const alturaDe = (plano: Plano, nivel: number) => plano.niveles.find((n) => n.numero === nivel)?.altura ?? 2.4;

export function agregarRecinto(plano: Plano, nivel: number, puntos: Punto[], datos: { codigo?: string; nombre?: string } = {}): { plano: Plano; recinto: Recinto } | null {
  if (puntos.length < 3 || area(puntos) < 0.05) return null;
  const recinto: Recinto = {
    id: id(),
    codigo: datos.codigo?.trim() || siguienteCodigo(plano, nivel),
    nombre: datos.nombre?.trim() || "Recinto nuevo",
    nivel,
    m2: r3(area(puntos)),
    poligono: puntos,
  };
  return { plano: crecer({ ...plano, recintos: [...plano.recintos, recinto] }, puntos), recinto };
}

/** Rectángulo de un tramo de muro. */
export function franja(a: Punto, b: Punto, espesor = ESPESOR_MURO): Punto[] | null {
  const largo = Math.hypot(b.x - a.x, b.y - a.y);
  if (largo < 0.02) return null;
  const nx = (-(b.y - a.y) / largo) * (espesor / 2);
  const ny = ((b.x - a.x) / largo) * (espesor / 2);
  return [
    { x: r3(a.x + nx), y: r3(a.y + ny) },
    { x: r3(b.x + nx), y: r3(b.y + ny) },
    { x: r3(b.x - nx), y: r3(b.y - ny) },
    { x: r3(a.x - nx), y: r3(a.y - ny) },
  ];
}

/** Dibuja con una herramienta de capa. Devuelve null si faltan puntos. */
export function dibujar(plano: Plano, nivel: number, herramienta: Exclude<Herramienta, "recinto">, puntos: Punto[]): Plano | null {
  if (puntos.length < HERRAMIENTAS[herramienta].minimo) return null;
  const altura = alturaDe(plano, nivel);
  if (herramienta === "muro") {
    const tramos = puntos
      .slice(1)
      .map((b, i) => franja(puntos[i]!, b))
      .filter((f): f is Punto[] => f !== null)
      .map((f): ElementoPlano => ({ id: id(), nivel, base: 0, forma: "poligono", puntos: f, altura }));
    return tramos.length ? conElementos(plano, "arquitectura", tramos) : null;
  }
  if (herramienta === "pilar") {
    const m = LADO_PILAR / 2;
    const pilares = puntos.map(
      (c): ElementoPlano => ({
        id: id(),
        nivel,
        base: 0,
        forma: "poligono",
        altura,
        puntos: [
          { x: r3(c.x - m), y: r3(c.y - m) },
          { x: r3(c.x + m), y: r3(c.y - m) },
          { x: r3(c.x + m), y: r3(c.y + m) },
          { x: r3(c.x - m), y: r3(c.y + m) },
        ],
      }),
    );
    return conElementos(plano, "estructura", pilares);
  }
  return conElementos(plano, herramienta, [{ id: id(), nivel, base: BASE_LINEA[herramienta], forma: "linea", puntos }]);
}

/** Borra un recinto o un elemento por id. Un recinto no se borra si es el último del plano (el contrato pide uno). */
export function borrar(plano: Plano, idBorrar: string): Plano | null {
  if (plano.recintos.some((r) => r.id === idBorrar)) {
    if (plano.recintos.length <= 1) return null;
    return { ...plano, recintos: plano.recintos.filter((r) => r.id !== idBorrar) };
  }
  return { ...plano, capas: plano.capas.map((c) => ({ ...c, elementos: c.elementos.filter((e) => e.id !== idBorrar) })).filter((c) => c.elementos.length > 0) };
}

export function cambiarRecinto(plano: Plano, idRecinto: string, cambios: { codigo?: string; nombre?: string }): Plano {
  return {
    ...plano,
    recintos: plano.recintos.map((r) =>
      r.id === idRecinto ? { ...r, codigo: cambios.codigo?.trim() || r.codigo, nombre: cambios.nombre?.trim() || r.nombre } : r,
    ),
  };
}

/** Pasa un elemento a otra capa (por ejemplo, una línea que el CAD dejó en arquitectura y es una cañería). */
export function cambiarCapa(plano: Plano, idElemento: string, destino: CapaPlanoId): Plano {
  const origen = plano.capas.find((c) => c.elementos.some((e) => e.id === idElemento));
  const elemento = origen?.elementos.find((e) => e.id === idElemento);
  if (!origen || !elemento || origen.id === destino) return plano;
  const sin = borrar(plano, idElemento)!;
  const movido: ElementoPlano = elemento.forma === "linea" && destino in BASE_LINEA ? { ...elemento, base: BASE_LINEA[destino as keyof typeof BASE_LINEA] } : elemento;
  return conElementos(sin, destino, [movido]);
}

export function buscar(plano: Plano, idBuscado: string): { tipo: "recinto"; recinto: Recinto } | { tipo: "elemento"; capa: CapaPlanoId; elemento: ElementoPlano } | null {
  const recinto = plano.recintos.find((r) => r.id === idBuscado);
  if (recinto) return { tipo: "recinto", recinto };
  for (const c of plano.capas) {
    const elemento = c.elementos.find((e) => e.id === idBuscado);
    if (elemento) return { tipo: "elemento", capa: c.id, elemento };
  }
  return null;
}

/** Agrega el piso de arriba (o el subterráneo de abajo), con la misma altura que el piso de referencia. */
export function agregarNivel(plano: Plano, hacia: "arriba" | "abajo"): { plano: Plano; nivel: number } {
  const orden = [...plano.niveles].sort((a, b) => a.numero - b.numero);
  const ref = hacia === "arriba" ? orden.at(-1)! : orden[0]!;
  let numero = hacia === "arriba" ? ref.numero + 1 : ref.numero - 1;
  if (numero === 0) numero = hacia === "arriba" ? 1 : -1;
  const nivel: Nivel = {
    numero,
    nombre: numero > 0 ? `Piso ${numero}` : `Subterráneo ${-numero}`,
    cota: r3(hacia === "arriba" ? ref.cota + ref.altura : ref.cota - ref.altura),
    altura: ref.altura,
  };
  return { plano: { ...plano, niveles: [...plano.niveles, nivel].sort((a, b) => a.numero - b.numero) }, nivel: numero };
}

/** Lo que falta para poder guardar: el contrato pide al menos un recinto y códigos únicos por piso. */
export function problemas(plano: Plano): string[] {
  const p: string[] = [];
  if (!plano.recintos.length) p.push("El plano necesita al menos un recinto.");
  const vistos = new Set<string>();
  for (const r of plano.recintos) {
    const k = `${r.nivel}|${r.codigo}`;
    if (vistos.has(k)) p.push(`El código ${r.codigo} está repetido en el mismo piso.`);
    vistos.add(k);
  }
  return p;
}
