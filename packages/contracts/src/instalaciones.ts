/**
 * 3.25 · Instalaciones eléctricas, sanitarias y de clima del plano: qué es cada elemento (`tipo`) y en qué
 * recinto está (`recintos`). Lo usan PLANO (al leer un CAD o un IFC), la web (visor) y, si hace falta, el agente.
 *
 * - `tipoInstalacion` reconoce el tipo por un nombre: capa del CAD, nombre de bloque, texto del dibujo o
 *   clase y nombre de un elemento IFC. Nombres comunes en Chile y en inglés.
 * - `recintosDeElemento` y `ubicarInstalaciones` ubican cada elemento en su recinto (mismo piso): un equipo
 *   por su centro, una cañería o un cable por los recintos que recorre. Lo que cae en un muro va al recinto
 *   más cercano (hasta `TOLERANCIA_RECINTO`).
 * - `instalacionesPorRecinto` resume, por recinto, qué equipos hay y cuántos metros de cada red.
 */
import type { ElementoPlano, Plano, Punto, Recinto } from "./plano.ts";

export const ESPECIALIDADES_INSTALACION = ["electrica", "sanitaria", "clima", "gas"] as const;
export type EspecialidadInstalacion = (typeof ESPECIALIDADES_INSTALACION)[number];

export const esEspecialidad = (capa: string): capa is EspecialidadInstalacion => (ESPECIALIDADES_INSTALACION as readonly string[]).includes(capa);

export const NOMBRE_ESPECIALIDAD_INSTALACION: Record<EspecialidadInstalacion, string> = { electrica: "Eléctrica", sanitaria: "Sanitaria", clima: "Clima", gas: "Gas" };

/** Forma del elemento: una red (cañería, cable, ducto) o un equipo puntual (luminaria, WC, rejilla). */
export type FormaInstalacion = "linea" | "equipo";

/** Tipo cuando el nombre no dice nada más. */
export const TIPO_GENERICO: Record<EspecialidadInstalacion, Record<FormaInstalacion, string>> = {
  electrica: { linea: "Circuito eléctrico", equipo: "Equipo eléctrico" },
  sanitaria: { linea: "Cañería", equipo: "Punto sanitario" },
  clima: { linea: "Ducto", equipo: "Equipo de clima" },
  gas: { linea: "Red de gas", equipo: "Artefacto a gas" },
};

interface Regla {
  especialidad: EspecialidadInstalacion;
  re: RegExp;
  linea?: string;
  equipo?: string;
  /** Solo cuenta si ya se sabe la especialidad (palabras demasiado comunes, como «caja»). */
  conEspecialidad?: boolean;
}

