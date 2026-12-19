/**
 * 3.25 · Instalaciones del plano en el visor: en qué recinto está cada una y qué hay en cada recinto.
 * La lógica vive en `@trenoma/contracts` (`instalaciones.ts`), igual que la usa PLANO; aquí solo se arma
 * lo que necesitan el 2D, el 3D y el panel del recinto, por piso.
 */
import {
  esEspecialidad,
  instalacionesPorRecinto,
  recintosDeElemento,
  tipoDeElemento,
  type CapaPlanoId,
  type ElementoPlano,
  type InstalacionesEspecialidad,
  type Plano,
} from "@trenoma/contracts";
import { cajaDe } from "./geometria.ts";

/** Recintos donde está cada instalación del piso (id del elemento → ids de recinto). */
export function ubicacionesDelNivel(plano: Plano, nivel: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of plano.capas) {
    if (!esEspecialidad(c.id)) continue;
    for (const e of c.elementos) if (e.nivel === nivel) out.set(e.id, e.recintos ?? recintosDeElemento(e, plano.recintos));
  }
  return out;
}

/** Qué hay en cada recinto del piso, por especialidad. */
export function instalacionesDelNivel(plano: Plano, nivel: number): Map<string, InstalacionesEspecialidad[]> {
  return instalacionesPorRecinto(plano, nivel);
}

/** Cuántas instalaciones (equipos y tramos de red) tiene el piso. */
export function hayInstalaciones(plano: Plano, nivel: number): boolean {
  return plano.capas.some((c) => esEspecialidad(c.id) && c.elementos.some((e) => e.nivel === nivel));
}

/** Un equipo (luminaria, WC, rejilla) es un polígono chico; uno grande es un shaft o un ducto ancho. */
export function esEquipo(capa: CapaPlanoId, e: ElementoPlano): boolean {
  if (!esEspecialidad(capa) || e.forma !== "poligono") return false;
  const c = cajaDe(e.puntos);
  return Math.hypot(c.ancho, c.alto) <= 1.3;
}

/** «Luminaria · Cocina» o «Agua fría · Baño y Cocina», para el texto al pasar el mouse. */
export function etiquetaInstalacion(plano: Plano, capa: CapaPlanoId, e: ElementoPlano, recintos: string[] | undefined): string | null {
  if (!esEspecialidad(capa)) return null;
  const tipo = tipoDeElemento(capa, e);
  const nombres = (recintos ?? []).map((id) => plano.recintos.find((r) => r.id === id)).filter((r) => r !== undefined).map((r) => r.nombre.split(" · ").at(-1) ?? r.nombre);
  if (!nombres.length) return `${tipo} · fuera de los recintos`;
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
  return `${tipo} · ${lista}`;
}

/** «3,2 m» con coma decimal. */
export function formatoMetros(m: number): string {
  return `${m.toLocaleString("es-CL", { maximumFractionDigits: 1 })} m`;
}
