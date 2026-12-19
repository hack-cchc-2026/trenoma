import { Especialidad, normalizarCelular, type Rol } from "@trenoma/contracts";
import { z } from "zod";
import type { CredencialFila } from "./credencial.ts";

/**
 * Plantilla de trabajadores de la obra (sección DB). Usa las tablas `cuadrilla` y `trabajador` de 0001:
 * cada trabajador está en una cuadrilla, y cada cuadrilla es de una obra. Los permisos los pone la base (RLS):
 * todos los de la empresa leen; editan la jefa de obra y oficina técnica.
 */

export const EDITAN_PLANTILLA: readonly Rol[] = ["jefa_obra", "oficina_tecnica"];

export const ESPECIALIDAD: Record<Especialidad, string> = {
  obra_gruesa: "Obra gruesa",
  terminaciones: "Terminaciones",
  electrica: "Eléctrica",
  sanitaria: "Sanitaria",
  clima: "Clima",
  seguridad: "Seguridad",
};

const nombre = (que: string) =>
  z.string().trim().min(2, `Escribe ${que}.`).max(80, `${que[0]!.toUpperCase()}${que.slice(1)} puede tener hasta 80 letras.`);

export const EntradaCuadrilla = z.strictObject({
  nombre: nombre("el nombre de la cuadrilla"),
  especialidad: Especialidad,
});
export type EntradaCuadrilla = z.infer<typeof EntradaCuadrilla>;

/** Dígito verificador del RUT (módulo 11). */
export function digitoRut(cuerpo: string): string {
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}

/** "12345678-5", "12.345.678-5" o "123456785" → "12.345.678-5". null si no es un RUT válido. */
export function formatearRut(texto: string): string | null {
  const limpio = texto.replace(/[^0-9kK]/g, "").toUpperCase();
  if (limpio.length < 8 || limpio.length > 9) return null;
  const cuerpo = limpio.slice(0, -1);
  const dv = limpio.slice(-1);
  if (!/^\d+$/.test(cuerpo) || digitoRut(cuerpo) !== dv) return null;
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}

/** Celular de Chile → "+56 9 1234 5678". null si no lo es. */
export function formatearTelefono(texto: string): string | null {
  const n = normalizarCelular(texto);
  return /^569\d{8}$/.test(n) ? `+56 9 ${n.slice(3, 7)} ${n.slice(7)}` : null;
}

/** Texto vacío → null, para los datos opcionales de la ficha. */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), esquema.nullable().default(null));

export const EntradaTrabajador = z.strictObject({
  nombre: nombre("el nombre del trabajador"),
  cuadrilla_id: z.string().min(1, "Elige una cuadrilla."),
  disponible: z.boolean(),
  rut: opcional(
    z.string().transform((t, ctx) => formatearRut(t) ?? (ctx.addIssue({ code: "custom", message: "Revisa el RUT: el dígito verificador no calza." }), z.NEVER)),
  ),
  cargo: opcional(z.string().trim().max(80, "El cargo puede tener hasta 80 letras.")),
  telefono: opcional(
    z.string().transform((t, ctx) => formatearTelefono(t) ?? (ctx.addIssue({ code: "custom", message: "Escribe un celular de Chile: +56 9 y 8 dígitos." }), z.NEVER)),
  ),
  fecha_ingreso: opcional(z.iso.date("Revisa la fecha de ingreso.")),
});
export type EntradaTrabajador = z.infer<typeof EntradaTrabajador>;

export interface CuadrillaFila {
  id: string;
  nombre: string;
  especialidad: Especialidad;
}

export interface TrabajadorFila {
  id: string;
  nombre: string;
  cuadrilla_id: string;
  disponible: boolean;
  rut: string | null;
  cargo: string | null;
  telefono: string | null;
  fecha_ingreso: string | null;
  /** Solo la ven quienes editan la plantilla. */
  credencial?: CredencialFila | null;
  /** Su última llegada de hoy. Solo la ven los roles que ven el trabajo del agente (RLS de 0010). */
  hoy?: AsistenciaHoy | null;
}

export interface AsistenciaHoy {
  entrada: string;
  salida: string | null;
}

const horaChile = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const diaChile = (fecha: Date) => fecha.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });

/** De cada persona, su última llegada, solo si fue hoy. `filas` puede traer días anteriores y venir en cualquier orden. */
export function asistenciaDeHoy(filas: (AsistenciaHoy & { trabajador_id: string })[], ahora: Date): Map<string, AsistenciaHoy> {
  const hoy = new Map<string, AsistenciaHoy>();
  for (const { trabajador_id, entrada, salida } of filas) {
    const previa = hoy.get(trabajador_id);
    if (diaChile(new Date(entrada)) !== diaChile(ahora) || (previa && Date.parse(previa.entrada) >= Date.parse(entrada))) continue;
    hoy.set(trabajador_id, { entrada, salida });
  }
  return hoy;
}

