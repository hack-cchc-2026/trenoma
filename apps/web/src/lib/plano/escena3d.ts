/**
 * Escena 3D de un piso, sin React ni three.js: qué se extruye, a qué altura y de qué color.
 * La vista 3D (`components/plano/plano-3d.tsx`) solo convierte esto en mallas.
 *
 * Ejes: el plano viene en metros con x a la derecha e y hacia abajo (igual que SVG).
 * En three.js la y del plano pasa a ser z, la altura es y, y todo se centra en (0, 0).
 */
import type { CapaPlanoId, Plano, Prioridad, Punto, Recinto } from "@trenoma/contracts";
import { capa as color, plano3d, semaforo } from "@trenoma/ui/tokens";
import { elementosDelNivel, nivelesDeAbajo, ORDEN_CAPAS, recintosDelNivel, type MarcadorHallazgo } from "./geometria.ts";
import { esEquipo } from "./instalaciones.ts";

/** Grosor de la losa de cada recinto. */
export const GROSOR_LOSA = 0.06;
/** Radio de cañerías, canalizaciones y ductos. */
export const RADIO_LINEA = 0.05;

/** Muros y pilares macizos; instalaciones (shafts, equipos) translúcidas, como en el 2D. */
const OPACIDAD: Record<CapaPlanoId, number> = { arquitectura: 1, estructura: 1, sanitaria: 0.45, electrica: 0.45, clima: 0.45, gas: 0.45 };

export type Vec3 = [number, number, number];

export interface Solido {
  id: string;
  capa: CapaPlanoId;
  /** Contorno en metros del plano (sin centrar). */
  contorno: Punto[];
  /** Altura donde parte, desde el piso del nivel. */
  base: number;
  altura: number;
  color: string;
  opacidad: number;
}

export interface Linea {
  id: string;
  capa: CapaPlanoId;
  puntos: Punto[];
  /** Altura a la que corre, desde el piso del nivel. */
  altura: number;
  color: string;
  /** 3.25 · Menos de 1 si está fuera del recinto elegido. */
  opacidad?: number;
}

export interface Zona {
  recinto: Recinto;
  /** Semáforo del recinto, si tiene hallazgos abiertos y la capa de hallazgos está prendida. */
  prioridad: Prioridad | null;
  colorLosa: string;
  /** Volumen translúcido hasta el cielo del piso, solo para recintos con semáforo. */
  volumen: { altura: number; color: string; opacidad: number } | null;
  /** 3.25 · Recinto elegido para ver sus instalaciones: bordes marcados. */
  elegido?: boolean;
}

/**
 * Un piso de abajo, de referencia: losas y muros en gris claro, sin instalaciones ni hallazgos.
 * `desnivel` es su cota menos la del piso elegido (negativo): se dibuja bajo él, donde está de verdad.
 */
export interface PisoDeAbajo {
  numero: number;
  nombre: string;
  desnivel: number;
  recintos: Recinto[];
  solidos: Solido[];
}

/**
 * Techo a dos aguas sobre el último piso con recintos: cubre la caja de sus recintos y muros,
 * con alero, y la cumbrera corre por el lado largo. Coordenadas en metros del plano (sin centrar).
 */
export interface Techo {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Altura de los aleros, desde el piso del nivel. */
  base: number;
  /** Cuánto sube la cumbrera sobre los aleros. */
  alto: number;
  /** Dirección de la cumbrera: "x" si corre a lo ancho del plano, "y" si a lo largo. */
  eje: "x" | "y";
}

/** Alero del techo, en metros. */
export const ALERO = 0.4;
/** Pendiente del techo (alto / medio ancho): unos 30°. */
const PENDIENTE = 0.58;