/** De lo más específico a lo más general. Se compara contra el nombre sin tildes, en minúsculas y con `_-./` como espacios. */
const REGLAS: Regla[] = [
  // Eléctrica
  { especialidad: "electrica", re: /\b(tablero|td[aflc]?|tdal|tdfa|tg|tgaux|panel electrico|distribution board|switchboard|electrical panel|panelboard)\b/, linea: "Alimentador", equipo: "Tablero eléctrico" },
  { especialidad: "electrica", re: /\b(empalme|medidor electrico|medidor de luz|electric meter)\b/, linea: "Alimentador", equipo: "Empalme y medidor" },
  { especialidad: "electrica", re: /\b(interruptor|interruptores|apagador|switch|pulsador|conmutador|dimmer)\b/, equipo: "Interruptor" },
  { especialidad: "electrica", re: /(enchufe|tomacorriente|socket|outlet|receptacle|\bfuerza\b)/, linea: "Circuito de enchufes", equipo: "Enchufe" },
  { especialidad: "electrica", re: /(luminaria|lumin|lampara|\blight|\blamp|alumbr|ilumin|\bfoco|aplique|downlight|plafon|\bspot\b|fluorescente|\bled\b)/, linea: "Circuito de alumbrado", equipo: "Luminaria" },
  { especialidad: "electrica", re: /(corrientes? debiles|c debiles|\bdatos\b|\bdata\b|rj ?45|\bvoz\b|telefon|\btv\b|cctv|camara ip|wifi|access point|citofon|portero|intercom|alarma|detector|parlante|speaker)/, linea: "Corrientes débiles", equipo: "Punto de corrientes débiles" },
  { especialidad: "electrica", re: /(caja de derivacion|caja derivacion|junction box|\bcaja\b)/, equipo: "Caja de derivación", conEspecialidad: true },
  { especialidad: "electrica", re: /(canaliz|bandeja|escalerilla|cable tray|conduit|\bcable|\bcablea)/, linea: "Canalización" },
  { especialidad: "electrica", re: /(generador|grupo electrogeno|\bups\b|inversor|transformador|fotovolt|panel solar)/, equipo: "Equipo eléctrico" },
  // Sanitaria: artefactos
  { especialidad: "sanitaria", re: /(\bwc\b|inodoro|excusado|\btaza\b|toilet|water ?closet)/, equipo: "WC" },
  { especialidad: "sanitaria", re: /(lavamanos|lavatorio|wash ?basin|\blav\b|lavabo)/, equipo: "Lavamanos" },
  { especialidad: "sanitaria", re: /(dish ?wash|lavavajilla|lava ?vajilla|lavaloza)/, equipo: "Lavavajillas" },
  { especialidad: "sanitaria", re: /(lavaplatos|lavaplato|fregadero|lava platos|kitchen sink|\bsink\b|\btarj(a|ita)|lava ?fondos)/, equipo: "Lavaplatos" },
  { especialidad: "sanitaria", re: /(ducha|shower|receptaculo|regadera)/, equipo: "Ducha" },
  { especialidad: "sanitaria", re: /(\btina\b|banera|bath ?tub|\bbath\b)/, equipo: "Tina" },
  { especialidad: "sanitaria", re: /\bbide/, equipo: "Bidé" },
  { especialidad: "sanitaria", re: /(urinario|urinal|mingitorio)/, equipo: "Urinario" },
  { especialidad: "sanitaria", re: /(lavadero|lavadora|washing machine|lavarropa)/, equipo: "Lavadero" },
  { especialidad: "sanitaria", re: /(calefont|calentador|termo ?tanque|\btermo\b|water heater)/, linea: "Agua caliente", equipo: "Calefont o termo" },
  { especialidad: "sanitaria", re: /(medidor de agua|medidor agua|remarcador|water meter)/, linea: "Agua potable", equipo: "Medidor de agua" },
  { especialidad: "sanitaria", re: /(llave de paso|llave paso|valvula|\bvalve|\bllave\b)/, equipo: "Llave de paso" },
  { especialidad: "sanitaria", re: /(camara de inspeccion|camara inspeccion|\bci\b|manhole|inspection chamber|\bcamara\b)/, linea: "Alcantarillado", equipo: "Cámara de inspección" },
  { especialidad: "sanitaria", re: /(pileta|sumidero|rejilla de piso|floor drain|desague de piso)/, linea: "Alcantarillado", equipo: "Pileta o sumidero" },
  // Sanitaria: redes
  { especialidad: "sanitaria", re: /(red humeda|red seca|incendio|sprinkler|rociador|\bgrifo\b|\bfire\b)/, linea: "Red contra incendio", equipo: "Red contra incendio" },
  { especialidad: "sanitaria", re: /(aguas? lluvias?|\ball\b|pluvial|bajada|canaleta|\brain|storm)/, linea: "Aguas lluvia", equipo: "Bajada de aguas lluvia" },
  { especialidad: "sanitaria", re: /(agua caliente|\bac\b|\bacs\b|\bapc\b|hot water|\bdhw\b)/, linea: "Agua caliente" },
  { especialidad: "sanitaria", re: /(agua fria|\baf\b|\bapf\b|cold water|\bdcw\b)/, linea: "Agua fría" },
  { especialidad: "sanitaria", re: /(agua potable|\bap\b|potable|arranque|domestic water)/, linea: "Agua potable" },
  { especialidad: "sanitaria", re: /(alcantarill|\balc\b|aguas servidas|servidas|desag|descarga|sewer|\bwaste|\bdrain|\bsoil\b|\bpvc\b|ventilacion sanitaria)/, linea: "Alcantarillado", equipo: "Punto de desagüe" },
  { especialidad: "sanitaria", re: /(\bagua|\bwater|sanit|plumb|hidra|tuber|caner|\bpipe)/, linea: "Cañería", equipo: "Punto sanitario" },
  // Gas (antes que clima: «caldera a gas» y «calefactor a gas» son de gas)
  { especialidad: "gas", re: /(medidor de gas|medidor gas|gas meter|remarcador de gas|\bmedidor\b)/, linea: "Red de gas", equipo: "Medidor de gas", conEspecialidad: true },
  { especialidad: "gas", re: /(medidor de gas|medidor gas|gas meter)/, equipo: "Medidor de gas" },
  { especialidad: "gas", re: /(regulador|regulator)/, equipo: "Regulador de gas", conEspecialidad: true },
  { especialidad: "gas", re: /(llave de gas|valvula de gas|gas valve|\bllave\b|valvula|\bvalve)/, equipo: "Llave de gas", conEspecialidad: true },
  { especialidad: "gas", re: /(cocina a gas|encimera a gas|gas (cooktop|range|stove))/, equipo: "Cocina a gas" },
  { especialidad: "gas", re: /(cocina|encimera|anafe|hornalla|cooktop|\brange\b|\bstove\b|\bhorno\b)/, equipo: "Cocina a gas", conEspecialidad: true },
  { especialidad: "gas", re: /(calefont|calentador|termo)/, equipo: "Calefont a gas", conEspecialidad: true },
  { especialidad: "gas", re: /(caldera|boiler|estufa|calefactor|heater)/, equipo: "Caldera o calefactor a gas", conEspecialidad: true },
  { especialidad: "gas", re: /(cilindro|estanque|tanque|\btank\b|balon)/, equipo: "Cilindro o estanque de gas", conEspecialidad: true },
  { especialidad: "gas", re: /(gas natural|\bgn\b|natural gas)/, linea: "Gas natural", equipo: "Artefacto a gas" },
  { especialidad: "gas", re: /(gas licuado|\bglp\b|\blpg\b|propano|propane)/, linea: "Gas licuado", equipo: "Artefacto a gas" },
  { especialidad: "gas", re: /(\bgas\b|\bgl\b)/, linea: "Red de gas", equipo: "Artefacto a gas" },
  // Equipos de cocina industrial y de frío (restaurantes, casinos): se reconocen por su bloque o su rótulo.
  { especialidad: "electrica", re: /(\brefri\b|refrigerador|nevera|freezer|congelador|\bcooler|low ?boy|maquina de hielo|fabricadora de hielo|\bhielo\b|frigobar|camara de frio|walk ?in)/, equipo: "Equipo de refrigeración" },
  { especialidad: "gas", re: /(estufon|estufa industrial|cocina industrial|\bplancha\b|parrilla|freidora|\bhorno\b|salamandra|\bgrill|griddle|fryer|\boven\b|marmita|\bwok\b)/, equipo: "Equipo de cocción" },
  // Clima
  { especialidad: "clima", re: /(\bsplit|evaporadora|condensadora|fan ?coil|\bvrv\b|\bvrf\b|unidad (interior|exterior)|cassette|chiller|bomba de calor|heat pump|\bahu\b|\buma\b|manejadora|roof ?top|aire acondicionado|air condition|unitary)/, linea: "Cañería de refrigerante", equipo: "Equipo de aire acondicionado" },
  { especialidad: "clima", re: /(rejilla|difusor|grille|diffuser|celosia|air terminal|louver|retorno de aire|\breturn\b)/, equipo: "Rejilla o difusor" },
  { especialidad: "clima", re: /(extrac|exhaust|campana)/, linea: "Ducto de extracción", equipo: "Extractor" },
  { especialidad: "clima", re: /(inyecc|inyector|\bsupply\b)/, linea: "Ducto de inyección", equipo: "Inyector" },
  { especialidad: "clima", re: /(\bfan\b|ventilador)/, equipo: "Ventilador" },
  { especialidad: "clima", re: /(radiador|calefactor|estufa|heater|losa radiante|piso radiante|caldera|boiler|calefacc|\bcalef)/, linea: "Calefacción", equipo: "Calefactor" },
  { especialidad: "clima", re: /(refrigerante|frigor)/, linea: "Cañería de refrigerante" },
  { especialidad: "clima", re: /(ducto|\bduct|\bdct\b)/, linea: "Ducto", equipo: "Ducto" },
];

