/**
 * 3.23 · Pasa un plano CAD ya leído (`DibujoCad`) al `Plano` de MODUAR, para que el visor 2D/3D, los
 * hallazgos y el agente lo usen igual que uno generado desde la planilla o el IFC.
 *
 * - Cada capa del dibujo va a un destino (`destinosCapasCad` propone uno por el nombre; la persona lo cambia):
 *   muros (arquitectura y estructura) se extruyen; cañerías, canales eléctricos y ductos van como líneas a
 *   su altura típica; puertas y ventanas como líneas en el piso.
 * - Recintos: las polilíneas cerradas de las capas «recintos». Si no hay, se deducen de los muros y
 *   puertas (como en un IFC sin IfcSpace). El texto que cae dentro les da nombre y, si parece código, código.
 * - Todo queda en metros. Si el archivo no dice sus unidades, o las dice mal, se usa `escala` o se adivina por el tamaño.
 * - El plano queda como no validado ("Propuesta · validar con profesional").
 */
import { randomUUID } from "node:crypto";
import {
  destinosCapasCad,
  METROS_POR_UNIDAD,
  EntradaPlanoDesdeCad,
  Plano,
  type CapaPlano,
  type CapaPlanoId,
  type DestinoCapaCad,
  type DibujoCad,
  type ElementoPlano,
  type Nivel,
  type Punto,
  type Recinto,
  type ResultadoPlanoCad,
  type TextoCad,
} from "@trenoma/contracts";
import { nombreNivel } from "../generador.ts";
import { areaDe } from "../ifc.ts";
import { detectarEscaleras } from "./escaleras.ts";
import { CAPA_ELECTRODOMESTICOS, CAPA_MUEBLES, nombresPorMuebles } from "./muebles.ts";
import { centro, dentroDe as dentroPlanta, detectarPlantas } from "./plantas.ts";
import { deducirRecintosCad } from "./recintos-cad.ts";
import { redondear } from "../util.ts";

/** Espesor con que se dibuja un muro trazado como línea. */
export const ESPESOR_TRAZO = 0.06;
/** Tope de elementos por capa, para que el visor no se ahogue con planos enormes. */
export const MAX_ELEMENTOS_CAPA = 6000;
/** Altura típica desde el piso a la que va cada instalación (para el 3D). */
const BASE_INSTALACION: Record<Exclude<CapaPlanoId, "arquitectura" | "estructura">, number> = {
  electrica: 2.3,
  sanitaria: 0.3,
  clima: 2.55,
};

const r3 = (n: number) => redondear(n, 3);
const ORDEN: CapaPlanoId[] = ["arquitectura", "estructura", "electrica", "sanitaria", "clima"];

type Entrada = ReturnType<typeof EntradaPlanoDesdeCad.parse>;

const NOMBRE_UNIDAD: [number, string][] = [
  [1, "metros"],
  [0.1, "decímetros"],
  [0.01, "centímetros"],
  [0.001, "milímetros"],
  [0.0254, "pulgadas"],
  [0.3048, "pies"],
];
const nombreUnidad = (m: number) => NOMBRE_UNIDAD.find(([v]) => Math.abs(v - m) / v < 0.01)?.[1] ?? `${m} m por unidad`;
/** Una planta de edificio mide entre unos metros y unos cientos de metros. */
const plausible = (lado: number) => lado >= 2 && lado <= 2000;

/**
 * Factor que se aplica a las coordenadas del `DibujoCad` para dejarlas en metros.
 * - `pedida` (metros por unidad del archivo original) gana siempre.
 * - Si el archivo dice sus unidades y con ellas la planta mide algo razonable, se usan.
 * - Si no (sin unidades, o unidades mal puestas: es común un dibujo en metros marcado en mm), se elige la
 *   unidad que deja la planta de un tamaño de edificio, y se avisa.
 */