export interface EscenaNivel {
  zonas: Zona[];
  solidos: Solido[];
  lineas: Linea[];
  /** Marcadores de hallazgos (vacío si la capa de hallazgos está apagada). */
  marcadores: MarcadorHallazgo[];
  /** Altura a la que flotan los marcadores: sobre los muros más altos del piso. */
  alturaMarcador: number;
  /** Altura de piso a cielo del nivel. */
  alturaNivel: number;
  /** Pisos bajo el elegido, del más cercano al más profundo. Vacío si `conAbajo` es false. */
  abajo: PisoDeAbajo[];
  /** Techo sobre el piso, si es el último con recintos y `conTecho` es true. */
  techo: Techo | null;
}

/** Número del piso más alto que tiene recintos (sobre él va el techo). */
export function ultimoNivel(plano: Plano): number | null {
  const conRecintos = plano.niveles.filter((n) => plano.recintos.some((r) => r.nivel === n.numero));
  if (!conRecintos.length) return null;
  return conRecintos.reduce((a, b) => (b.cota > a.cota ? b : a)).numero;
}

/** Techo del plano sobre `nivel`, o null si ese no es el último piso con recintos. */
export function techoDelNivel(plano: Plano, nivel: number): Techo | null {
  if (ultimoNivel(plano) !== nivel) return null;
  const muros = (["arquitectura", "estructura"] as const).flatMap((capa) => elementosDelNivel(plano, capa, nivel)).filter((e) => e.forma === "poligono");
  const puntos = [...recintosDelNivel(plano, nivel).flatMap((r) => r.poligono), ...muros.flatMap((e) => e.puntos)];
  if (!puntos.length) return null;
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  const minX = Math.min(...xs) - ALERO;
  const maxX = Math.max(...xs) + ALERO;
  const minY = Math.min(...ys) - ALERO;
  const maxY = Math.max(...ys) + ALERO;
  const alturaNivel = plano.niveles.find((n) => n.numero === nivel)?.altura ?? plano3d.alturaPiso;
  const base = Math.max(alturaNivel, ...muros.map((e) => (e.forma === "poligono" ? e.base + e.altura : 0)));
  const eje = maxX - minX >= maxY - minY ? "x" : "y";
  const medio = (eje === "x" ? maxY - minY : maxX - minX) / 2;
  return { minX, minY, maxX, maxY, base, alto: medio * PENDIENTE, eje };
}

/** Muros de los pisos de abajo: gris del tema, translúcidos para que no tapen el piso elegido. */
const OPACIDAD_ABAJO = 0.35;

/** Centro del plano en metros: ahí queda el (0, 0) de la escena. */
export function centroPlano(plano: Plano): Punto {
  return { x: plano.ancho / 2, y: plano.largo / 2 };
}

/** Punto del plano (metros) a coordenadas de three.js, a una altura dada. */
export function aTres(p: Punto, altura: number, centro: Punto): Vec3 {
  return [p.x - centro.x, altura, p.y - centro.y];
}

/**
 * Lo que se dibuja de un piso con las capas prendidas. `semaforoZonas` es el mismo
 * semáforo por zona del 2D (recinto_id → prioridad más urgente).
 */
