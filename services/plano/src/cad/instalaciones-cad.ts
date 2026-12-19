/**
 * 3.25 · Instalaciones eléctricas, sanitarias y de clima de un piso del CAD, con su tipo.
 *
 * - Símbolos: los bloques insertados (luminaria, enchufe, tablero, WC, lavamanos, rejilla, split…) pasan como
 *   equipos chicos a su altura típica. En una capa de instalaciones el tipo sale del nombre del bloque o de la
 *   capa; en otra capa (artefactos, mobiliario) solo si el nombre del bloque lo dice claro («WC», «LAVAMANOS»).
 *   De un bloque dentro de otro se queda el de más afuera que sea chico (un símbolo, no una planta entera).
 * - Figuras sueltas chicas y cerradas en una capa de instalaciones (un círculo de luminaria) también son equipos.
 * - Equipos con rótulo: un texto corto que nombra un artefacto («tarja», «freidora», «refri») en una capa que
 *   no es de instalaciones pone ahí ese equipo, con la forma del dibujo que lo rodea (planos de arquitectura
 *   que traen la cocina o los baños dibujados y rotulados, pero sin planos de especialidades).
 * - Lo demás de esas capas son redes (líneas). El tipo sale del nombre de la capa («AGUA FRÍA», «E-ALUMBRADO»)
 *   y, si la capa no dice más que «sanitaria», del texto que va junto a la línea («AC Ø20», «ALC Ø110»).
 * El recinto de cada uno se calcula después, con `ubicarInstalaciones` del contrato.
 */
import { randomUUID } from "node:crypto";
import {
  destinoCapaCadConocido,
  esEspecialidad,
  TIPO_GENERICO,
  tipoInstalacion,
  type DestinoCapaCad,
  type ElementoPlano,
  type EspecialidadInstalacion,
  type Punto,
  type TextoCad,
} from "@trenoma/contracts";
import { redondear } from "../util.ts";

export interface SimboloM {
  bloque: string;
  /** Centro, en metros y ya en su lugar. */
  p: Punto;
  ancho: number;
  largo: number;
  anidado: number;
}

export interface CapaInstalaciones {
  nombre: string;
  destino: DestinoCapaCad;
  trazos: Punto[][];
  textos: (TextoCad & { p: Punto })[];
  simbolos: SimboloM[];
}

/** Un símbolo mide entre unos centímetros y un par de metros (un tablero, una tina); más grande es un dibujo entero. */
const DIAGONAL_SIMBOLO = { min: 0.04, max: 2.2 };
/** Figura suelta cerrada que cuenta como equipo (círculo de luminaria, cuadro de enchufe). */
const DIAGONAL_SUELTA = 0.8;
/** Lado mínimo con que se dibuja un equipo, para que se vea. */
const LADO_MIN = 0.15;
/** Distancia máxima de un texto a la línea que rotula. */
const DISTANCIA_TEXTO = 0.8;

const r3 = (n: number) => redondear(n, 3);

/** Altura desde el piso donde parte cada equipo y cuánto mide de alto, por tipo. */
function alturaEquipo(tipo: string, especialidad: EspecialidadInstalacion, alturaPiso: number): { base: number; altura: number } {
  const cielo = (alto: number) => ({ base: Math.max(0, alturaPiso - alto - 0.02), altura: alto });
  switch (tipo) {
    case "Luminaria":
      return cielo(0.08);
    case "Enchufe":
    case "Punto de corrientes débiles":
      return { base: 0.3, altura: 0.1 };
    case "Interruptor":
      return { base: 1.1, altura: 0.1 };
    case "Tablero eléctrico":
    case "Empalme y medidor":
      return { base: 1.2, altura: 0.6 };
    case "Caja de derivación":
      return cielo(0.1);
    case "WC":
    case "Bidé":
      return { base: 0, altura: 0.4 };
    case "Lavamanos":
      return { base: 0.6, altura: 0.25 };
    case "Lavaplatos":
      return { base: 0.75, altura: 0.15 };
    case "Ducha":
    case "Cámara de inspección":
    case "Pileta o sumidero":
      return { base: 0, altura: 0.05 };
    case "Tina":
      return { base: 0, altura: 0.5 };
    case "Urinario":
      return { base: 0.4, altura: 0.5 };
    case "Lavadero":
      return { base: 0, altura: 0.85 };
    case "Calefont o termo":
      return { base: 1.4, altura: 0.6 };
    case "Medidor de agua":
    case "Llave de paso":
    case "Punto de gas":
      return { base: 0.3, altura: 0.15 };
    case "Equipo de aire acondicionado":
      return { base: Math.min(2.1, Math.max(0, alturaPiso - 0.35)), altura: 0.3 };
    case "Rejilla o difusor":
      return cielo(0.04);
    case "Extractor":
    case "Inyector":
    case "Ventilador":
      return cielo(0.2);
    case "Calefactor":
      return { base: 0.1, altura: 0.6 };
    case "Lavavajillas":
      return { base: 0, altura: 0.85 };
    case "Equipo de cocción":
      return { base: 0, altura: 0.9 };
    case "Equipo de refrigeración":
      return { base: 0, altura: 1.8 };
    case "Medidor de gas":
    case "Regulador de gas":
      return { base: 0.8, altura: 0.35 };
    case "Llave de gas":
      return { base: 0.5, altura: 0.1 };
    case "Cocina a gas":
      return { base: 0, altura: 0.9 };
    case "Calefont a gas":
      return { base: 1.4, altura: 0.6 };
    case "Caldera o calefactor a gas":
      return { base: 0.1, altura: 0.7 };
    case "Cilindro o estanque de gas":
      return { base: 0, altura: 1.2 };
  }
  if (especialidad === "electrica") return { base: 1, altura: 0.15 };
  if (especialidad === "clima") return cielo(0.3);
  if (especialidad === "gas") return { base: 0.5, altura: 0.3 };
  return { base: 0, altura: 0.3 };
}

