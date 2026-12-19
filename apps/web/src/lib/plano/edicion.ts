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
  gas: { etiqueta: "Cañería de gas", capa: "gas", minimo: 2 },
} as const satisfies Record<string, { etiqueta: string; capa: CapaPlanoId | null; minimo: number }>;
export type Herramienta = keyof typeof HERRAMIENTAS;

/** Altura desde el piso a la que va cada instalación nueva (igual que el lector de CAD de PLANO). */
export const BASE_LINEA: Record<"sanitaria" | "electrica" | "clima" | "gas", number> = { sanitaria: 0.3, electrica: 2.3, clima: 2.55, gas: 0.3 };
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

/** Hasta qué distancia (m) se rellena el espacio entre dos recintos al unirlos: el grosor de un muro. */
export const HUECO_UNIR = 0.35;

/**
 * Une dos recintos del mismo piso en uno (el primero se queda con su código y su nombre). Se rellena el muro
 * que los separa: lo que queda a menos de `HUECO_UNIR` de los dos. Devuelve null si no son del mismo piso
 * o si están lejos uno del otro.
 */
export function unirRecintos(plano: Plano, idA: string, idB: string): Plano | null {
  const a = plano.recintos.find((r) => r.id === idA);
  const b = plano.recintos.find((r) => r.id === idB);
  if (!a || !b || a === b || a.nivel !== b.nivel) return null;
  const poligono = unirPoligonos(a.poligono, b.poligono);
  if (!poligono) return null;
  const unido: Recinto = { ...a, poligono, m2: r3(area(poligono)) };
  return { ...plano, recintos: plano.recintos.filter((r) => r.id !== idB).map((r) => (r.id === idA ? unido : r)) };
}

/** Unión de dos polígonos en una grilla de 2 cm, con el hueco entre ellos relleno. Null si no quedan juntos. */
export function unirPoligonos(pa: Punto[], pb: Punto[], hueco = HUECO_UNIR): Punto[] | null {
  const todos = [...pa, ...pb];
  let c = 0.02;
  const m = hueco + 2 * c;
  const x0 = Math.min(...todos.map((p) => p.x)) - m;
  const y0 = Math.min(...todos.map((p) => p.y)) - m;
  const x1 = Math.max(...todos.map((p) => p.x)) + m;
  const y1 = Math.max(...todos.map((p) => p.y)) + m;
  while (((x1 - x0) / c) * ((y1 - y0) / c) > 2_000_000) c *= 1.5;
  const W = Math.ceil((x1 - x0) / c);
  const H = Math.ceil((y1 - y0) / c);
  const n = W * H;
  const mascara = (pol: Punto[]) => {
    const out = new Uint8Array(n);
    for (let f = 0; f < H; f++) {
      const y = y0 + (f + 0.5) * c;
      // Cruces del polígono con la fila: se llena entre pares.
      const xs: number[] = [];
      for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
        const p = pol[i]!;
        const q = pol[j]!;
        if (p.y > y !== q.y > y) xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y));
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const desde = Math.max(0, Math.ceil((xs[k]! - x0) / c - 0.5));
        const hasta = Math.min(W - 1, Math.floor((xs[k + 1]! - x0) / c - 0.5));
        for (let col = desde; col <= hasta; col++) out[f * W + col] = 1;
      }
    }
    return out;
  };
  const distancia = (mask: Uint8Array) => {
    const d = new Float32Array(n).fill(1e9);
    for (let i = 0; i < n; i++) if (mask[i]) d[i] = 0;
    const rel = (i: number, j: number, k: number) => {
      if (d[j]! + k < d[i]!) d[i] = d[j]! + k;
    };
    for (let f = 0; f < H; f++)
      for (let col = 0; col < W; col++) {
        const i = f * W + col;
        if (col > 0) rel(i, i - 1, 1);
        if (f > 0) {
          rel(i, i - W, 1);
          if (col > 0) rel(i, i - W - 1, Math.SQRT2);
          if (col < W - 1) rel(i, i - W + 1, Math.SQRT2);
        }
      }
    for (let f = H - 1; f >= 0; f--)
      for (let col = W - 1; col >= 0; col--) {
        const i = f * W + col;
        if (col < W - 1) rel(i, i + 1, 1);
        if (f < H - 1) {
          rel(i, i + W, 1);
          if (col < W - 1) rel(i, i + W + 1, Math.SQRT2);
          if (col > 0) rel(i, i + W - 1, Math.SQRT2);
        }
      }
    return d;
  };
  const ma = mascara(pa);
  const mb = mascara(pb);
  const da = distancia(ma);
  const db = distancia(mb);
  const r = hueco / c;
  // Solo el muro entre los dos: celdas cuya distancia a uno más la distancia al otro no pasa del grosor del
  // hueco (las esquinas de afuera suman más y no se rellenan).
  let grosor = Infinity;
  for (let i = 0; i < n; i++) if (da[i]! <= r && db[i]! <= r) grosor = Math.min(grosor, da[i]! + db[i]!);
  const tope = grosor + 1;
  const union = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (ma[i] || mb[i] || (da[i]! <= r && db[i]! <= r && da[i]! + db[i]! <= tope)) union[i] = 1;

  // Tiene que quedar una sola pieza.
  const vecinos = (k: number) => {
    const f = Math.floor(k / W);
    const col = k % W;
    return [col > 0 ? k - 1 : -1, col < W - 1 ? k + 1 : -1, f > 0 ? k - W : -1, f < H - 1 ? k + W : -1];
  };
  const inicio = union.indexOf(1);
  if (inicio < 0) return null;
  const visto = new Uint8Array(n);
  const pila = [inicio];
  visto[inicio] = 1;
  let llenas = 0;
  while (pila.length) {
    const k = pila.pop()!;
    llenas++;
    for (const v of vecinos(k))
      if (v >= 0 && union[v] && !visto[v]) {
        visto[v] = 1;
        pila.push(v);
      }
  }
  if (llenas !== union.reduce((s, x) => s + x, 0)) return null;

  // Sin agujeros: lo que no se alcanza desde el borde queda dentro.
  const fuera = new Uint8Array(n);
  const cola: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = Math.floor(i / W);
    const col = i % W;
    if ((f === 0 || col === 0 || f === H - 1 || col === W - 1) && !union[i]) {
      fuera[i] = 1;
      cola.push(i);
    }
  }
  while (cola.length) {
    const k = cola.pop()!;
    for (const v of vecinos(k))
      if (v >= 0 && !union[v] && !fuera[v]) {
        fuera[v] = 1;
        cola.push(v);
      }
  }
  const lleno = (f: number, col: number) => f >= 0 && col >= 0 && f < H && col < W && !fuera[f * W + col];

  // Contorno: bordes de celda entre lleno y vacío, encadenados (en el sentido del reloj, con y hacia abajo).
  const siguiente = new Map<string, string[]>();
  const agregar = (ax: number, ay: number, bx: number, by: number) => {
    const k = `${ax},${ay}`;
    const lista = siguiente.get(k) ?? [];
    lista.push(`${bx},${by}`);
    siguiente.set(k, lista);
  };
  for (let f = 0; f < H; f++)
    for (let col = 0; col < W; col++) {
      if (!lleno(f, col)) continue;
      if (!lleno(f - 1, col)) agregar(col, f, col + 1, f);
      if (!lleno(f, col + 1)) agregar(col + 1, f, col + 1, f + 1);
      if (!lleno(f + 1, col)) agregar(col + 1, f + 1, col, f + 1);
      if (!lleno(f, col - 1)) agregar(col, f + 1, col, f);
    }
  const primero = siguiente.keys().next().value;
  if (!primero) return null;
  const camino: string[] = [];
  let actual: string = primero;
  for (let paso = 0; paso < 4 * n; paso++) {
    camino.push(actual);
    const lista = siguiente.get(actual);
    if (!lista?.length) break;
    actual = lista.pop()!;
    if (actual === primero) break;
  }
  const crudo = camino.map((s) => {
    const [cx, cy] = s.split(",").map(Number);
    return { x: x0 + cx! * c, y: y0 + cy! * c };
  });
  const simple = simplificar(crudo, Math.max(c * 2.5, 0.05)).map((p) => ({ x: r3(p.x), y: r3(p.y) }));
  return simple.length >= 3 ? simple : null;
}