function escalaDe(dibujo: DibujoCad, pedida: number | undefined, avisos: string[]): number {
  // Lo que el lector ya multiplicó a cada coordenada.
  const aplicada = dibujo.en_metros ? (METROS_POR_UNIDAD[dibujo.unidades] ?? 1) : 1;
  if (pedida) return pedida / aplicada;
  const lado = Math.max(dibujo.ancho, dibujo.largo);
  if (dibujo.en_metros && plausible(lado)) return 1;
  if (!(lado > 0)) return 1;
  // Unidades candidatas del archivo original; se queda la que deja la planta más cerca de 12 m (una casa o un piso típico).
  const original = lado / aplicada;
  // Pies y pulgadas no se adivinan (no se usan en Chile): esos se eligen a mano.
  const [mejor] = [1, 0.01, 0.001]
    .filter((m) => plausible(original * m))
    .sort((a, b) => Math.abs(Math.log((original * a) / 12)) - Math.abs(Math.log((original * b) / 12)));
  const elegida = mejor ?? aplicada;
  const medida = `${Math.round(original * elegida * 10) / 10} m`;
  avisos.push(
    dibujo.en_metros
      ? `El archivo dice que está en ${nombreUnidad(aplicada)}, pero así la planta mediría ${Math.round(lado * 1000) / 1000} m. Se leyó en ${nombreUnidad(elegida)} (${medida} de largo). Si no calza, elige la unidad a mano.`
      : `El archivo no dice sus unidades: se leyó en ${nombreUnidad(elegida)} por su tamaño (${medida} de largo). Si no calza, elige la unidad a mano.`,
  );
  return elegida / aplicada;
}

function aPuntos(trazo: number[], k: number): Punto[] {
  const ps: Punto[] = [];
  for (let i = 0; i + 1 < trazo.length; i += 2) {
    const p = { x: r3(trazo[i]! * k), y: r3(trazo[i + 1]! * k) };
    const u = ps.at(-1);
    if (!u || Math.hypot(u.x - p.x, u.y - p.y) > 0.005) ps.push(p);
  }
  return ps;
}

const largoDe = (ps: Punto[]) => ps.slice(1).reduce((L, p, i) => L + Math.hypot(p.x - ps[i]!.x, p.y - ps[i]!.y), 0);
const cerrado = (ps: Punto[]) => ps.length >= 4 && Math.hypot(ps[0]!.x - ps.at(-1)!.x, ps[0]!.y - ps.at(-1)!.y) < 0.02;

/** Rectángulo delgado a lo largo de un tramo. */
function franja(a: Punto, b: Punto, espesor: number): Punto[] | null {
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

function dentro(p: Punto, pol: Punto[]): boolean {
  let adentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro;
  }
  return adentro;
}

const SOLO_NUMERO = /^[\d\s.,]+(m2|m²|m|mts?)?$/i;
const CODIGO = /^[A-Z]{1,4}[-_ ]?\d{1,4}[A-Z]?$/;

/** Nombre y código para un recinto con los textos que caen dentro. */
function rotular(pol: Punto[], textos: (TextoCad & { p: Punto })[]): { nombre: string | null; codigo: string | null } {
  const adentro = textos.filter((t) => dentro(t.p, pol)).sort((a, b) => b.alto - a.alto);
  const codigo = adentro.find((t) => CODIGO.test(t.texto.trim()))?.texto.trim().replace(/[_ ]/, "-") ?? null;
  const nombre = adentro.find((t) => !SOLO_NUMERO.test(t.texto.trim()) && !CODIGO.test(t.texto.trim()))?.texto.trim() ?? null;
  return { nombre: nombre ? nombre.slice(0, 80) : null, codigo: codigo ? codigo.toUpperCase().slice(0, 20) : null };
}

export interface OpcionesCadAPlano {
  /** Plano que ya tiene la obra: si `reemplazar` es false, se le agrega este piso. */
  existente?: Plano | null;
  ahora?: Date;
}