/** Altura a la que corre cada red, desde el piso del nivel. */
function baseRed(tipo: string, especialidad: EspecialidadInstalacion, alturaPiso: number): number {
  switch (tipo) {
    case "Alcantarillado":
    case "Aguas lluvia":
      return 0;
    case "Agua fría":
    case "Agua potable":
    case "Red de gas":
    case "Gas natural":
    case "Gas licuado":
    case "Circuito de enchufes":
      return 0.3;
    case "Agua caliente":
    case "Corrientes débiles":
      return 0.35;
    case "Calefacción":
      return 0.1;
    case "Circuito de alumbrado":
      return Math.max(0, Math.min(2.3, alturaPiso - 0.1));
    case "Cañería de refrigerante":
      return Math.max(0, alturaPiso - 0.3);
  }
  // Lo de antes de 3.25: eléctrica a 2,3 m, sanitaria a 0,3 m, clima sobre el cielo (2,55 m con 2,4 m de piso a cielo).
  return especialidad === "electrica" ? Math.min(2.3, alturaPiso) : especialidad === "sanitaria" || especialidad === "gas" ? 0.3 : alturaPiso + 0.15;
}

/** Tipos que solo dicen la red en general: un texto junto a la línea puede decir más («AC», «ALC»). */
const AMPLIOS = new Set(["Circuito eléctrico", "Cañería", "Agua potable", "Ducto", "Red de gas"]);

interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const cajaDe = (p: Punto, ancho: number, largo: number, margen = 0): Caja => ({ x0: p.x - ancho / 2 - margen, y0: p.y - largo / 2 - margen, x1: p.x + ancho / 2 + margen, y1: p.y + largo / 2 + margen });
const enCaja = (p: Punto, c: Caja) => p.x >= c.x0 && p.x <= c.x1 && p.y >= c.y0 && p.y <= c.y1;
const cajaDePuntos = (ps: Punto[]): Caja => ({
  x0: Math.min(...ps.map((p) => p.x)),
  y0: Math.min(...ps.map((p) => p.y)),
  x1: Math.max(...ps.map((p) => p.x)),
  y1: Math.max(...ps.map((p) => p.y)),
});
const cerrado = (ps: Punto[]) => ps.length >= 3 && Math.hypot(ps[0]!.x - ps.at(-1)!.x, ps[0]!.y - ps.at(-1)!.y) < 0.02;

function rectangulo(c: Caja): Punto[] {
  const cx = (c.x0 + c.x1) / 2;
  const cy = (c.y0 + c.y1) / 2;
  const w = Math.max(LADO_MIN, c.x1 - c.x0) / 2;
  const h = Math.max(LADO_MIN, c.y1 - c.y0) / 2;
  return [
    { x: r3(cx - w), y: r3(cy - h) },
    { x: r3(cx + w), y: r3(cy - h) },
    { x: r3(cx + w), y: r3(cy + h) },
    { x: r3(cx - w), y: r3(cy + h) },
  ];
}

function distanciaALinea(p: Punto, ps: Punto[]): number {
  let d = Infinity;
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1]!;
    const b = ps[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = dx * dx + dy * dy;
    const t = L > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return d;
}