/** Douglas-Peucker sobre un polígono cerrado: quita los puntos que se apartan menos de `tol` de la recta. */
function simplificar(pol: Punto[], tol: number): Punto[] {
  if (pol.length < 4) return pol;
  // Se parte en el punto más lejano del primero, para tener dos cadenas abiertas.
  let lejos = 0;
  pol.forEach((p, i) => {
    if (Math.hypot(p.x - pol[0]!.x, p.y - pol[0]!.y) > Math.hypot(pol[lejos]!.x - pol[0]!.x, pol[lejos]!.y - pol[0]!.y)) lejos = i;
  });
  const cadena = (pts: Punto[]): Punto[] => {
    if (pts.length <= 2) return pts;
    const a = pts[0]!;
    const b = pts.at(-1)!;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
    let maxD = -1;
    let idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i]!;
      const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD <= tol) return [a, b];
    return [...cadena(pts.slice(0, idx + 1)).slice(0, -1), ...cadena(pts.slice(idx))];
  };
  const ida = cadena(pol.slice(0, lejos + 1));
  const vuelta = cadena([...pol.slice(lejos), pol[0]!]);
  return [...ida.slice(0, -1), ...vuelta.slice(0, -1)];
}

/**
 * Cambia todo lo de un piso con lo de otro (recintos, muros e instalaciones), por ejemplo cuando un CAD con
 * dos plantas las dejó al revés. Los pisos mantienen su cota y su altura.
 */
export function intercambiarNiveles(plano: Plano, a: number, b: number): Plano {
  if (a === b || !plano.niveles.some((n) => n.numero === a) || !plano.niveles.some((n) => n.numero === b)) return plano;
  const otro = (n: number) => (n === a ? b : n === b ? a : n);
  return {
    ...plano,
    recintos: plano.recintos.map((r) => (r.nivel === a || r.nivel === b ? { ...r, nivel: otro(r.nivel) } : r)),
    capas: plano.capas.map((c) => ({ ...c, elementos: c.elementos.map((e) => (e.nivel === a || e.nivel === b ? { ...e, nivel: otro(e.nivel) } : e)) })),
  };
}
