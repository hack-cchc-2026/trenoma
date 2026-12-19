/**
 * Arma el Plano del contrato desde un modelo IFC leído con `leerIfc` (src/ifc.ts).
 *
 * A diferencia de la planilla, aquí los recintos y muros tienen su forma real. Se encarga de:
 * - numerar los pisos como el resto de MODUAR: el de la planta baja es el Piso 1, los de abajo
 *   Subterráneo 1, 2… y la cota de cada uno queda respecto de la planta baja;
 * - dar a cada recinto un código único y un nombre (el Name y el LongName del modelo);
 * - mover todo para que parta en (0, 0) y quede en metros redondeados al milímetro.
 */
import { randomUUID } from "node:crypto";
import { CapaPlanoId, Plano, ubicarInstalaciones, type CapaPlano, type ElementoPlano, type FilaRecinto, type Nivel, type Punto, type Recinto } from "@trenoma/contracts";
import { nombreNivel, type OpcionesPlano } from "./generador.ts";
import { areaDe, type ModeloIfc } from "./ifc.ts";
import { redondear } from "./util.ts";

export interface ResultadoModelo {
  plano: Plano;
  /** Filas para cargar los recintos en la base (mismo formato que la planilla). */
  recintos: FilaRecinto[];
  avisos: string[];
  /** Una línea para mostrar: qué se leyó del modelo. */
  resumen: string;
}

const r3 = (n: number) => redondear(n, 3);

/** Planta baja: el piso más cercano a la cota 0 entre los que no están claramente bajo tierra. */
function indicePlantaBaja(cotas: number[]): number {
  const candidatos = cotas.map((c, i) => ({ c, i })).filter(({ c }) => c > -1.5);
  if (!candidatos.length) return cotas.length - 1;
  return candidatos.reduce((m, x) => (Math.abs(x.c) < Math.abs(m.c) ? x : m)).i;
}

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "x";

export function planoDesdeModelo(modelo: ModeloIfc, opciones: OpcionesPlano): ResultadoModelo {
  const avisos = [...modelo.avisos];
  const pisos = [...modelo.pisos].sort((a, b) => a.cota - b.cota);
  const base = indicePlantaBaja(pisos.map((p) => p.cota));
  const numero = new Map(pisos.map((p, i) => [p.id, i >= base ? i - base + 1 : i - base]));
  const cotaBase = pisos[base]!.cota;
  const niveles: Nivel[] = pisos.map((p) => ({
    numero: numero.get(p.id)!,
    nombre: nombreNivel(numero.get(p.id)!),
    cota: r3(p.cota - cotaBase),
    altura: r3(opciones.altura_piso ?? p.altura),
  }));
  const nivelDe = (pisoId: number) => numero.get(pisoId)!;
  const cotaDe = (pisoId: number) => pisos.find((p) => p.id === pisoId)!.cota;

  // Origen: esquina de arriba a la izquierda de todo lo dibujado.
  const espacios = modelo.espacios.filter((e) => numero.has(e.piso));
  const elementos = modelo.elementos.filter((e) => numero.has(e.piso));
  const todos = [...espacios.flatMap((e) => e.poligono), ...elementos.flatMap((e) => e.puntos)];
  const x0 = Math.min(...todos.map((p) => p.x));
  const y0 = Math.min(...todos.map((p) => p.y));
  const mover = (p: Punto): Punto => ({ x: r3(p.x - x0), y: r3(p.y - y0) });

  // Códigos únicos: el Name del modelo si sirve como código; si no, P1-01, P1-02… por piso.
  const usados = new Set<string>();
  const ids = new Set<string>();
  const porPiso = new Map<number, number>();
  const ordenados = [...espacios].sort((a, b) => nivelDe(a.piso) - nivelDe(b.piso) || (a.codigo ?? "").localeCompare(b.codigo ?? "", "es", { numeric: true }));
  const recintos: Recinto[] = ordenados.map((e) => {
    const n = nivelDe(e.piso);
    const k = (porPiso.get(n) ?? 0) + 1;
    porPiso.set(n, k);
    const prefijo = n < 0 ? `S${-n}` : `P${n}`;
    const nombreModelo = e.codigo?.replace(/\s+/g, " ").trim() ?? "";
    const propuesto = nombreModelo && nombreModelo.length <= 16 && !/^\d+$/.test(nombreModelo) && /^[\p{L}\d][\p{L}\d._\/-]*$/u.test(nombreModelo) ? nombreModelo : nombreModelo && /^\d+$/.test(nombreModelo) ? `${prefijo}-${nombreModelo}` : `${prefijo}-${String(k).padStart(2, "0")}`;
    let codigo = propuesto;
    for (let i = 2; usados.has(codigo.toLowerCase()); i++) codigo = `${propuesto}-${i}`;
    usados.add(codigo.toLowerCase());
    let id = `rec-${slug(codigo)}`;
    for (let i = 2; ids.has(id); i++) id = `rec-${slug(codigo)}-${i}`;
    ids.add(id);
    const m2 = Math.max(0.1, redondear(e.m2Modelo ?? areaDe(e.poligono), 1));
    return { id, codigo, nombre: e.nombre ?? `Recinto ${k}`, nivel: n, m2, poligono: e.poligono.map(mover) };
  });

  const capas = new Map<CapaPlanoId, ElementoPlano[]>(CapaPlanoId.options.map((id) => [id, []]));
  const cuenta = new Map<string, number>();
  for (const e of elementos) {
    const n = nivelDe(e.piso);
    const clave = `${e.capa}-${n}`;
    const k = (cuenta.get(clave) ?? 0) + 1;
    cuenta.set(clave, k);
    const base = r3(Math.max(0, e.zMin - cotaDe(e.piso)));
    const id = `${e.capa}-${n}-${k}`;
    const tipo = e.tipo ? { tipo: e.tipo } : {};
    if (e.forma === "linea") capas.get(e.capa)!.push({ id, nivel: n, forma: "linea", base, puntos: e.puntos.map(mover), ...tipo });
    else capas.get(e.capa)!.push({ id, nivel: n, forma: "poligono", base, altura: r3(Math.max(0.05, e.zMax - e.zMin)), puntos: e.puntos.map(mover), ...tipo });
  }
  const capasPlano: CapaPlano[] = [...capas].map(([id, lista]) => ({ id, elementos: lista }));
  const puntos = [...recintos.flatMap((r) => r.poligono), ...capasPlano.flatMap((c) => c.elementos.flatMap((e) => e.puntos))];

  // 3.25: cada instalación queda con los recintos donde está.
  const plano = ubicarInstalaciones(Plano.parse({
    id: opciones.id ?? `pla-${randomUUID()}`,
    empresa_id: opciones.empresa_id,
    obra_id: opciones.obra_id,
    ancho: r3(Math.max(0.1, ...puntos.map((p) => p.x))),
    largo: r3(Math.max(0.1, ...puntos.map((p) => p.y))),
    niveles,
    recintos,
    capas: capasPlano,
    validado: false,
    creado_en: (opciones.ahora ?? new Date()).toISOString(),
  }));

  const porCapa = capasPlano.filter((c) => c.elementos.length).map((c) => `${c.elementos.length} de ${c.id}`);
  const resumen = `Modelo ${modelo.esquema}: ${recintos.length} recintos en ${niveles.length} ${niveles.length === 1 ? "piso" : "pisos"}${porCapa.length ? `, ${porCapa.join(", ")}` : ""}.`;
  return { plano, recintos: recintos.map(({ codigo, nombre, nivel, m2 }) => ({ codigo, nombre, nivel, m2 })), avisos, resumen };
}
