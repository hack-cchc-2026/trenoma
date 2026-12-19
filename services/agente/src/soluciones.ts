import type { Prioridad } from "@trenoma/contracts";
import type { TIPOS } from "./tipos.ts";

/**
 * Cómo se resuelve cada tipo de problema (tarea 3.17). Son pautas generales de obra escritas a mano, sin medidas,
 * productos ni números de normas: el agente las adapta al caso y la jefa de obra decide.
 */
export interface Pauta {
  /** Lo primero, para que nadie se accidente y el daño no avance. */
  primero: string;
  /** El trabajo, en orden. */
  pasos: string;
  /** Cómo saber que quedó bien, antes de cerrar el hallazgo. */
  comprobar: string;
}

export const PAUTAS: Record<keyof typeof TIPOS, Pauta> = {
  "Falta baranda": {
    primero: "Cerrar el paso y señalizar el borde",
    pasos: "Instalar una baranda provisoria firme, con rodapié, en todo el borde abierto",
    comprobar: "Empujar la baranda y revisar que no ceda antes de abrir el paso",
  },
  "Vano sin tapar": {
    primero: "Cerrar el paso y señalizar el vano",
    pasos: "Tapar el vano con una cubierta firme y fijarla para que no se corra, o rodearlo con baranda",
    comprobar: "Revisar que la tapa no se mueva y quede marcada como tapa de vano",
  },
  "Andamio inseguro": {
    primero: "Bajar a la gente, cerrar el andamio y señalizar que no se usa",
    pasos: "Completar lo que falta (plataformas, barandas, rodapié, diagonales o anclajes) con gente que sepa armar andamios",
    comprobar: "Pedir a prevención que lo revise y lo autorice antes de volver a usarlo",
  },
  Grieta: {
    primero: "Marcar los extremos con fecha para ver si crece",
    pasos: "Pedir a la oficina técnica que diga si es estructural. Picar y reparar solo con su respuesta",
    comprobar: "Revisar las marcas unos días después: si creció, avisar de nuevo",
  },
  "Hormigón dañado": {
    primero: "No tapar ni estucar, y apuntalar si la oficina técnica lo pide",
    pasos: "Mostrar el daño a la oficina técnica. Con su método, picar lo suelto, limpiar los fierros y rellenar",
    comprobar: "Golpear la reparación y revisar que no suene hueca ni se vean fierros",
  },
  Filtración: {
    primero: "Cortar el agua del sector y proteger lo que esté debajo, sobre todo lo eléctrico",
    pasos: "Buscar de dónde viene (cañería, descarga, losa o baño de arriba), reparar ese punto y dejar secar",
    comprobar: "Probar con agua antes de cerrar el muro o el cielo",
  },
  "Cañería dañada": {
    primero: "Cortar el agua del tramo",
    pasos: "Cambiar el tramo o la unión dañada y fijar la cañería",
    comprobar: "Probar con presión o descarga antes de tapar",
  },
  "Tablero sin tapa": {
    primero: "Cortar la energía del tablero, señalizar y cerrar el paso",
    pasos: "Revisar las conexiones e instalar la tapa, con una persona electricista",
    comprobar: "Revisar que cierre y que no queden cables a la vista antes de dar la energía",
  },
  "Cable expuesto": {
    primero: "Cortar la energía del circuito y cerrar el paso",
    pasos: "Cambiar o aislar el cable dañado, canalizarlo y cerrar la caja, con una persona electricista",
    comprobar: "Probar el circuito antes de dar la energía",
  },
  "Enchufe mal instalado": {
    primero: "Cortar la energía del circuito",
    pasos: "Ubicar la caja según el plano eléctrico, fijarla a nivel y volver a conectar",
    comprobar: "Probar el enchufe o interruptor antes de terminar el muro",
  },
  "Ventana sin sello": {
    primero: "Secar y proteger el piso y los muros cercanos",
    pasos: "Retirar los restos de sello, limpiar el marco y sellar todo el contorno",
    comprobar: "Probar con agua por fuera y revisar por dentro",
  },
  "Mancha en muro": {
    primero: "Tocar el muro para descartar humedad: si está mojado, es una filtración",
    pasos: "Limpiar o lijar la zona y pintar el paño completo para que no se note el parche",
    comprobar: "Mirar el muro seco y con luz de lado",
  },
  "Terminación dañada": {
    primero: "Retirar lo que esté suelto para que no caiga ni corte a nadie",
    pasos: "Preparar la base, reponer la pieza y emparejar con lo que está al lado",
    comprobar: "Revisar que quede firme, a nivel y del mismo tono",
  },
  "Ducto dañado": {
    primero: "Apagar el equipo y asegurar lo que esté colgando",
    pasos: "Unir o cambiar el tramo suelto, fijarlo y sellar las uniones",
    comprobar: "Encender y revisar que salga aire y no vibre",
  },
  "Paso obstruido": {
    primero: "Señalizar y desviar el paso",
    pasos: "Retirar el material al acopio o al retiro de escombros y acordar dónde se deja desde ahora",
    comprobar: "Revisar que el paso y la salida queden libres en todo su ancho",
  },
  Otro: {
    primero: "Si puede dañar a alguien, cerrar el paso y señalizar",
    pasos: "Describir el problema, buscar la causa y corregirla con la cuadrilla que corresponda",
    comprobar: "Revisar en terreno con quien lo reportó",
  },
};

