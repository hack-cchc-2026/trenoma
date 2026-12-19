/**
 * 3.23 · Pasa un plano CAD ya leído (`DibujoCad`) al `Plano` de MODUAR, para que el visor 2D/3D, los
 * hallazgos y el agente lo usen igual que uno generado desde la planilla o el IFC.
 *
 * - Cada capa del dibujo va a un destino (`destinoCapaCad` propone uno por el nombre; la persona lo cambia):
 *   muros (arquitectura y estructura) se extruyen; cañerías, canales eléctricos y ductos van como líneas a
 *   su altura típica; puertas y ventanas como líneas en el piso.
 * - Recintos: las polilíneas cerradas de las capas «recintos». Si no hay, se deducen de los muros y
 *   puertas (como en un IFC sin IfcSpace). El texto que cae dentro les da nombre y, si parece código, código.
 * - Todo queda en metros. Si el archivo no dice sus unidades, se usa `escala` o se adivina por el tamaño.
 * - El plano queda como no validado ("Propuesta · validar con profesional").
 */
import { randomUUID } from "node:crypto";
import {
  destinoCapaCad,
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
import { deducirRecintos } from "../recintos-muros.ts";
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

/** Metros por unidad del dibujo. */
function escalaDe(dibujo: DibujoCad, pedida: number | undefined, avisos: string[]): number {
  if (dibujo.en_metros) return 1;
  if (pedida) return pedida;
  const lado = Math.max(dibujo.ancho, dibujo.largo);
  // Una planta de un edificio mide entre unos metros y unos 200 m: se elige la unidad que cae ahí.
  const escala = lado > 2000 ? 0.001 : lado > 300 ? 0.01 : 1;
  const nombre = escala === 0.001 ? "milímetros" : escala === 0.01 ? "centímetros" : "metros";
  avisos.push(`El archivo no dice sus unidades: se leyó en ${nombre} por su tamaño. Si las medidas no calzan, vuelve a pasarlo indicando la unidad.`);
  return escala;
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
  const nivel = entrada.nivel;
  const altura = entrada.altura;
  const destinoDe = (nombre: string): DestinoCapaCad => entrada.capas[nombre] ?? destinoCapaCad(nombre);

  const textos = dibujo.capas.flatMap((c) => c.textos.map((t) => ({ ...t, p: { x: t.x * k, y: t.y * k } })));
  const elementos = new Map<CapaPlanoId, ElementoPlano[]>(ORDEN.map((c) => [c, []]));
  const murosDeduccion: Punto[][] = [];
  const puertasDeduccion: Punto[][] = [];
  const cerradosRecinto: Punto[][] = [];
  const resumenCapas: ResultadoPlanoCad["capas"] = [];

  for (const capa of dibujo.capas) {
    const destino = destinoDe(capa.nombre);
    let cuenta = 0;
    const agregar = (id: CapaPlanoId, e: ElementoPlano) => {
      const lista = elementos.get(id)!;
      if (lista.length >= MAX_ELEMENTOS_CAPA) return;
      lista.push(e);
      cuenta++;
    };
    const esVano = /puerta|door|ventan|window/i.test(capa.nombre);
    for (const trazo of capa.trazos) {
      const ps = aPuntos(trazo, k);
      if (ps.length < 2) continue;
      if (destino === "omitir") continue;
      if (destino === "recintos") {
        if (cerrado(ps)) cerradosRecinto.push(ps.slice(0, -1));
        continue;
      }
      if (destino === "arquitectura" || destino === "estructura") {
        if (esVano) {
          puertasDeduccion.push(...ps.slice(1).map((b, i) => franja(ps[i]!, b, ESPESOR_TRAZO)).filter((f): f is Punto[] => f !== null));
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "linea", puntos: ps });
          continue;
        }
        // Pilar dibujado como polilínea cerrada chica: se extruye entero.
        if (destino === "estructura" && cerrado(ps) && areaDe(ps) < 2 && areaDe(ps) > 0.005) {
          const pol = ps.slice(0, -1);
          murosDeduccion.push(pol);
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: pol, altura });
          continue;
        }
        for (let i = 1; i < ps.length; i++) {
          const f = franja(ps[i - 1]!, ps[i]!, ESPESOR_TRAZO);
          if (!f) continue;
          murosDeduccion.push(f);
          agregar(destino, { id: randomUUID(), nivel, base: 0, forma: "poligono", puntos: f, altura });
        }
        continue;
      }
      agregar(destino, { id: randomUUID(), nivel, base: BASE_INSTALACION[destino], forma: "linea", puntos: ps });
    }
    if (destino === "recintos") cuenta = capa.trazos.length;
    resumenCapas.push({ nombre: capa.nombre, destino, elementos: cuenta });
  }
  for (const [id, lista] of elementos) {
    if (lista.length >= MAX_ELEMENTOS_CAPA) avisos.push(`La capa ${id} tiene muchos trazos: se dejaron los primeros ${MAX_ELEMENTOS_CAPA}.`);
  }

  // Recintos: los dibujados; si no hay, deducidos de los muros.
  let poligonos = cerradosRecinto.filter((p) => areaDe(p) >= 0.5);
  if (!poligonos.length && murosDeduccion.length) {
    poligonos = deducirRecintos(murosDeduccion, puertasDeduccion, { areaMinima: 1.5 }).map((r) => r.poligono.map((q) => ({ x: r3(q.x), y: r3(q.y) })));
    if (poligonos.length) avisos.push(`No había una capa de recintos: se dedujeron ${poligonos.length} desde los muros. Revísalos y corrígelos en «Editar plano».`);
  }
  const ancho = Math.max(dibujo.ancho * k, 1);
  const largo = Math.max(dibujo.largo * k, 1);
  if (!poligonos.length) {
    poligonos = [[{ x: 0, y: 0 }, { x: r3(ancho), y: 0 }, { x: r3(ancho), y: r3(largo) }, { x: 0, y: r3(largo) }]];
    avisos.push("No se encontraron recintos cerrados: quedó uno solo con toda la planta. Dibuja las piezas en «Editar plano».");
  }
  const usados = new Set<string>();
  const prefijo = nivel < 0 ? `S${-nivel}` : `${nivel}`;
  const recintos: Recinto[] = poligonos
    .map((pol) => ({ pol, ...rotular(pol, textos) }))
    .sort((a, b) => Math.min(...a.pol.map((p) => p.y)) - Math.min(...b.pol.map((p) => p.y)) || Math.min(...a.pol.map((p) => p.x)) - Math.min(...b.pol.map((p) => p.x)))
    .map(({ pol, nombre, codigo }, i) => {
      let c = codigo && !usados.has(codigo) ? codigo : `R-${prefijo}${String(i + 1).padStart(2, "0")}`;
      while (usados.has(c)) c += "b";
      usados.add(c);
      return { id: randomUUID(), codigo: c, nombre: nombre ?? `Recinto ${i + 1}`, nivel, m2: Math.max(r3(areaDe(pol)), 0.01), poligono: pol };
    });

  // Unir con el plano que ya hay: este piso reemplaza al que tenga el mismo número.
  const previo = !entrada.reemplazar && opciones.existente ? opciones.existente : null;
  const otrosNiveles = previo ? previo.niveles.filter((n) => n.numero !== nivel) : [];
  const cotaPrevia = previo?.niveles.find((n) => n.numero === nivel)?.cota;
  const nuevoNivel: Nivel = { numero: nivel, nombre: nombreNivel(nivel), cota: r3(cotaPrevia ?? (nivel > 0 ? (nivel - 1) * altura : nivel * altura)), altura };
  const capas: CapaPlano[] = ORDEN.map((id) => ({
    id,
    elementos: [...(previo?.capas.find((c) => c.id === id)?.elementos.filter((e) => e.nivel !== nivel) ?? []), ...elementos.get(id)!],
  })).filter((c) => c.elementos.length > 0);

  const plano = Plano.parse({
    id: randomUUID(),
    empresa_id: dibujo.empresa_id,
    obra_id: dibujo.obra_id,
    ancho: r3(Math.max(ancho, previo?.ancho ?? 0)),
    largo: r3(Math.max(largo, previo?.largo ?? 0)),
    niveles: [...otrosNiveles, nuevoNivel].sort((a, b) => a.numero - b.numero),
    recintos: [...(previo?.recintos.filter((r) => r.nivel !== nivel) ?? []), ...recintos],
    capas,
    validado: false,
    creado_en: (opciones.ahora ?? new Date()).toISOString(),
  });
  return { plano, capas: resumenCapas, avisos };
}