export function planoDesdeCad(dibujo: DibujoCad, entradaCruda: unknown, opciones: OpcionesCadAPlano = {}): ResultadoPlanoCad {
  const entrada: Entrada = EntradaPlanoDesdeCad.parse(entradaCruda);
  const avisos: string[] = [];
  const k = escalaDe(dibujo, entrada.escala, avisos);
  const altura = entrada.altura;
  const propuestos = destinosCapasCad(dibujo.capas.map((c) => c.nombre));
  const destinoDe = (nombre: string): DestinoCapaCad => entrada.capas[nombre] ?? propuestos[nombre] ?? "omitir";

  // Todo en metros, capa por capa.
  const capasM: CapaMetros[] = dibujo.capas.map((c) => ({
    nombre: c.nombre,
    destino: destinoDe(c.nombre),
    trazos: c.trazos.map((t) => aPuntos(t, k)).filter((ps) => ps.length >= 2),
    textos: c.textos.map((t) => ({ ...t, p: { x: t.x * k, y: t.y * k } })),
  }));

  // Plantas lado a lado: cada una va a su piso, alineada sobre la primera.
  const muros = capasM.filter((c) => c.destino === "arquitectura" || c.destino === "estructura").map((c) => c.trazos);
  let plantas = entrada.separar_plantas ? detectarPlantas(muros) : [];
  if (plantas.length > 1 && entrada.nivel + plantas.length - 1 > 99) plantas = [];
  if (plantas.length < 2) plantas = [{ eje: "x", desde: -Infinity, hasta: Infinity, dx: 0, dy: 0, alineada: "primera" }];
  let porPlanta: CapaMetros[][] = plantas.map((pl) =>
    capasM.map((c) => ({
      ...c,
      trazos: c.trazos.filter((t) => dentroPlanta(centro(t), pl.eje, pl.desde, pl.hasta)).map((t) => t.map((p) => ({ x: p.x + pl.dx, y: p.y + pl.dy }))),
      textos: c.textos.filter((t) => dentroPlanta(t.p, pl.eje, pl.desde, pl.hasta)).map((t) => ({ ...t, p: { x: t.p.x + pl.dx, y: t.p.y + pl.dy } })),
    })),
  );
  let ancho = Math.max(dibujo.ancho * k, 1);
  let largo = Math.max(dibujo.largo * k, 1);
  if (plantas.length > 1) {
    // Las plantas quedan una sobre otra: el plano parte en la esquina de lo que ocupan juntas.
    const puntos = porPlanta.flatMap((cs) => cs.flatMap((c) => c.trazos.flat()));
    const mx = Math.min(...puntos.map((p) => p.x));
    const my = Math.min(...puntos.map((p) => p.y));
    const mover = (p: Punto) => ({ x: r3(p.x - mx), y: r3(p.y - my) });
    porPlanta = porPlanta.map((cs) => cs.map((c) => ({ ...c, trazos: c.trazos.map((t) => t.map(mover)), textos: c.textos.map((t) => ({ ...t, p: mover(t.p) })) })));
    ancho = Math.max(Math.max(...puntos.map((p) => p.x)) - mx, 1);
    largo = Math.max(Math.max(...puntos.map((p) => p.y)) - my, 1);
    const pisos = plantas.map((_, i) => entrada.nivel + i);
    const lados = plantas[0]!.eje === "x" ? ["izquierda", "derecha"] : ["arriba", "abajo"];
    const como = plantas.every((p) => p.alineada !== "esquina") ? "por la escalera" : plantas.some((p) => p.alineada === "escalera") ? "por la escalera o por la esquina de los muros" : "por la esquina de los muros";
    avisos.push(
      `El dibujo trae ${plantas.length} plantas ${plantas[0]!.eje === "x" ? "lado a lado" : "una debajo de otra"}: quedaron como ${pisos.map((n) => nombreNivel(n).toLowerCase()).join(", ").replace(/, ([^,]*)$/, " y $1")} (de ${lados[0]} a ${lados[1]}), alineadas ${como}. Si el orden no es ese, usa «Subir este piso» o «Bajar este piso» en «Editar plano», o pasa el CAD sin separar plantas.`,
    );
  }

  const elementos = new Map<CapaPlanoId, ElementoPlano[]>(ORDEN.map((c) => [c, []]));
  const conteo = new Map<string, number>();
  const niveles: Nivel[] = [];
  const recintos: Recinto[] = [];
  const previo = !entrada.reemplazar && opciones.existente ? opciones.existente : null;
  porPlanta.forEach((capas, i) => {
    const nivel = entrada.nivel + i;
    const piso = pisoDesdeCapas(capas, nivel, altura, { ancho, largo }, plantas.length > 1 ? `${nombreNivel(nivel)} · ` : "", avisos);
    for (const [id, lista] of piso.elementos) elementos.get(id)!.push(...lista);
    for (const [nombre, n] of piso.conteo) conteo.set(nombre, (conteo.get(nombre) ?? 0) + n);
    recintos.push(...piso.recintos);
    const cotaPrevia = previo?.niveles.find((n) => n.numero === nivel)?.cota;
    niveles.push({ numero: nivel, nombre: nombreNivel(nivel), cota: r3(cotaPrevia ?? (nivel > 0 ? (nivel - 1) * altura : nivel * altura)), altura });
  });
  const resumenCapas: ResultadoPlanoCad["capas"] = capasM.map((c) => ({ nombre: c.nombre, destino: c.destino, elementos: conteo.get(c.nombre) ?? 0 }));

  // Unir con el plano que ya hay: estos pisos reemplazan a los que tengan el mismo número.
  const nuevos = new Set(niveles.map((n) => n.numero));
  const otrosNiveles = previo ? previo.niveles.filter((n) => !nuevos.has(n.numero)) : [];
  const capasPlano: CapaPlano[] = ORDEN.map((id) => ({
    id,
    elementos: [...(previo?.capas.find((c) => c.id === id)?.elementos.filter((e) => !nuevos.has(e.nivel)) ?? []), ...elementos.get(id)!],
  })).filter((c) => c.elementos.length > 0);

  const plano = Plano.parse({
    id: randomUUID(),
    empresa_id: dibujo.empresa_id,
    obra_id: dibujo.obra_id,
    ancho: r3(Math.max(ancho, previo?.ancho ?? 0)),
    largo: r3(Math.max(largo, previo?.largo ?? 0)),
    niveles: [...otrosNiveles, ...niveles].sort((a, b) => a.numero - b.numero),
    recintos: [...(previo?.recintos.filter((r) => !nuevos.has(r.nivel)) ?? []), ...recintos],
    capas: capasPlano,
    validado: false,
    creado_en: (opciones.ahora ?? new Date()).toISOString(),
  });
  return { plano, capas: resumenCapas, avisos, pisos: niveles.map((n) => n.numero) };
}