/** Verbos que ponen a salvo a la gente. "Instalar la tapa" no cuenta: antes hay que cortar la energía. */
const PROTEGE =
  /\b(cerrar|cierre|cerrando|senalizar|aislar|cortar|corte|desenergizar|apagar|proteger|acordonar|bloquear|clausurar|restringir|impedir|evacuar|bajar a la gente|apuntalar|tapar|detener|suspender)\b/;

/** Palabras que no dicen qué hacer. Si no queda nada más, la solución no sirve a la cuadrilla. */
const RELLENO = new Set(
  ("revisar reparar arreglar solucionar corregir evaluar verificar gestionar coordinar resolver mejorar atender ver hacer realizar " +
    "problema dano falla trabajo zona lugar area sector tema caso situacion reparacion revision arreglo solucion " +
    "nuevo pronto urgente inmediato posible correspondiente necesario").split(" "),
);

const NORMA_O_COSTO = /\bn\.?\s?ch\.?\s?(elec\.?\s?)?\d+|\b(d\.?\s?s\.?|decreto|norma|ley|art[ií]culo|oguc|iso|astm)\s*(supremo\s*)?(n[°º.]?\s*)?\d+|\$\s?\d|\b\d[\d.,]*\s?(pesos|uf|clp)\b/i;
const MEDIDA = /\b\d+(?:[.,]\d+)?\s?(?:mm|cms?|mts?|metros?|m2|m²|m|kg|kilos?|litros?|lts?|pulgadas?|horas?|hrs?|minutos?|min|d[ií]as?|semanas?)\b/gi;

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const palabras = (s: string) => normalizar(s).match(/\p{L}{4,}/gu) ?? [];

/**
 * Qué le falta a una solución para que sirva, o null si está bien. `dicho` es lo que escribió la persona: las medidas
 * que vienen de ahí sí se pueden repetir.
 */
export function fallaDeSolucion(tipo: keyof typeof TIPOS, solucion: string, dicho: string): string | null {
  const delTipo = new Set(palabras(tipo));
  const utiles = new Set(palabras(solucion).filter((p) => !RELLENO.has(p) && !delTipo.has(p)));
  if (utiles.size < 2) return `La solución es muy general: di qué tiene que hacer la cuadrilla. ${textoPauta(tipo)}`;
  if (NORMA_O_COSTO.test(solucion)) return "Quita de la solución los números de normas y los costos: no salen de las herramientas";
  const junto = (s: string) => normalizar(s).replace(/\s/g, "");
  const inventada = (solucion.match(MEDIDA) ?? []).find((m) => !junto(dicho).includes(junto(m)));
  if (inventada) return `Quita "${inventada}" de la solución: la persona no dio esa medida o plazo`;
  return null;
}

/** Con riesgo para las personas, lo primero es proteger. Si el modelo no lo puso, lo agrega el código. */
export function conProteccion(tipo: keyof typeof TIPOS, prioridad: Prioridad, solucion: string): { solucion: string; agregado: string | null } {
  if (prioridad !== "rojo" || PROTEGE.test(normalizar(solucion))) return { solucion, agregado: null };
  // "Grieta" y otros no siempre son rojos: su primer paso no protege, así que va el general.
  const primero = PROTEGE.test(normalizar(PAUTAS[tipo].primero)) && tipo !== "Otro" ? PAUTAS[tipo].primero : "Cerrar el paso y señalizar la zona";
  return { solucion: `${primero}. ${solucion}`, agregado: primero };
}

export const textoPauta = (tipo: keyof typeof TIPOS): string => {
  const p = PAUTAS[tipo];
  return `Pauta para "${tipo}": 1) ${p.primero}. 2) ${p.pasos}. 3) ${p.comprobar}.`;
};