/** Nombre sin tildes, en minúsculas, con separadores como espacios: «E-ILUMINACIÓN_1» → «e iluminacion 1». */
export function normalizarNombre(nombre: string): string {
  return nombre
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_\-./\\|:;,()[\]{}#*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TipoInstalacion {
  especialidad: EspecialidadInstalacion;
  tipo: string;
}

/**
 * Tipo de instalación que dice un nombre (capa, bloque, texto o elemento IFC), o null si no dice nada.
 * Con `especialidad` solo se buscan tipos de esa especialidad (una capa «AC» de sanitaria es agua caliente).
 * Varios nombres se prueban en orden: el primero que dice algo gana (p. ej. el bloque antes que la capa).
 */
export function tipoInstalacion(nombres: string | readonly (string | null | undefined)[], forma: FormaInstalacion, especialidad?: EspecialidadInstalacion): TipoInstalacion | null {
  const lista = (typeof nombres === "string" ? [nombres] : nombres).filter((n): n is string => !!n && n.trim() !== "").map(normalizarNombre);
  for (const n of lista) {
    for (const r of REGLAS) {
      if (especialidad ? r.especialidad !== especialidad : r.conEspecialidad) continue;
      const tipo = r[forma];
      if (tipo && r.re.test(n)) return { especialidad: r.especialidad, tipo };
    }
  }
  return null;
}

