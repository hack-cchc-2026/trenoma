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
  ubicarInstalaciones,
} from "@trenoma/contracts";
import { nombreNivel } from "../generador.ts";
import { areaDe } from "../ifc.ts";
import { detectarEscaleras } from "./escaleras.ts";
import { murosDobles } from "./muros.ts";
import { CAPA_ELECTRODOMESTICOS, CAPA_MUEBLES, nombresPorMuebles } from "./muebles.ts";
import { centro, dentroDe as dentroPlanta, detectarPlantas, type Planta } from "./plantas.ts";
import { deducirRecintosCad } from "./recintos-cad.ts";
import { instalacionesDelPiso, listaEquipos, type SimboloM } from "./instalaciones-cad.ts";
import { redondear, maximo, minimo } from "../util.ts";

/** Espesor con que se dibuja un muro trazado como línea. */
export const ESPESOR_TRAZO = 0.06;
/** Tope de elementos por capa, para que el visor no se ahogue con planos enormes. */
export const MAX_ELEMENTOS_CAPA = 6000;

const r3 = (n: number) => redondear(n, 3);
const ORDEN: CapaPlanoId[] = ["arquitectura", "estructura", "electrica", "sanitaria", "clima", "gas"];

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

const diagonal = (ps: Punto[]) => Math.hypot(maximo(ps.map((p) => p.x)) - minimo(ps.map((p) => p.x)), maximo(ps.map((p) => p.y)) - minimo(ps.map((p) => p.y)));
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
/** Textos que no son nombre de pieza: cotas, niveles (N.P.T. +0,00), áreas, escalas, fórmulas. */
const NO_NOMBRE = /^[+\-±]?\s*\d|^n\.?\s*p\.?\s*t|^npt|^esc(ala)?\b|^scale|=|ø|^\d|^[^a-záéíóúñ]*$/i;
const esNombre = (t: string) => !SOLO_NUMERO.test(t) && !CODIGO.test(t) && !NO_NOMBRE.test(t) && t.length >= 2;

type TextoM = TextoCad & { p: Punto };
/** Capas de instalaciones aunque vayan a «omitir» (ELEC_TEXTOS, SANIT-NOTAS…): sus textos no nombran piezas. */
const CAPA_INSTALACION = /elec|ilumin|alumbr|enchuf|fuerza|tablero|canaliz|luminar|circuit|sanit|agua|alcant|desag|(^|[^a-z])gas([^a-z]|$)|clima|hvac|ventil|ducto|^[epm][-_ ]/i;

/**
 * Nombre y código para un recinto con los textos que caen dentro. El nombre puede venir en varias líneas
 * («CUARTO CON» / «CAMA»): se juntan las que están una bajo otra, del mismo alto. El código solo vale si no
 * se repite en el piso (un «C4» en cada pieza es un circuito, no un recinto).
 */
function rotular(pol: Punto[], textos: TextoM[], codigosUnicos: Set<string>): { nombre: string | null; codigo: string | null } {
  const adentro = textos.filter((t) => dentro(t.p, pol)).sort((a, b) => b.alto - a.alto);
  const codigo = adentro.find((t) => CODIGO.test(t.texto.trim()) && codigosUnicos.has(t.texto.trim().toUpperCase()))?.texto.trim().replace(/[_ ]/, "-") ?? null;
  const nombres = adentro.filter((t) => esNombre(t.texto.trim()));
  let nombre: string | null = null;
  if (nombres.length) {
    const alto = nombres[0]!.alto;
    const grandes = nombres.filter((t) => t.alto >= alto * 0.65).sort((a, b) => a.p.y - b.p.y);
    // Desde la línea de más arriba, se siguen las que vienen justo debajo (y hacia abajo en el plano).
    const lineas = [grandes[0]!];
    for (let i = 0; i < 2; i++) {
      const u = lineas.at(-1)!;
      const sig = grandes.find((t) => !lineas.includes(t) && t.p.y > u.p.y && t.p.y - u.p.y <= u.alto * 2 && Math.abs(t.p.x - u.p.x) <= u.alto * 6);
      if (!sig) break;
      lineas.push(sig);
    }
    nombre = lineas.map((t) => t.texto.trim()).join(" ");
  }
  return { nombre: nombre ? nombre.slice(0, 80) : null, codigo: codigo ? codigo.toUpperCase().slice(0, 20) : null };
}