/** Tipos que un rótulo suelto no basta para poner: son demasiado generales. */
const NO_POR_ROTULO = new Set(["Punto sanitario", "Punto de desagüe", "Artefacto a gas", "Equipo eléctrico", "Equipo de clima", "Ducto", "Red contra incendio", "Llave de paso", "Cámara de inspección"]);
/** Un rótulo de equipo es corto y sin números: «tarja», «low boy», «máquina de hielo»; no «plancha yeso 15 mm». */
const ROTULO = /^[^\d]{3,28}$/;
/** Capas cuyos dibujos cerrados pueden ser el equipo que nombra un rótulo. */
const CAPA_EQUIPOS = /equip|artefac|mueble|mobil|furn|applian|cocina|kitchen/i;
/** Distancia en que un rótulo y un símbolo del mismo tipo se consideran el mismo equipo. */
const MISMO_EQUIPO = 1.2;

export interface InstalacionesPiso {
  elementos: Map<EspecialidadInstalacion, ElementoPlano[]>;
  /** Elementos que salieron de cada capa del CAD. */
  conteo: Map<string, number>;
  /** Equipos por tipo, para el aviso. */
  equipos: Map<string, number>;
  /** Redes con un tipo más preciso que el de su especialidad. */
  redesConTipo: number;
  /** Equipos que salieron de un rótulo de texto, no de un símbolo. */
  porRotulo: number;
}

