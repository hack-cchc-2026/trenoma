/**
 * Arma el Plano del contrato (@trenoma/contracts) a partir de las filas de la planilla.
 *
 * - recintos: un polígono por recinto, con sus m².
 * - capas: muros exteriores en "estructura", muros interiores en "arquitectura".
 *   "electrica", "sanitaria" y "clima" van vacías: la planilla de recintos no las trae.
 * - Todo queda desplazado para partir en (0, 0), así `ancho` y `largo` sirven de viewBox.
 */
import { randomUUID } from "node:crypto";
import {
  CapaPlanoId,
  Plano,
  type CapaPlano,
  type ElementoPlano,
  type Nivel,
  type Punto,
  type Recinto,
  type Zona,
} from "@trenoma/contracts";
import { disponerPiso, seSolapan, type RecintoUbicado, type Rect } from "./disposicion.ts";
import { calcularMuros } from "./muros.ts";
import type { FilaPlanilla } from "./planilla.ts";
import { redondear } from "./util.ts";

export const ALTURA_PISO_DEFECTO = 2.5;

export interface OpcionesPlano {
  empresa_id: string;
  obra_id: string;
  altura_piso?: number;
  /** Solo para pruebas y ejemplos: fija id y fecha. */
  id?: string;
  ahora?: Date;
}

export interface ResultadoPlano {
  plano: Plano;
  /** Advertencias para mostrar a la persona (superposiciones, pisos saltados). */
  avisos: string[];
}

const r3 = (n: number) => redondear(n, 3);

export function nombreNivel(n: number): string {
  return n < 0 ? `Subterráneo ${Math.abs(n)}` : `Piso ${n}`;
}

function calcularNiveles(filas: FilaPlanilla[], alturaDefecto: number, avisos: string[]): Nivel[] {
  const numeros = [...new Set(filas.map((f) => f.nivel))].sort((a, b) => a - b);
  const altura = (n: number) => {
    const alturas = filas.filter((f) => f.nivel === n && f.altura).map((f) => f.altura!);
    return alturas.length ? Math.max(...alturas) : alturaDefecto;
  };
  for (let i = 1; i < numeros.length; i++) {
    const a = numeros[i - 1]!;
    const b = numeros[i]!;
    if (b - a > 1 && !(a === -1 && b === 1)) {
      avisos.push(`No hay recintos entre ${nombreNivel(a)} y ${nombreNivel(b)}; los apilé seguidos.`);
    }
  }
  // El primer piso ≥ 1 (o el más alto, si todos son subterráneos) queda en cota 0.
  let ancla = numeros.findIndex((n) => n >= 1);
  if (ancla === -1) ancla = numeros.length - 1;
  const cota = new Map<number, number>([[numeros[ancla]!, 0]]);
  for (let i = ancla + 1; i < numeros.length; i++) cota.set(numeros[i]!, cota.get(numeros[i - 1]!)! + altura(numeros[i - 1]!));
  for (let i = ancla - 1; i >= 0; i--) cota.set(numeros[i]!, cota.get(numeros[i + 1]!)! - altura(numeros[i]!));
  return numeros.map((n) => ({ numero: n, nombre: nombreNivel(n), cota: r3(cota.get(n)!), altura: r3(altura(n)) }));
}

function rectAPuntos(r: Rect): Punto[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}

export function generarPlano(filas: FilaPlanilla[], opciones: OpcionesPlano): ResultadoPlano {
  const avisos: string[] = [];
  const niveles = calcularNiveles(filas, opciones.altura_piso ?? ALTURA_PISO_DEFECTO, avisos);

  const ubicados: RecintoUbicado[] = [];
  for (const nivel of niveles) {
    const disp = disponerPiso(filas.filter((f) => f.nivel === nivel.numero));
    for (let i = 0; i < disp.length; i++)
      for (let j = i + 1; j < disp.length; j++)
        if (seSolapan(disp[i]!.rect, disp[j]!.rect))
          avisos.push(`${nivel.nombre}: "${disp[i]!.fila.nombre}" y "${disp[j]!.fila.nombre}" se superponen según las coordenadas de la planilla.`);
    ubicados.push(...disp);
  }

  // Muros por nivel, desde los bordes de los recintos.
  const capas = new Map<CapaPlano["id"], ElementoPlano[]>(CapaPlanoId.options.map((id) => [id, []]));
  for (const nivel of niveles) {
    const rects = ubicados.filter((u) => u.fila.nivel === nivel.numero).map((u) => u.rect);
    let n = 0;
    for (const m of calcularMuros(rects)) {
      const capa = m.tipo === "exterior" ? "estructura" : "arquitectura";
      capas.get(capa)!.push({
        id: `${capa}-${nivel.numero}-${++n}`,
        nivel: nivel.numero,
        forma: "poligono",
        puntos: m.poligono.map(([x, y]) => ({ x, y })),
        base: 0,
        altura: nivel.altura,
      });
    }
  }

  // Desplaza todo para que parta en (0, 0): los muros exteriores sobresalen medio espesor.
  const todos = [...ubicados.flatMap((u) => rectAPuntos(u.rect)), ...[...capas.values()].flat().flatMap((e) => e.puntos)];
  const dx = -Math.min(...todos.map((p) => p.x));
  const dy = -Math.min(...todos.map((p) => p.y));
  const mover = (p: Punto): Punto => ({ x: r3(p.x + dx), y: r3(p.y + dy) });

  const recintos: Recinto[] = ubicados.map((u) => ({
    id: `rec-${u.fila.codigo.toLowerCase()}`,
    codigo: u.fila.codigo,
    nombre: u.fila.nombre,
    nivel: u.fila.nivel,
    m2: u.fila.m2,
    poligono: rectAPuntos(u.rect).map(mover),
  }));
  const capasPlano: CapaPlano[] = [...capas].map(([id, elementos]) => ({
    id,
    elementos: elementos.map((e) => ({ ...e, puntos: e.puntos.map(mover) })),
  }));
  const puntos = [...recintos.flatMap((r) => r.poligono), ...capasPlano.flatMap((c) => c.elementos.flatMap((e) => e.puntos))];

  const plano = Plano.parse({
    id: opciones.id ?? `pla-${randomUUID()}`,
    empresa_id: opciones.empresa_id,
    obra_id: opciones.obra_id,
    ancho: r3(Math.max(...puntos.map((p) => p.x))),
    largo: r3(Math.max(...puntos.map((p) => p.y))),
    niveles,
    recintos,
    capas: capasPlano,
    validado: false,
    creado_en: (opciones.ahora ?? new Date()).toISOString(),
  });
  return { plano, avisos };
}

/** Centro de un polígono rectangular o, en general, el promedio de sus vértices. */
export function centro(poligono: Punto[]): Punto {
  return {
    x: r3(poligono.reduce((s, p) => s + p.x, 0) / poligono.length),
    y: r3(poligono.reduce((s, p) => s + p.y, 0) / poligono.length),
  };
}

/**
 * Zona del contrato Hallazgo para un recinto del plano, buscado por código.
 * Sirve para la herramienta `ubicar_en_plano` del agente. Sin punto, el visor pone el
 * marcador al centro del recinto (ver `centro`). null si el código no está.
 */
export function zonaDeRecinto(plano: Plano, codigo: string, punto: Punto | null = null): Zona | null {
  const r = plano.recintos.find((x) => x.codigo.toLowerCase() === codigo.trim().toLowerCase());
  if (!r) return null;
  return { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto };
}