/** Códigos que aparecen una sola vez entre los textos. */
function codigosUnicos(textos: TextoM[]): Set<string> {
  const cuenta = new Map<string, number>();
  for (const t of textos) {
    const c = t.texto.trim().toUpperCase();
    if (CODIGO.test(c)) cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
  }
  return new Set([...cuenta].filter(([, n]) => n === 1).map(([c]) => c));
}

/** Un punto que cae dentro del polígono (el centro de la fila del medio). */
function puntoInterior(pol: Punto[]): Punto {
  const ys = pol.map((p) => p.y);
  const y = (minimo(ys) + maximo(ys)) / 2 + 1e-6;
  const xs: number[] = [];
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
  }
  xs.sort((u, v) => u - v);
  return xs.length >= 2 ? { x: (xs[0]! + xs[1]!) / 2, y } : { x: pol[0]!.x, y: pol[0]!.y };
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
    simbolos: (c.simbolos ?? []).map((s) => ({ bloque: s.bloque, p: { x: s.x * k, y: s.y * k }, ancho: s.ancho * k, largo: s.largo * k, anidado: s.anidado })),
  }));

  // Plantas lado a lado: cada una va a su piso, alineada sobre la primera. Las elevaciones y cortes, fuera.
  const muros = capasM.filter((c) => c.destino === "arquitectura" || c.destino === "estructura").map((c) => c.trazos);
  const una: Planta[] = [{ eje: "x", desde: -Infinity, hasta: Infinity, dx: 0, dy: 0, alineada: "primera" }];
  const detectadas = entrada.separar_plantas ? detectarPlantas(muros, { textos: capasM.flatMap((c) => c.textos) }) : { plantas: una, descartadas: [] };
  let plantas = detectadas.plantas;
  if (entrada.nivel + plantas.length - 1 > 99) plantas = una;
  if (detectadas.descartadas.length && plantas !== una) {
    const lista = detectadas.descartadas.slice(0, 4).join(", ") + (detectadas.descartadas.length > 4 ? "…" : "");
    avisos.push(`Se dejaron fuera ${detectadas.descartadas.length === 1 ? "1 vista que no es planta" : `${detectadas.descartadas.length} vistas que no son planta`}: ${lista}.`);
  }
  let porPlanta: CapaMetros[][] = plantas.map((pl) =>
    capasM.map((c) => ({
      ...c,
      trazos: c.trazos.filter((t) => dentroPlanta(centro(t), pl.eje, pl.desde, pl.hasta)).map((t) => t.map((p) => ({ x: p.x + pl.dx, y: p.y + pl.dy }))),
      textos: c.textos.filter((t) => dentroPlanta(t.p, pl.eje, pl.desde, pl.hasta)).map((t) => ({ ...t, p: { x: t.p.x + pl.dx, y: t.p.y + pl.dy } })),
      simbolos: c.simbolos.filter((s) => dentroPlanta(s.p, pl.eje, pl.desde, pl.hasta)).map((s) => ({ ...s, p: { x: s.p.x + pl.dx, y: s.p.y + pl.dy } })),
    })),
  );
  // El plano parte en la esquina de lo que se usa (sin rótulo, cotas ni notas alrededor) y mide eso.
  let ancho = Math.max(dibujo.ancho * k, 1);
  let largo = Math.max(dibujo.largo * k, 1);
  const usados = porPlanta.flatMap((cs) => cs.filter((c) => c.destino !== "omitir").flatMap((c) => c.trazos.flat()));
  if (usados.length) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    for (const p of usados) {
      if (p.x < mx) mx = p.x;
      if (p.y < my) my = p.y;
      if (p.x > Mx) Mx = p.x;
      if (p.y > My) My = p.y;
    }
    const mover = (p: Punto) => ({ x: r3(p.x - mx), y: r3(p.y - my) });
    porPlanta = porPlanta.map((cs) =>
      cs.map((c) => ({ ...c, trazos: c.trazos.map((t) => t.map(mover)), textos: c.textos.map((t) => ({ ...t, p: mover(t.p) })), simbolos: c.simbolos.map((s) => ({ ...s, p: mover(s.p) })) })),
    );
    ancho = Math.max(Mx - mx, 1);
    largo = Math.max(My - my, 1);
  }
  if (plantas.length > 1) {
    const pisos = plantas.map((_, i) => entrada.nivel + i);
    const porTitulo = plantas.every((p) => p.titulo);
    const lados = plantas[0]!.eje === "x" ? ["izquierda", "derecha"] : ["arriba", "abajo"];
    const como = plantas.every((p) => p.alineada !== "esquina") ? "por la escalera" : plantas.some((p) => p.alineada === "escalera") ? "por la escalera o por la esquina de los muros" : "por la esquina de los muros";
    const orden = porTitulo
      ? plantas.map((p, i) => `«${p.titulo}» → ${nombreNivel(pisos[i]!).toLowerCase()}`).join(", ")
      : `${pisos.map((n) => nombreNivel(n).toLowerCase()).join(", ").replace(/, ([^,]*)$/, " y $1")} (de ${lados[0]} a ${lados[1]})`;
    avisos.push(
      `El dibujo trae ${plantas.length} plantas: ${orden}, alineadas ${como}. Si el orden no es ese, usa «Subir este piso» o «Bajar este piso» en «Editar plano», o pasa el CAD sin separar plantas.`,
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

  const plano = ubicarInstalaciones(Plano.parse({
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
  }));
  // Los recintos salen con id nuevo y, si el dibujo no trae los códigos como texto, con códigos según su
  // orden en pantalla: los hallazgos se ubican por código, así que se avisa qué códigos dejan de existir.
  if (opciones.existente) {
    const codigos = new Set(plano.recintos.map((r) => r.codigo));
    const perdidos = opciones.existente.recintos.filter((r) => (entrada.reemplazar || nuevos.has(r.nivel)) && !codigos.has(r.codigo)).map((r) => r.codigo);
    if (perdidos.length) {
      const lista = perdidos.slice(0, 6).join(", ") + (perdidos.length > 6 ? "…" : "");
      avisos.push(
        `${perdidos.length === 1 ? "1 código de recinto del plano anterior ya no está" : `${perdidos.length} códigos de recinto del plano anterior ya no están`} (${lista}): los hallazgos ubicados en ${perdidos.length === 1 ? "él" : "ellos"} quedarán sin ubicar en el plano hasta que los vuelvas a ubicar.`,
      );
    }
  }
  return { plano, capas: resumenCapas, avisos, pisos: niveles.map((n) => n.numero) };
}

interface CapaMetros {
  nombre: string;
  destino: DestinoCapaCad;
  trazos: Punto[][];
  textos: TextoM[];
  /** 3.25: bloques insertados (luminarias, enchufes, artefactos…). */
  simbolos: SimboloM[];
}

/** Un piso: muros, instalaciones y recintos de las capas de una planta (ya en metros y en su lugar). */
function pisoDesdeCapas(capas: CapaMetros[], nivel: number, altura: number, tamaño: { ancho: number; largo: number }, prefijoAviso: string, avisos: string[]) {
  // Para nombrar recintos no sirven los textos de instalaciones (circuitos, diámetros) ni las cotas.
  const textos = capas.filter((c) => !["electrica", "sanitaria", "clima", "gas"].includes(c.destino) && !/cota|dim/i.test(c.nombre) && !CAPA_INSTALACION.test(c.nombre)).flatMap((c) => c.textos);
  const unicos = codigosUnicos(textos);
  const elementos = new Map<CapaPlanoId, ElementoPlano[]>(ORDEN.map((c) => [c, []]));
  const conteo = new Map<string, number>();
  /** Trazos que separan piezas: muros, pilares, puertas y ventanas. Escaleras y achurados no. */
  const trazosDeduccion: Punto[][] = [];
  const cerradosRecinto: Punto[][] = [];
  /** Trazos de arquitectura y estructura, por capa: ahí se buscan las escaleras. */
  const trazosPorCapa: Punto[][][] = [];
  const nombresPorCapa: string[] = [];

  for (const capa of capas) {
    const destino = capa.destino;
    let cuenta = 0;
    const agregar = (id: CapaPlanoId, e: ElementoPlano) => {
      const lista = elementos.get(id)!;
      if (lista.length >= MAX_ELEMENTOS_CAPA) return;
      lista.push(e);
      cuenta++;
    };
    const esVano = /puerta|door|ventan|window|escal|stair|abertura|carpinter|cancel|vidrio|cristal|vano|glaz/i.test(capa.nombre);
    const separa = !/escal|stair|achur|hatch|piso|pavim|floor/i.test(capa.nombre);
    const deCapa: Punto[][] = [];
    const paraMuros: Punto[][] = [];
    if (destino === "arquitectura" || destino === "estructura") {
      trazosPorCapa.push(deCapa);
      nombresPorCapa.push(capa.nombre);
    }
    const esPuerta = /puerta|door|abertura|carpinter/i.test(capa.nombre);
    for (const ps of capa.trazos) {
      if (destino === "omitir") continue;
      if (destino === "recintos") {
        if (cerrado(ps)) cerradosRecinto.push(ps.slice(0, -1));
        continue;
      }
      if (destino === "arquitectura" || destino === "estructura") {
        deCapa.push(ps);
        // De escaleras y achurados solo separan su contorno y sus líneas largas, no el relleno ni los peldaños.
        // El arco grande de un portón (garaje) cruza la pieza: no la separa. El de una puerta normal sí cierra el vano.
        const portón = esPuerta && ps.length >= 5 && !cerrado(ps) && diagonal(ps) > 1.8;
        if (!portón && (separa || (cerrado(ps) && largoDe(ps) > 4) || largoDe(ps) > 2)) trazosDeduccion.push(ps);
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
        paraMuros.push(ps);
        continue;
      }
      // Instalaciones: las arma `instalacionesDelPiso` (3.25), con su tipo y sus equipos.
    }
    // Muros: las dos caras de un muro (líneas paralelas cercanas) van como un solo sólido con su grosor.
    if (paraMuros.length && (destino === "arquitectura" || destino === "estructura")) {
      const { solidos, sueltos } = murosDobles(paraMuros);
      for (const pol of solidos) agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: pol, altura });
      for (const [a, b] of sueltos) {
        const f = franja(a, b, ESPESOR_TRAZO);
        if (f) agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: f, altura });
      }
    }
    if (destino === "recintos") cuenta = capa.trazos.length;
    conteo.set(capa.nombre, cuenta);
  }
  // 3.25 · Instalaciones: equipos (símbolos y figuras chicas) y redes con su tipo.
  const inst = instalacionesDelPiso(capas, nivel, altura, MAX_ELEMENTOS_CAPA);
  for (const [id, lista] of inst.elementos) elementos.get(id)!.push(...lista);
  for (const [nombre, n] of inst.conteo) conteo.set(nombre, (conteo.get(nombre) ?? 0) + n);
  if (inst.porRotulo) avisos.push(`${prefijoAviso}${inst.porRotulo === 1 ? "1 equipo salió" : `${inst.porRotulo} equipos salieron`} de su rótulo en el dibujo («tarja», «freidora»…), no de un plano de instalaciones: revisa su lugar.`);
  if (inst.equipos.has("Equipo de cocción")) avisos.push(`${prefijoAviso}Los equipos de cocción quedaron en la capa gas: el plano no dice si son a gas o eléctricos.`);
  if (inst.equipos.size) avisos.push(`${prefijoAviso}Instalaciones reconocidas, cada una en su recinto: ${listaEquipos(inst.equipos)}.`.replace(/….$/, "…"));
  for (const [id, lista] of elementos) {
    if (lista.length >= MAX_ELEMENTOS_CAPA) avisos.push(`${prefijoAviso}La capa ${id} tiene muchos trazos: se dejaron los primeros ${MAX_ELEMENTOS_CAPA}.`);
  }

  // Recintos: los dibujados; si no hay, deducidos de los muros. Si hay dibujados pero faltan piezas (una capa
  // de recintos a medias), se suman las deducidas que no pisan a ninguna dibujada.
  const dibujados = cerradosRecinto.filter((p) => areaDe(p) >= 0.5);
  let poligonos = [...dibujados];
  const escaleras = new Set<Punto[]>();
  if (trazosDeduccion.length) {
    const deducidos = deducirRecintosCad(trazosDeduccion, { fijas: detectarEscaleras(trazosPorCapa, {}, nombresPorCapa).map((e) => ({ poligono: e.poligono, alargar: e.corre })) });
    const nuevos = dibujados.length
      ? deducidos.filter((r) => r.m2 >= 2 && !dibujados.some((p) => dentro(puntoInterior(r.poligono), p)) && !dibujados.some((p) => dentro(puntoInterior(p), r.poligono)))
      : deducidos;
    poligonos.push(...nuevos.map((r) => r.poligono));
    for (const r of nuevos) if (r.fija !== undefined) escaleras.add(r.poligono);
    const conEscaleras = escaleras.size ? ` (${escaleras.size === 1 ? "1 es escalera" : `${escaleras.size} son escaleras`})` : "";
    if (!dibujados.length && nuevos.length)
      avisos.push(`${prefijoAviso}No había una capa de recintos: se dedujeron ${nuevos.length}${conEscaleras} desde los muros, puertas y ventanas. Revísalos y corrígelos en «Editar plano».`);
    else if (nuevos.length)
      avisos.push(`${prefijoAviso}La capa de recintos tenía ${dibujados.length}; se sumaron ${nuevos.length}${conEscaleras} que faltaban, deducidos desde los muros. Revísalos en «Editar plano».`);
  }
  if (!poligonos.length) {
    const ps = capas.filter((c) => c.destino !== "omitir").flatMap((c) => c.trazos.flat());
    const [x0, y0, x1, y1] = ps.length
      ? [minimo(ps.map((p) => p.x)), minimo(ps.map((p) => p.y)), maximo(ps.map((p) => p.x)), maximo(ps.map((p) => p.y))]
      : [0, 0, tamaño.ancho, tamaño.largo];
    const [ax, ay, bx, by] = x1 - x0 >= 0.5 && y1 - y0 >= 0.5 ? [x0, y0, x1, y1] : [0, 0, tamaño.ancho, tamaño.largo];
    poligonos = [[{ x: r3(ax), y: r3(ay) }, { x: r3(bx), y: r3(ay) }, { x: r3(bx), y: r3(by) }, { x: r3(ax), y: r3(by) }]];
    avisos.push(`${prefijoAviso}No se encontraron recintos cerrados: quedó uno solo con toda la planta. Dibuja las piezas en «Editar plano».`);
  }
  // Nombre propuesto por los muebles, para los recintos sin texto adentro.
  const instalacion = (d: DestinoCapaCad) => d === "electrica" || d === "sanitaria" || d === "clima" || d === "gas";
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
    .map((pol) => ({ pol, ...rotular(pol, textos, unicos) }))
    .sort((a, b) => minimo(a.pol.map((p) => p.y)) - minimo(b.pol.map((p) => p.y)) || minimo(a.pol.map((p) => p.x)) - minimo(b.pol.map((p) => p.x)))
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