export function instalacionesDelPiso(capas: CapaInstalaciones[], nivel: number, alturaPiso: number, maxPorCapa: number): InstalacionesPiso {
  const elementos = new Map<EspecialidadInstalacion, ElementoPlano[]>([
    ["electrica", []],
    ["sanitaria", []],
    ["clima", []],
    ["gas", []],
  ]);
  const conteo = new Map<string, number>();
  const equipos = new Map<string, number>();
  let redesConTipo = 0;
  const agregar = (esp: EspecialidadInstalacion, capa: string, e: ElementoPlano) => {
    const lista = elementos.get(esp)!;
    if (lista.length >= maxPorCapa) return false;
    lista.push(e);
    conteo.set(capa, (conteo.get(capa) ?? 0) + 1);
    return true;
  };
  const equipo = (esp: EspecialidadInstalacion, capa: string, tipo: string, caja: Caja) => {
    const { base, altura } = alturaEquipo(tipo, esp, alturaPiso);
    if (agregar(esp, capa, { id: randomUUID(), nivel, base: r3(base), forma: "poligono", puntos: rectangulo(caja), altura: r3(altura), tipo })) equipos.set(tipo, (equipos.get(tipo) ?? 0) + 1);
  };

  // 1. Símbolos: de afuera hacia adentro, cada lugar una vez.
  const candidatos: { capa: CapaInstalaciones; s: SimboloM; esp: EspecialidadInstalacion; tipo: string }[] = [];
  for (const capa of capas) {
    const esp = esEspecialidad(capa.destino) ? capa.destino : undefined;
    for (const s of capa.simbolos) {
      const diag = Math.hypot(s.ancho, s.largo);
      if (diag < DIAGONAL_SIMBOLO.min || diag > DIAGONAL_SIMBOLO.max) continue;
      const t = esp ? (tipoInstalacion([s.bloque, capa.nombre], "equipo", esp) ?? { especialidad: esp, tipo: TIPO_GENERICO[esp].equipo }) : tipoInstalacion([s.bloque], "equipo");
      if (t) candidatos.push({ capa, s, esp: t.especialidad, tipo: t.tipo });
    }
  }
  candidatos.sort((a, b) => a.s.anidado - b.s.anidado || Math.hypot(b.s.ancho, b.s.largo) - Math.hypot(a.s.ancho, a.s.largo));
  const tomados: (Caja & { anidado: number })[] = [];
  for (const c of candidatos) {
    // Un bloque dentro de otro ya tomado es parte de ese símbolo. Dos símbolos del mismo nivel que se tocan son dos.
    if (tomados.some((k) => k.anidado < c.s.anidado && enCaja(c.s.p, k))) continue;
    const caja = cajaDe(c.s.p, c.s.ancho, c.s.largo);
    tomados.push({ ...cajaDe(c.s.p, c.s.ancho, c.s.largo, 0.02), anidado: c.s.anidado });
    equipo(c.esp, c.capa.nombre, c.tipo, caja);
  }
  // Lo que se dibujó dentro de un símbolo ya está como equipo: no va también como líneas.
  const dentroDeSimbolo = (ps: Punto[]) => tomados.some((k) => ps.every((p) => enCaja(p, { x0: k.x0 - 0.03, y0: k.y0 - 0.03, x1: k.x1 + 0.03, y1: k.y1 + 0.03 })));

  // 1b. Equipos con rótulo, fuera de las capas de instalaciones (que van más abajo como sus redes).
  const puestos: { p: Punto; tipo: string }[] = candidatos
    .filter((c) => tomados.some((k) => enCaja(c.s.p, k)))
    .map((c) => ({ p: c.s.p, tipo: c.tipo }));
  const dibujosEquipo = capas
    .filter((c) => !esEspecialidad(c.destino) && CAPA_EQUIPOS.test(c.nombre))
    .flatMap((c) => c.trazos.filter((t) => cerrado(t)).map(cajaDePuntos))
    .filter((k) => Math.hypot(k.x1 - k.x0, k.y1 - k.y0) <= 3);
  let porRotulo = 0;
  for (const capa of capas) {
    if (esEspecialidad(capa.destino) || /cota|dim/i.test(capa.nombre)) continue;
    for (const t of capa.textos) {
      const texto = t.texto.trim();
      if (!ROTULO.test(texto)) continue;
      const tipo = tipoInstalacion([texto], "equipo");
      if (!tipo || NO_POR_ROTULO.has(tipo.tipo)) continue;
      // El rótulo de un símbolo ya puesto no lo repite; dos rótulos iguales cerca son dos equipos (dos planchas).
      if (puestos.some((q) => q.tipo === tipo.tipo && Math.hypot(q.p.x - t.p.x, q.p.y - t.p.y) <= MISMO_EQUIPO)) continue;
      // La forma: el dibujo cerrado más chico que contiene el rótulo; si no hay, un cuadrado de 60 cm.
      const caja = dibujosEquipo.filter((k) => enCaja(t.p, k)).sort((a, b) => (a.x1 - a.x0) * (a.y1 - a.y0) - (b.x1 - b.x0) * (b.y1 - b.y0))[0] ?? cajaDe(t.p, 0.6, 0.6);
      equipo(tipo.especialidad, capa.nombre, tipo.tipo, caja);
      porRotulo++;
    }
  }

  // 2. Textos de instalaciones, para dar tipo a las redes.
  const textos = capas
    .filter((c) => esEspecialidad(c.destino) || esEspecialidad(destinoCapaCadConocido(c.nombre) ?? ""))
    .flatMap((c) => c.textos)
    .map((t) => ({ p: t.p, texto: t.texto }));

  // 3. Capas de instalaciones: figuras sueltas chicas como equipos, lo demás como redes.
  for (const capa of capas) {
    if (!esEspecialidad(capa.destino)) continue;
    const esp = capa.destino;
    const tipoCapaEquipo = tipoInstalacion([capa.nombre], "equipo", esp)?.tipo ?? TIPO_GENERICO[esp].equipo;
    const tipoCapaRed = tipoInstalacion([capa.nombre], "linea", esp)?.tipo ?? null;
    const sueltos: Caja[] = [];
    for (const ps of capa.trazos) {
      if (tomados.length && dentroDeSimbolo(ps)) continue;
      const caja = cajaDePuntos(ps);
      const diag = Math.hypot(caja.x1 - caja.x0, caja.y1 - caja.y0);
      if (cerrado(ps) && diag >= DIAGONAL_SIMBOLO.min && diag <= DIAGONAL_SUELTA) {
        const centro = { x: (caja.x0 + caja.x1) / 2, y: (caja.y0 + caja.y1) / 2 };
        // Un círculo dentro de otro (o dentro de un símbolo) es el mismo equipo.
        if (sueltos.some((k) => enCaja(centro, k)) || tomados.some((k) => enCaja(centro, k))) continue;
        sueltos.push({ x0: caja.x0 - 0.02, y0: caja.y0 - 0.02, x1: caja.x1 + 0.02, y1: caja.y1 + 0.02 });
        equipo(esp, capa.nombre, tipoCapaEquipo, caja);
        continue;
      }
      let tipo = tipoCapaRed;
      if (!tipo || AMPLIOS.has(tipo)) {
        let mejor = DISTANCIA_TEXTO;
        for (const t of textos) {
          const d = distanciaALinea(t.p, ps);
          if (d >= mejor) continue;
          const dicho = tipoInstalacion([t.texto], "linea", esp)?.tipo;
          if (dicho && !AMPLIOS.has(dicho)) {
            mejor = d;
            tipo = dicho;
          }
        }
      }
      const final = tipo ?? TIPO_GENERICO[esp].linea;
      if (final !== TIPO_GENERICO[esp].linea) redesConTipo++;
      agregar(esp, capa.nombre, { id: randomUUID(), nivel, base: r3(baseRed(final, esp, alturaPiso)), forma: "linea", puntos: ps, tipo: final });
    }
  }
  return { elementos, conteo, equipos, redesConTipo, porRotulo };
}

/** «Luminaria (3), Enchufe (2), WC (1)…» para el aviso. */
export function listaEquipos(equipos: Map<string, number>, tope = 6): string {
  const lista = [...equipos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).map(([t, n]) => `${t} (${n})`);
  return lista.slice(0, tope).join(", ") + (lista.length > tope ? "…" : "");
}
