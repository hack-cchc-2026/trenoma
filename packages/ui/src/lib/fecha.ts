/** Fechas sin hora, como "2026-12-19". Se calculan en UTC para que el huso del equipo no corra el día. */

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] as const;
export const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

const enUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

export const esFecha = (texto: string) => /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(enUtc(texto).getTime()) && aIso(enUtc(texto)) === texto;

/** El día de hoy en el equipo de la persona. */
export const hoy = (ahora = new Date()) => aIso(new Date(Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate())));

export const partes = (iso: string) => ({ anio: Number(iso.slice(0, 4)), mes: Number(iso.slice(5, 7)), dia: Number(iso.slice(8, 10)) });

export const sumarDias = (iso: string, dias: number) => aIso(new Date(enUtc(iso).getTime() + dias * 86_400_000));

/** El mismo día en otro mes. El 31 pasa al último día si ese mes es más corto. */
export function irAMes(iso: string, anio: number, mes: number): string {
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return aIso(new Date(Date.UTC(anio, mes - 1, Math.min(partes(iso).dia, ultimo))));
}

export function sumarMeses(iso: string, meses: number): string {
  const { anio, mes } = partes(iso);
  const total = anio * 12 + mes - 1 + meses;
  return irAMes(iso, Math.floor(total / 12), (total % 12) + 1);
}

/** 0 = lunes. */
export const diaSemana = (iso: string) => (enUtc(iso).getUTCDay() + 6) % 7;

/** Las semanas del mes de esa fecha, de lunes a domingo, con los días vecinos que las completan. */
export function semanas(iso: string): string[][] {
  const mes = iso.slice(0, 7);
  const primero = `${mes}-01`;
  const filas: string[][] = [];
  for (let d = sumarDias(primero, -diaSemana(primero)); filas.length === 0 || d.slice(0, 7) === mes; d = sumarDias(d, 7)) {
    filas.push(Array.from({ length: 7 }, (_, i) => sumarDias(d, i)));
  }
  return filas;
}

/** "19 de diciembre de 2026" */
export function fechaLarga(iso: string): string {
  const { anio, mes, dia } = partes(iso);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}