export function escenaDelNivel(
  plano: Plano,
  nivel: number,
  capas: Record<CapaPlanoId | "hallazgos", boolean>,
  marcadores: MarcadorHallazgo[],
  semaforoZonas: Map<string, Prioridad>,
  conAbajo = true,
  conTecho = false,
  /** 3.25 · Con un recinto elegido, las instalaciones de otros recintos quedan tenues. */
  elegido: { recinto: string; ubicaciones: Map<string, string[]> } | null = null,
): EscenaNivel {
  const alturaNivel = plano.niveles.find((n) => n.numero === nivel)?.altura ?? plano3d.alturaPiso;
  const conSemaforo = capas.hallazgos ? semaforoZonas : new Map<string, Prioridad>();

  const zonas: Zona[] = recintosDelNivel(plano, nivel).map((recinto) => {
    const prioridad = conSemaforo.get(recinto.id) ?? null;
    return {
      recinto,
      prioridad,
      colorLosa: prioridad ? semaforo[prioridad].suave : color.recinto,
      volumen: prioridad ? { altura: alturaNivel, color: semaforo[prioridad].fill, opacidad: 0.16 } : null,
      elegido: elegido?.recinto === recinto.id,
    };
  });
  const tenue = (id: string) => !!elegido && !!elegido.ubicaciones.has(id) && !elegido.ubicaciones.get(id)!.includes(elegido.recinto);

  const solidos: Solido[] = [];
  const lineas: Linea[] = [];
  for (const capa of ORDEN_CAPAS) {
    if (!capas[capa]) continue;
    for (const e of elementosDelNivel(plano, capa, nivel)) {
      if (e.forma === "poligono") {
        // Equipos chicos (luminaria, WC, rejilla) macizos para que se vean; shafts y ductos anchos, translúcidos.
        const op = OPACIDAD[capa] < 1 && esEquipo(capa, e) ? 0.9 : OPACIDAD[capa];
        solidos.push({ id: e.id, capa, contorno: e.puntos, base: e.base, altura: e.altura, color: color[capa], opacidad: tenue(e.id) ? 0.12 : op });
      } else {
        // Una cañería a nivel de piso quedaría enterrada en la losa: se sube lo justo.
        lineas.push({ id: e.id, capa, puntos: e.puntos, altura: Math.max(e.base, GROSOR_LOSA + RADIO_LINEA), color: color[capa], ...(tenue(e.id) ? { opacidad: 0.15 } : {}) });
      }
    }
  }

  const cota = plano.niveles.find((n) => n.numero === nivel)?.cota ?? 0;
  const abajo: PisoDeAbajo[] = conAbajo
    ? nivelesDeAbajo(plano, nivel).map((n) => ({
        numero: n.numero,
        nombre: n.nombre,
        desnivel: n.cota - cota,
        recintos: recintosDelNivel(plano, n.numero),
        solidos: (["arquitectura", "estructura"] as const).flatMap((capa) =>
          elementosDelNivel(plano, capa, n.numero)
            .filter((e) => e.forma === "poligono")
            .map((e) => ({ id: e.id, capa, contorno: e.puntos, base: e.base, altura: e.altura, color: color.estructura, opacidad: OPACIDAD_ABAJO })),
        ),
      }))
    : [];

  const techo = conTecho ? techoDelNivel(plano, nivel) : null;
  const tope = techo ? techo.base + techo.alto : Math.max(alturaNivel, ...solidos.map((s) => s.base + s.altura));
  return {
    abajo,
    techo,
    zonas,
    solidos,
    lineas,
    marcadores: capas.hallazgos ? marcadores : [],
    alturaMarcador: Math.max(plano3d.alturaMarcador, tope + 0.4),
    alturaNivel,
  };
}

/** Tamaño del marcador de hallazgo: crece en planos grandes para que se vea igual. */
export function escalaMarcador(plano: Plano): number {
  return Math.max(1, Math.max(plano.ancho, plano.largo) / 20);
}

/**
 * Cámara inicial: en diagonal desde abajo a la derecha del plano, mirando el centro
 * del piso, a una distancia que deja ver el piso entero también en un celular.
 */
export function encuadre(plano: Plano, alturaNivel: number, alto = alturaNivel): { posicion: Vec3; objetivo: Vec3; distanciaMax: number } {
  const lado = Math.max(plano.ancho, plano.largo, 4);
  // Con techo la casa crece hacia arriba: la cámara se aleja lo justo para verla entera.
  const d = lado * 1.15 + Math.max(0, alto - alturaNivel) * 1.5;
  return {
    posicion: [d * 0.55, d * 0.85 + alturaNivel, d * 0.95],
    objetivo: [0, Math.max(alturaNivel * 0.3, alto * 0.3), 0],
    distanciaMax: lado * 4,
  };
}