/** Tipo que se muestra de un elemento: el suyo o el genérico de su capa. */
export function tipoDeElemento(capa: EspecialidadInstalacion, e: ElementoPlano): string {
  return e.tipo ?? TIPO_GENERICO[capa][e.forma === "linea" ? "linea" : "equipo"];
}

// ── Ubicación en recintos ─────────────────────────────────────────────────────

/** Distancia máxima a un recinto para lo que cae en un muro o justo afuera (metros). */
export const TOLERANCIA_RECINTO = 0.6;
/** Cada cuánto se mira por dónde pasa una línea (metros). */
const PASO = 0.2;

export function dentroDePoligono(p: Punto, pol: readonly Punto[]): boolean {
  let adentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro;
  }
  return adentro;
}

function distanciaABorde(p: Punto, pol: readonly Punto[]): number {
  let d = Infinity;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[j]!;
    const b = pol[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = dx * dx + dy * dy;
    const t = L > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return d;
}

interface RecintoCaja {
  r: Recinto;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const cajas = (recintos: readonly Recinto[]): RecintoCaja[] =>
  recintos.map((r) => {
    const xs = r.poligono.map((p) => p.x);
    const ys = r.poligono.map((p) => p.y);
    return { r, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });

/** Recinto donde cae el punto; si cae en un muro o afuera, el más cercano hasta la tolerancia. */
function recintoDelPunto(p: Punto, lista: RecintoCaja[]): Recinto | null {
  let cerca: Recinto | null = null;
  let dmin = TOLERANCIA_RECINTO;
  // Si dos recintos se pisan (uno dentro de otro), gana el más chico.
  let adentro: Recinto | null = null;
  for (const c of lista) {
    if (p.x < c.x0 - TOLERANCIA_RECINTO || p.x > c.x1 + TOLERANCIA_RECINTO || p.y < c.y0 - TOLERANCIA_RECINTO || p.y > c.y1 + TOLERANCIA_RECINTO) continue;
    if (dentroDePoligono(p, c.r.poligono)) {
      if (!adentro || c.r.m2 < adentro.m2) adentro = c.r;
      continue;
    }
    if (adentro) continue;
    const d = distanciaABorde(p, c.r.poligono);
    if (d < dmin) {
      dmin = d;
      cerca = c.r;
    }
  }
  return adentro ?? cerca;
}

const centro = (ps: readonly Punto[]): Punto => {
  // El primer punto se repite en polígonos cerrados a mano: no pesa doble.
  const lista = ps.length > 3 && ps[0]!.x === ps.at(-1)!.x && ps[0]!.y === ps.at(-1)!.y ? ps.slice(0, -1) : ps;
  return { x: lista.reduce((s, p) => s + p.x, 0) / lista.length, y: lista.reduce((s, p) => s + p.y, 0) / lista.length };
};

/** Puntos a lo largo de una línea, uno al medio de cada tramo de `PASO`, con el largo que representa cada uno. */
function muestras(ps: readonly Punto[]): { p: Punto; largo: number }[] {
  const out: { p: Punto; largo: number }[] = [];
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1]!;
    const b = ps[i]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L <= 0) continue;
    const n = Math.max(1, Math.ceil(L / PASO));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      out.push({ p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, largo: L / n });
    }
  }
  return out;
}

/**
 * Metros de la línea dentro de cada recinto de su piso (en un equipo, el recinto de su centro, con 0 m).
 * El orden es de más a menos metros; lo que no cae en ningún recinto no aparece.
 */
export function tramosPorRecinto(e: ElementoPlano, recintos: readonly Recinto[]): Map<string, number> {
  const lista = cajas(recintos.filter((r) => r.nivel === e.nivel));
  const out = new Map<string, number>();
  if (!lista.length) return out;
  if (e.forma === "poligono") {
    const r = recintoDelPunto(centro(e.puntos), lista);
    if (r) out.set(r.id, 0);
    return out;
  }
  for (const { p, largo } of muestras(e.puntos)) {
    const r = recintoDelPunto(p, lista);
    if (r) out.set(r.id, (out.get(r.id) ?? 0) + largo);
  }
  return new Map([...out].sort((a, b) => b[1] - a[1]));
}

