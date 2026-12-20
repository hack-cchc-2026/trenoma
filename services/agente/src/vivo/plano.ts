import { fileURLToPath } from "node:url";
import { INTERNO, Plano, type ImagenEnvio, type Punto, type Recinto } from "@trenoma/contracts";
import { capa, neutro } from "@trenoma/ui/tokens";
import { Resvg } from "@resvg/resvg-js";

/**
 * El plano del piso con un recinto marcado, como imagen para WhatsApp: para que quien va a hacer el trabajo sepa
 * dónde queda. Se dibuja en el servidor (SVG → PNG con resvg, sin navegador) desde el plano que guarda PLANO.
 *
 * El recinto va en negro y el resto en gris, como el plano de la app. Rojo, amarillo y verde quedan fuera: son solo
 * para prioridad.
 */

/** Lee el plano de una obra. null si la obra no tiene plano. Lanza si PLANO no responde. */
export type LeerPlano = (empresa_id: string, obra_id: string) => Promise<Plano | null>;

/** El plano desde PLANO por su ruta interna, con la clave entre servicios. Los ids salen del agente, nunca del modelo. */
export function leerPlanoInterno(url: string, secreto: string, pedir: typeof fetch = fetch): LeerPlano {
  return async (empresa_id, obra_id) => {
    const res = await pedir(`${url.replace(/\/$/, "")}${INTERNO.plano}?${new URLSearchParams({ empresa_id, obra_id })}`, {
      headers: { Authorization: `Bearer ${secreto}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`PLANO respondió ${res.status}`);
    const plano = Plano.parse(await res.json());
    // Un plano de otra obra no se dibuja aunque PLANO lo entregue.
    return plano.empresa_id === empresa_id && plano.obra_id === obra_id ? plano : null;
  };
}

/** Lo que se manda: la imagen y con qué recinto calzó. */
export interface PlanoDibujado {
  imagen: ImagenEnvio;
  recinto: Recinto;
  piso: string;
}

/**
 * Dibuja el plano de un recinto de la obra. null si la obra no tiene plano; `parecidos` si el recinto no está en él,
 * con los códigos que más se le parecen.
 */
export type DibujarPlano = (empresa_id: string, obra_id: string, codigo_recinto: string) => Promise<PlanoDibujado | { parecidos: string[] } | null>;

export function crearDibujarPlano(leer: LeerPlano): DibujarPlano {
  return async (empresa_id, obra_id, codigo) => {
    const plano = await leer(empresa_id, obra_id);
    if (!plano) return null;
    const recinto = buscarRecinto(plano, codigo);
    if (!recinto) return { parecidos: parecidos(plano, codigo) };
    const { png, piso } = dibujarRecinto(plano, recinto);
    return { imagen: { tipo: "image/png", datos: png.toString("base64") }, recinto, piso };
  };
}

const plano_ = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s·_-]+/g, "");

/** Por código, sin importar mayúsculas, espacios ni guiones: "r 105" calza con "R-105". */
export function buscarRecinto(plano: Plano, codigo: string): Recinto | null {
  const buscado = plano_(codigo);
  if (!buscado) return null;
  return plano.recintos.find((r) => plano_(r.codigo) === buscado) ?? null;
}

/** Los códigos parecidos, para sugerir cuando no calza ninguno. */
export function parecidos(plano: Plano, codigo: string, max = 6): string[] {
  const buscado = plano_(codigo);
  const numeros = buscado.replace(/\D/g, "");
  return plano.recintos
    .filter((r) => {
      const c = plano_(r.codigo);
      return c.includes(buscado) || buscado.includes(c) || (numeros.length >= 2 && c.replace(/\D/g, "").includes(numeros));
    })
    .slice(0, max)
    .map((r) => r.codigo);
}

// ─── Dibujo ──────────────────────────────────────────────────────────────────

const ANCHO = 1080;
const MARGEN = 48;
const CABEZA = 180;
const PIE = 70;
/** Alto máximo del dibujo, para que no quede una tira larguísima en el celular. */
const ALTO_MAX = 1200;
const FUENTES = ["Inter-Regular.ttf", "Inter-Bold.ttf"].map((f) => fileURLToPath(new URL(`../../fuentes/${f}`, import.meta.url)));

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** "D-204 · Baño" → "Baño": el código ya va aparte. */
const nombreCorto = (nombre: string) => nombre.split(" · ").at(-1) ?? nombre;
/** Ancho aproximado de un texto en Inter, para saber si cabe. */
const anchoTexto = (texto: string, px: number, negrita = false) => texto.length * px * (negrita ? 0.62 : 0.56);

function centroide(p: Punto[]): Punto {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < p.length; i++) {
    const p0 = p[i]!;
    const p1 = p[(i + 1) % p.length]!;
    const f = p0.x * p1.y - p1.x * p0.y;
    a += f;
    x += (p0.x + p1.x) * f;
    y += (p0.y + p1.y) * f;
  }
  if (Math.abs(a) < 1e-9) return { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length };
  return { x: x / (3 * a), y: y / (3 * a) };
}

function caja(puntos: Punto[]) {
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Barra de escala redonda: 1, 2, 5, 10… metros, cerca de un sexto del ancho. */
function largoEscala(metrosVisibles: number): number {
  const objetivo = metrosVisibles / 6;
  for (const m of [0.5, 1, 2, 5, 10, 20, 50, 100]) if (m >= objetivo) return m;
  return 100;
}

/** El SVG del piso del recinto, con el recinto marcado. Exportado para las pruebas. */
export function svgRecinto(plano: Plano, recinto: Recinto): { svg: string; piso: string } {
  const nivel = recinto.nivel;
  const piso = plano.niveles.find((n) => n.numero === nivel)?.nombre ?? `Piso ${nivel}`;
  const recintos = plano.recintos.filter((r) => r.nivel === nivel);
  const muros = plano.capas
    .filter((c) => c.id === "arquitectura" || c.id === "estructura")
    .flatMap((c) => c.elementos.filter((e) => e.nivel === nivel && e.forma === "poligono").map((e) => ({ capa: c.id, puntos: e.puntos })));

  const todo = caja([...recintos.flatMap((r) => r.poligono), ...muros.flatMap((m) => m.puntos)]);
  const anchoM = Math.max(todo.x1 - todo.x0, 1);
  const largoM = Math.max(todo.y1 - todo.y0, 1);
  const escala = Math.min((ANCHO - 2 * MARGEN) / anchoM, ALTO_MAX / largoM);
  const dibujoAlto = largoM * escala;
  const alto = Math.round(CABEZA + dibujoAlto + PIE + MARGEN);
  const ox = (ANCHO - anchoM * escala) / 2;
  const X = (x: number) => ox + (x - todo.x0) * escala;
  const Y = (y: number) => CABEZA + (y - todo.y0) * escala;
  const puntos = (p: Punto[]) => p.map((q) => `${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join(" ");

  const partes: string[] = [];
  partes.push(`<rect width="${ANCHO}" height="${alto}" fill="${neutro.papel}"/>`);

  // Cabeza: código grande, nombre y piso.
  const titulo = `${recinto.codigo} · ${nombreCorto(recinto.nombre)}`;
  const tituloPx = Math.min(52, Math.floor((ANCHO - 2 * MARGEN) / Math.max(1, titulo.length * 0.62)));
  partes.push(`<text x="${MARGEN}" y="${MARGEN + tituloPx * 0.8}" font-family="Inter" font-weight="700" font-size="${tituloPx}" fill="${neutro.tinta}">${xml(titulo)}</text>`);
  partes.push(
    `<text x="${MARGEN}" y="${MARGEN + tituloPx + 34}" font-family="Inter" font-size="28" fill="${neutro.tintaSuave}">${xml(`${piso} · ${recinto.m2.toLocaleString("es-CL", { maximumFractionDigits: 2 })} m²`)}</text>`,
  );
  partes.push(`<line x1="${MARGEN}" y1="${CABEZA - 26}" x2="${ANCHO - MARGEN}" y2="${CABEZA - 26}" stroke="${neutro.borde}" stroke-width="2"/>`);

  // Recintos del piso, el elegido al final para que quede encima.
  for (const r of recintos) {
    if (r.id === recinto.id) continue;
    partes.push(`<polygon points="${puntos(r.poligono)}" fill="${capa.recinto}" stroke="${neutro.bordeFuerte}" stroke-width="2"/>`);
  }
  for (const m of muros) partes.push(`<polygon points="${puntos(m.puntos)}" fill="${capa[m.capa]}" stroke="none"/>`);
  for (const r of recintos) {
    if (r.id === recinto.id) continue;
    const c = centroide(r.poligono);
    const b = caja(r.poligono);
    const w = (b.x1 - b.x0) * escala;
    const h = (b.y1 - b.y0) * escala;
    if (w >= anchoTexto(r.codigo, 18) + 8 && h >= 26) {
      partes.push(`<text x="${X(c.x).toFixed(1)}" y="${(Y(c.y) + 6).toFixed(1)}" text-anchor="middle" font-family="Inter" font-size="18" fill="${neutro.tintaSuave}">${xml(r.codigo)}</text>`);
    }
  }

  const c = centroide(recinto.poligono);
  const b = caja(recinto.poligono);
  const w = (b.x1 - b.x0) * escala;
  const h = (b.y1 - b.y0) * escala;
  partes.push(`<polygon points="${puntos(recinto.poligono)}" fill="${neutro.tinta}" stroke="${neutro.tinta}" stroke-width="4" stroke-linejoin="round"/>`);
  const nombre = nombreCorto(recinto.nombre);
  const codigoPx = Math.max(14, Math.min(30, Math.floor((w - 12) / Math.max(1, recinto.codigo.length * 0.62))));
  if (h >= codigoPx + 8 && w >= anchoTexto(recinto.codigo, codigoPx, true)) {
    const conNombre = h >= codigoPx * 2 + 20 && w >= anchoTexto(nombre, 22) + 12;
    const y0 = Y(c.y) + (conNombre ? -4 : codigoPx * 0.35);
    partes.push(`<text x="${X(c.x).toFixed(1)}" y="${y0.toFixed(1)}" text-anchor="middle" font-family="Inter" font-weight="700" font-size="${codigoPx}" fill="${neutro.papel}">${xml(recinto.codigo)}</text>`);
    if (conNombre) partes.push(`<text x="${X(c.x).toFixed(1)}" y="${(y0 + 30).toFixed(1)}" text-anchor="middle" font-family="Inter" font-size="22" fill="${neutro.papel}">${xml(nombre)}</text>`);
  }
  // Un recinto chico se pierde en el piso: un anillo alrededor lo hace visible.
  if (w < 70 || h < 70) {
    const radio = Math.max(w, h) / 2 + 22;
    partes.push(`<circle cx="${X(c.x).toFixed(1)}" cy="${Y(c.y).toFixed(1)}" r="${radio.toFixed(1)}" fill="none" stroke="${neutro.tinta}" stroke-width="5"/>`);
  }

  // Pie: escala y aviso.
  const metros = largoEscala(anchoM);
  const yPie = CABEZA + dibujoAlto + 44;
  partes.push(`<line x1="${MARGEN}" y1="${yPie}" x2="${MARGEN + metros * escala}" y2="${yPie}" stroke="${neutro.tinta}" stroke-width="4"/>`);
  partes.push(`<text x="${MARGEN + metros * escala + 12}" y="${yPie + 8}" font-family="Inter" font-size="22" fill="${neutro.tintaSuave}">${metros.toLocaleString("es-CL")} m</text>`);
  partes.push(`<text x="${ANCHO - MARGEN}" y="${yPie + 8}" text-anchor="end" font-family="Inter" font-size="22" fill="${neutro.tintaSuave}">MODUAR · plano de referencia</text>`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${alto}" viewBox="0 0 ${ANCHO} ${alto}">${partes.join("")}</svg>`;
  return { svg, piso };
}

/** El PNG del piso del recinto. */
export function dibujarRecinto(plano: Plano, recinto: Recinto): { png: Buffer; piso: string } {
  const { svg, piso } = svgRecinto(plano, recinto);
  const png = new Resvg(svg, { font: { fontFiles: FUENTES, loadSystemFonts: false, defaultFontFamily: "Inter" } }).render().asPng();
  return { png: Buffer.from(png), piso };
}