interface CapaMetros {
  nombre: string;
  destino: DestinoCapaCad;
  trazos: Punto[][];
  textos: (TextoCad & { p: Punto })[];
}

/** Un piso: muros, instalaciones y recintos de las capas de una planta (ya en metros y en su lugar). */
function pisoDesdeCapas(capas: CapaMetros[], nivel: number, altura: number, tamaño: { ancho: number; largo: number }, prefijoAviso: string, avisos: string[]) {
  const textos = capas.flatMap((c) => c.textos);
  const elementos = new Map<CapaPlanoId, ElementoPlano[]>(ORDEN.map((c) => [c, []]));
  const conteo = new Map<string, number>();
  /** Trazos que separan piezas: muros, pilares, puertas y ventanas. Escaleras y achurados no. */
  const trazosDeduccion: Punto[][] = [];
  const cerradosRecinto: Punto[][] = [];
  /** Trazos de arquitectura y estructura, por capa: ahí se buscan las escaleras. */
  const trazosPorCapa: Punto[][][] = [];

  for (const capa of capas) {
    const destino = capa.destino;
    let cuenta = 0;
    const agregar = (id: CapaPlanoId, e: ElementoPlano) => {
      const lista = elementos.get(id)!;
      if (lista.length >= MAX_ELEMENTOS_CAPA) return;
      lista.push(e);
      cuenta++;
    };
    const esVano = /puerta|door|ventan|window|escal|stair/i.test(capa.nombre);
    const separa = !/escal|stair|achur|hatch|piso|pavim|floor/i.test(capa.nombre);
    const deCapa: Punto[][] = [];
    if (destino === "arquitectura" || destino === "estructura") trazosPorCapa.push(deCapa);
    for (const ps of capa.trazos) {
      if (destino === "omitir") continue;
      if (destino === "recintos") {
        if (cerrado(ps)) cerradosRecinto.push(ps.slice(0, -1));
        continue;
      }
      if (destino === "arquitectura" || destino === "estructura") {
        deCapa.push(ps);
        // De escaleras y achurados solo separan su contorno y sus líneas largas, no el relleno ni los peldaños.
        if (separa || (cerrado(ps) && largoDe(ps) > 4) || largoDe(ps) > 2) trazosDeduccion.push(ps);
        if (esVano) {
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "linea", puntos: ps });
          continue;
        }
        // Pilar dibujado como polilínea cerrada chica: se extruye entero.
        if (destino === "estructura" && cerrado(ps) && areaDe(ps) < 2 && areaDe(ps) > 0.005) {
          const pol = ps.slice(0, -1);
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: pol, altura });
          continue;
        }
        for (let i = 1; i < ps.length; i++) {
          const f = franja(ps[i - 1]!, ps[i]!, ESPESOR_TRAZO);
          if (!f) continue;
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: f, altura });
        }
        continue;
      }
      agregar(destino, { id: randomUUID(), nivel, base: BASE_INSTALACION[destino], forma: "linea", puntos: ps });
    }
    if (destino === "recintos") cuenta = capa.trazos.length;
    conteo.set(capa.nombre, cuenta);
  }
  for (const [id, lista] of elementos) {
    if (lista.length >= MAX_ELEMENTOS_CAPA) avisos.push(`${prefijoAviso}La capa ${id} tiene muchos trazos: se dejaron los primeros ${MAX_ELEMENTOS_CAPA}.`);
  }

  // Recintos: los dibujados; si no hay, deducidos de los muros.
  let poligonos = cerradosRecinto.filter((p) => areaDe(p) >= 0.5);
  const escaleras = new Set<Punto[]>();
  if (!poligonos.length && trazosDeduccion.length) {
    const deducidos = deducirRecintosCad(trazosDeduccion, { fijas: detectarEscaleras(trazosPorCapa).map((e) => ({ poligono: e.poligono, alargar: e.corre })) });
    poligonos = deducidos.map((r) => r.poligono);
    for (const r of deducidos) if (r.fija !== undefined) escaleras.add(r.poligono);
    if (poligonos.length) {
      const conEscaleras = escaleras.size ? ` (${escaleras.size === 1 ? "1 es escalera" : `${escaleras.size} son escaleras`})` : "";
      avisos.push(`${prefijoAviso}No había una capa de recintos: se dedujeron ${poligonos.length}${conEscaleras} desde los muros, puertas y ventanas. Revísalos y corrígelos en «Editar plano».`);
    }
  }
  if (!poligonos.length) {
    const ps = capas.filter((c) => c.destino !== "omitir").flatMap((c) => c.trazos.flat());
    const [x0, y0, x1, y1] = ps.length
      ? [Math.min(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.y))]
      : [0, 0, tamaño.ancho, tamaño.largo];
    const [ax, ay, bx, by] = x1 - x0 >= 0.5 && y1 - y0 >= 0.5 ? [x0, y0, x1, y1] : [0, 0, tamaño.ancho, tamaño.largo];
    poligonos = [[{ x: r3(ax), y: r3(ay) }, { x: r3(bx), y: r3(ay) }, { x: r3(bx), y: r3(by) }, { x: r3(ax), y: r3(by) }]];
    avisos.push(`${prefijoAviso}No se encontraron recintos cerrados: quedó uno solo con toda la planta. Dibuja las piezas en «Editar plano».`);
  }
  // Nombre propuesto por los muebles, para los recintos sin texto adentro.
  const instalacion = (d: DestinoCapaCad) => d === "electrica" || d === "sanitaria" || d === "clima";
  const porMuebles = nombresPorMuebles(poligonos, {
    muebles: capas.filter((c) => CAPA_MUEBLES.test(c.nombre) && !instalacion(c.destino)).flatMap((c) => c.trazos),
    electrodomesticos: capas.filter((c) => CAPA_ELECTRODOMESTICOS.test(c.nombre) && !instalacion(c.destino)).flatMap((c) => c.trazos),
    achurados: capas
      .filter((c) => /escal|stair|achur|hatch|piso|pavim|floor/i.test(c.nombre) && !instalacion(c.destino))
      .flatMap((c) => c.trazos.filter((t) => cerrado(t) && areaDe(t.slice(0, -1)) >= 1).map((t) => t.slice(0, -1))),
  });
  const mueble = new Map(poligonos.map((p, i) => [p, porMuebles[i]]));
  let nombrados = 0;
  const propuestos = new Set<string>();
  const usados = new Set<string>();
  const prefijo = nivel < 0 ? `S${-nivel}` : `${nivel}`;
  const recintos: Recinto[] = poligonos
    .map((pol) => ({ pol, ...rotular(pol, textos) }))
    .sort((a, b) => Math.min(...a.pol.map((p) => p.y)) - Math.min(...b.pol.map((p) => p.y)) || Math.min(...a.pol.map((p) => p.x)) - Math.min(...b.pol.map((p) => p.x)))
    .map(({ pol, nombre, codigo }, i) => {
      let c = codigo && !usados.has(codigo) ? codigo : `R-${prefijo}${String(i + 1).padStart(2, "0")}`;
      while (usados.has(c)) c += "b";
      usados.add(c);
      const propuesto = !nombre && !escaleras.has(pol) ? mueble.get(pol) : null;
      const id = randomUUID();
      if (propuesto) {
        nombrados++;
        propuestos.add(id);
      }
      return { id, codigo: c, nombre: nombre ?? (escaleras.has(pol) ? "Escalera" : (propuesto ?? `Recinto ${i + 1}`)), nivel, m2: Math.max(r3(areaDe(pol)), 0.01), poligono: pol };
    });
  // Numerar los nombres propuestos que se repiten en el piso, en el orden en que se muestran: Dormitorio 1, Dormitorio 2…
  const total = new Map<string, number>();
  for (const r of recintos) if (propuestos.has(r.id)) total.set(r.nombre, (total.get(r.nombre) ?? 0) + 1);
  const vistos = new Map<string, number>();
  for (const r of recintos) {
    if (!propuestos.has(r.id) || total.get(r.nombre)! < 2) continue;
    const n = (vistos.get(r.nombre) ?? 0) + 1;
    vistos.set(r.nombre, n);
    r.nombre = `${r.nombre} ${n}`;
  }
  if (nombrados) avisos.push(`${prefijoAviso}${nombrados === 1 ? "1 recinto quedó" : `${nombrados} recintos quedaron`} con el nombre que sugieren sus muebles (baño, dormitorio, cocina…). Revísalos en «Editar plano».`);
  return { elementos, conteo, recintos };
}