export const asistenciaLegible = (a: AsistenciaHoy): string => (a.salida ? `Se fue a las ${horaChile(a.salida)}` : `En la obra desde las ${horaChile(a.entrada)}`);
export const cuantosEnObra = (p: Plantilla): number => p.cuadrillas.flatMap((c) => c.trabajadores).filter((t) => t.hoy && !t.hoy.salida).length;

export interface CuadrillaVista extends CuadrillaFila {
  trabajadores: TrabajadorFila[];
}

export interface Plantilla {
  cuadrillas: CuadrillaVista[];
  total: number;
  disponibles: number;
  error?: string;
}

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es", { numeric: true });

/** Junta cada cuadrilla con sus trabajadores, por nombre. Un trabajador de otra cuadrilla no entra. */
export function armarPlantilla(cuadrillas: CuadrillaFila[], trabajadores: TrabajadorFila[]): Plantilla {
  const vistas = [...cuadrillas].sort(porNombre).map((c) => ({
    ...c,
    trabajadores: trabajadores.filter((t) => t.cuadrilla_id === c.id).sort(porNombre),
  }));
  const todos = vistas.flatMap((c) => c.trabajadores);
  return { cuadrillas: vistas, total: todos.length, disponibles: todos.filter((t) => t.disponible).length };
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Busca por nombre de trabajador, de cuadrilla o especialidad. Si el texto calza con la cuadrilla se ven
 * todos sus trabajadores. Con `soloDisponibles` se esconden los que no están disponibles.
 * Las cuadrillas que quedan sin nadie se esconden solo si hay algo que filtrar.
 */
export function filtrarPlantilla(plantilla: Plantilla, texto: string, soloDisponibles: boolean): CuadrillaVista[] {
  const buscado = sinTildes(texto.trim());
  if (!buscado && !soloDisponibles) return plantilla.cuadrillas;
  return plantilla.cuadrillas
    .map((c) => {
      const calzaCuadrilla = !buscado || sinTildes(`${c.nombre} ${ESPECIALIDAD[c.especialidad]}`).includes(buscado);
      const trabajadores = c.trabajadores.filter(
        (t) =>
          (!soloDisponibles || t.disponible) &&
          (calzaCuadrilla || sinTildes([t.nombre, t.cargo, t.rut].filter(Boolean).join(" ")).includes(buscado)),
      );
      return { ...c, trabajadores, calzaCuadrilla };
    })
    .filter((c) => c.trabajadores.length > 0 || (buscado !== "" && c.calzaCuadrilla && !soloDisponibles))
    .map(({ calzaCuadrilla: _, ...c }) => c);
}

/** Persona con cuenta en la empresa (tabla `usuario`). No está en una cuadrilla: el agente no le asigna trabajo. */
export interface PersonaEquipo {
  id: string;
  nombre: string;
  rol: Rol;
}

export interface EquipoPlantilla {
  personas: PersonaEquipo[];
  error?: string;
}

/**
 * Busca en el equipo por nombre o por rol, con las mismas reglas que la plantilla. Con `soloDisponibles` no sale
 * nadie: la disponibilidad es de los trabajadores de cuadrilla.
 */
export function filtrarEquipo(personas: PersonaEquipo[], texto: string, soloDisponibles: boolean, etiqueta: Record<Rol, string>): PersonaEquipo[] {
  if (soloDisponibles) return [];
  const buscado = sinTildes(texto.trim());
  return [...personas].sort(porNombre).filter((p) => sinTildes(`${p.nombre} ${etiqueta[p.rol]}`).includes(buscado));
}

/** Mensaje para la persona según el código de error de Postgres que devuelve Supabase. */
export function explicarErrorPlantilla(codigo: string | undefined, que: "trabajador" | "cuadrilla"): string | null {
  if (codigo === "42501") return "Tu rol no puede cambiar la plantilla. Lo hacen la jefa de obra u oficina técnica.";
  if (codigo === "23503")
    return que === "trabajador"
      ? "Este trabajador tiene hallazgos asignados en su cuadrilla. Márcalo como no disponible en vez de borrarlo o moverlo."
      : "Esta cuadrilla tiene trabajadores o hallazgos asignados. Mueve o borra a sus trabajadores primero.";
  if (codigo === "23505") return que === "trabajador" ? "Ya hay otro trabajador con ese RUT en la empresa." : "Ya hay una cuadrilla con ese nombre.";
  if (codigo === "23514") return "Revisa los datos: falta el nombre.";
  return null;
}