/** Recintos donde está el elemento: primero el que tiene la mayor parte. */
export function recintosDeElemento(e: ElementoPlano, recintos: readonly Recinto[]): string[] {
  return [...tramosPorRecinto(e, recintos).keys()];
}

/** El mismo plano con `recintos` calculado en cada elemento de las capas de instalaciones. */
export function ubicarInstalaciones<P extends Plano>(plano: P): P {
  return {
    ...plano,
    capas: plano.capas.map((c) =>
      esEspecialidad(c.id) ? { ...c, elementos: c.elementos.map((e) => ({ ...e, recintos: recintosDeElemento(e, plano.recintos) })) } : c,
    ),
  };
}

// ── Resumen por recinto ───────────────────────────────────────────────────────

export interface InstalacionesEspecialidad {
  especialidad: EspecialidadInstalacion;
  /** Equipos por tipo: «Luminaria» × 2. */
  equipos: { tipo: string; cantidad: number }[];
  /** Metros de red por tipo dentro del recinto: «Agua fría» 3,2 m. */
  redes: { tipo: string; metros: number }[];
  /** Ids de los elementos de esta especialidad que están (en parte) en el recinto. */
  elementos: string[];
}

/**
 * Qué instalaciones hay en cada recinto, por especialidad, en el orden eléctrica, sanitaria, clima.
 * Usa `recintos` del elemento si viene y si no lo calcula. Los metros salen de lo que la línea recorre
 * dentro del recinto. Las especialidades sin nada no aparecen.
 */
export function instalacionesPorRecinto(plano: Plano, nivel?: number): Map<string, InstalacionesEspecialidad[]> {
  type Acum = { equipos: Map<string, number>; redes: Map<string, number>; elementos: string[] };
  const porRecinto = new Map<string, Map<EspecialidadInstalacion, Acum>>();
  const acum = (rid: string, esp: EspecialidadInstalacion): Acum => {
    let m = porRecinto.get(rid);
    if (!m) porRecinto.set(rid, (m = new Map()));
    let a = m.get(esp);
    if (!a) m.set(esp, (a = { equipos: new Map(), redes: new Map(), elementos: [] }));
    return a;
  };
  for (const capa of plano.capas) {
    if (!esEspecialidad(capa.id)) continue;
    for (const e of capa.elementos) {
      if (nivel !== undefined && e.nivel !== nivel) continue;
      const tipo = tipoDeElemento(capa.id, e);
      if (e.forma === "poligono") {
        const rid = e.recintos ? e.recintos[0] : recintosDeElemento(e, plano.recintos)[0];
        if (!rid) continue;
        const a = acum(rid, capa.id);
        a.equipos.set(tipo, (a.equipos.get(tipo) ?? 0) + 1);
        a.elementos.push(e.id);
        continue;
      }
      const tramos = tramosPorRecinto(e, plano.recintos);
      // Si PLANO ya lo ubicó y el recinto cambió de forma después, igual cuenta donde dijo PLANO.
      if (!tramos.size && e.recintos?.length) tramos.set(e.recintos[0]!, largoDe(e.puntos));
      for (const [rid, metros] of tramos) {
        const a = acum(rid, capa.id);
        a.redes.set(tipo, (a.redes.get(tipo) ?? 0) + metros);
        a.elementos.push(e.id);
      }
    }
  }
  const out = new Map<string, InstalacionesEspecialidad[]>();
  for (const [rid, m] of porRecinto) {
    out.set(
      rid,
      ESPECIALIDADES_INSTALACION.filter((esp) => m.has(esp)).map((esp) => {
        const a = m.get(esp)!;
        return {
          especialidad: esp,
          equipos: [...a.equipos].map(([tipo, cantidad]) => ({ tipo, cantidad })).sort((x, y) => y.cantidad - x.cantidad || x.tipo.localeCompare(y.tipo, "es")),
          redes: [...a.redes].map(([tipo, metros]) => ({ tipo, metros: Math.round(metros * 10) / 10 })).filter((r) => r.metros > 0).sort((x, y) => y.metros - x.metros),
          elementos: a.elementos,
        };
      }),
    );
  }
  return out;
}

const largoDe = (ps: readonly Punto[]) => ps.slice(1).reduce((L, p, i) => L + Math.hypot(p.x - ps[i]!.x, p.y - ps[i]!.y), 0);

