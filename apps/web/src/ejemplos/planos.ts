/**
 * Planos de ejemplo para el visor, validados contra el contrato. Datos ficticios.
 * - aromos: el de `@trenoma/contracts/ejemplos`, con las 5 capas y hallazgos.
 * - medidas / soloM2: copias de `services/plano/ejemplos` (lo que genera PLANO desde la planilla).
 *   Si PLANO cambia, se vuelven a copiar desde ahí.
 * - casa: Casa FZK, casa real de 2 pisos (modelo IFC AC20-FZK-Haus del KIT), generada por PLANO desde
 *   `datos/planilla-casa-fzk.csv`, con los dos hallazgos de `docs/pruebas/casa-dos-pisos.ts` y uno verde más en la galería.
 * - dosPisos: casa ficticia de 10 × 8 m con piezas en ambos pisos, generada por PLANO desde su modelo IFC
 *   (`services/plano/scripts/casa-dos-pisos.ts`). Se ve con techo en el 3D.
 * - duplex: duplex de 2 pisos leído por PLANO desde un DWG real (dos plantas lado a lado, sin capa de recintos):
 *   recintos deducidos de los muros, nombres por muebles, escalera y muros de línea doble. Sin hallazgos.
 *   Se regenera con `planoDesdeCad` (services/plano/src/cad) si cambia el lector.
 * - instalaciones (3.25): departamento ficticio leído por PLANO desde `services/plano/ejemplos/depto-instalaciones.dxf`,
 *   con luminarias, enchufes, artefactos, redes de agua y alcantarillado, split y extracción, cada uno con su tipo
 *   y su recinto. Se regenera con `node scripts/crear-depto-instalaciones.ts` en services/plano y se copia aquí.
 */
import { Hallazgo, Plano } from "@trenoma/contracts";
import { hallazgos, plano as planoAromos } from "@trenoma/contracts/ejemplos";
import conMedidas from "./plano-con-medidas.json" with { type: "json" };
import casaFzk from "./plano-casa-fzk.json" with { type: "json" };
import casaDosPisos from "./plano-casa-dos-pisos.json" with { type: "json" };
import soloM2 from "./plano-solo-m2.json" with { type: "json" };
import duplexDwg from "./plano-duplex-dwg.json" with { type: "json" };
import deptoInstalaciones from "./plano-depto-instalaciones.json" with { type: "json" };
import { marcoDe } from "../lib/plano/geometria.ts";

const planoCasa = Plano.parse(casaFzk);
const deCasa = { empresa_id: planoCasa.empresa_id, obra_id: planoCasa.obra_id };
const enCasa = (codigo: string, punto: { x: number; y: number }) => {
  const r = planoCasa.recintos.find((x) => x.codigo === codigo)!;
  return { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto };
};
const carla = { id: "usr-jefa", nombre: "Carla Muñoz" };
const pedro = { id: "usr-capataz", nombre: "Pedro Soto" };
const hallazgosCasa = [
  {
    id: "hal-casa-003",
    ...deCasa,
    codigo: "H-003",
    texto: "En la galería, la ventana del frontón deja pasar aire por el marco, se ve la luz",
    foto_url: null,
    zona: enCasa("C2-GAL", { x: 9.6, y: 2.4 }),
    tipo: "Ventana sin sello",
    partida: { id: "par-casa-511", codigo: "5.1.1", nombre: "Revestimientos y pinturas" },
    prioridad: "verde",
    solucion_propuesta: "Retirar el sello viejo del marco y volver a sellar con silicona neutra por dentro y por fuera.",
    asignacion_propuesta: { cuadrilla: { id: "cua-casa-ter", nombre: "Cuadrilla Casa Terminaciones" }, trabajador: { id: "tra-casa-munoz", nombre: "A. Muñoz" } },
    asignacion: null,
    estado: "propuesto",
    reportado_por: pedro,
    creado_en: "2026-12-19T10:10:00-03:00",
    aprobado_por: null,
    aprobado_en: null,
    cerrado_en: null,
  },
  {
    id: "hal-casa-002",
    ...deCasa,
    codigo: "H-002",
    texto: "En la galería del segundo piso hay un cable pelado colgando del cielo, cerca de la escalera",
    foto_url: null,
    zona: enCasa("C2-GAL", { x: 3.2, y: 7.6 }),
    tipo: "Cable expuesto",
    partida: { id: "par-casa-411", codigo: "4.1.1", nombre: "Instalación eléctrica interior" },
    prioridad: "rojo",
    solucion_propuesta: "Cortar el circuito en el tablero, aislar el cable y canalizarlo hoy.",
    asignacion_propuesta: { cuadrilla: { id: "cua-casa-ele", nombre: "Cuadrilla Casa Eléctrica" }, trabajador: { id: "tra-casa-bravo", nombre: "C. Bravo" } },
    asignacion: { cuadrilla: { id: "cua-casa-ele", nombre: "Cuadrilla Casa Eléctrica" }, trabajador: { id: "tra-casa-bravo", nombre: "C. Bravo" } },
    estado: "aprobado",
    reportado_por: pedro,
    creado_en: "2026-12-19T09:40:00-03:00",
    aprobado_por: carla,
    aprobado_en: "2026-12-19T09:55:00-03:00",
    cerrado_en: null,
  },
  {
    id: "hal-casa-001",
    ...deCasa,
    codigo: "H-001",
    texto: "Está saliendo agua por debajo del lavamanos del baño del primer piso, el piso está mojado",
    foto_url: null,
    zona: enCasa("C1-BAN", { x: 5.7, y: 8.2 }),
    tipo: "Filtración",
    partida: { id: "par-casa-321", codigo: "3.2.1", nombre: "Agua potable y alcantarillado" },
    prioridad: "amarillo",
    solucion_propuesta: "Cortar el agua del baño, revisar la unión del desagüe del lavamanos y sellar.",
    asignacion_propuesta: { cuadrilla: { id: "cua-casa-san", nombre: "Cuadrilla Casa Sanitaria" }, trabajador: { id: "tra-casa-toro", nombre: "L. Toro" } },
    asignacion: null,
    estado: "propuesto",
    reportado_por: pedro,
    creado_en: "2026-12-19T09:20:00-03:00",
    aprobado_por: null,
    aprobado_en: null,
    cerrado_en: null,
  },
].map((h) => Hallazgo.parse(h));

const planoDosPisos = Plano.parse(casaDosPisos);
const deDosPisos = { empresa_id: planoDosPisos.empresa_id, obra_id: planoDosPisos.obra_id };
const enDosPisos = (codigo: string, punto: { x: number; y: number }) => {
  const r = planoDosPisos.recintos.find((x) => x.codigo === codigo)!;
  return { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto };
};
const sinDecidir = { asignacion: null, estado: "propuesto", aprobado_por: null, aprobado_en: null, cerrado_en: null };
const hallazgosDosPisos = [
  {
    id: "hal-dos-004",
    ...deDosPisos,
    codigo: "H-004",
    texto: "En el dormitorio principal la pintura del muro de la ventana se está soltando",
    foto_url: null,
    zona: enDosPisos("C2-DOR1", { x: 2.2, y: 7.4 }),
    tipo: "Pintura descascarada",
    partida: { id: "par-dos-511", codigo: "5.1.1", nombre: "Revestimientos y pinturas" },
    prioridad: "verde",
    solucion_propuesta: "Raspar la pintura suelta, aplicar sellador y repintar con dos manos.",
    asignacion_propuesta: { cuadrilla: { id: "cua-dos-ter", nombre: "Cuadrilla Terminaciones" }, trabajador: { id: "tra-dos-munoz", nombre: "A. Muñoz" } },
    ...sinDecidir,
    reportado_por: pedro,
    creado_en: "2026-12-19T11:30:00-03:00",
  },
  {
    id: "hal-dos-003",
    ...deDosPisos,
    codigo: "H-003",
    texto: "Bajo la ducha del baño del segundo piso hay una mancha de humedad que crece",
    foto_url: null,
    zona: enDosPisos("C2-BAN", { x: 1.1, y: 1.2 }),
    tipo: "Filtración",
    partida: { id: "par-dos-321", codigo: "3.2.1", nombre: "Agua potable y alcantarillado" },
    prioridad: "amarillo",
    solucion_propuesta: "Revisar la unión del desagüe de la ducha y volver a impermeabilizar el receptáculo.",
    asignacion_propuesta: { cuadrilla: { id: "cua-dos-san", nombre: "Cuadrilla Sanitaria" }, trabajador: { id: "tra-dos-toro", nombre: "L. Toro" } },
    asignacion: { cuadrilla: { id: "cua-dos-san", nombre: "Cuadrilla Sanitaria" }, trabajador: { id: "tra-dos-toro", nombre: "L. Toro" } },
    estado: "aprobado",
    reportado_por: pedro,
    creado_en: "2026-12-19T10:50:00-03:00",
    aprobado_por: carla,
    aprobado_en: "2026-12-19T11:05:00-03:00",
    cerrado_en: null,
  },
  {
    id: "hal-dos-002",
    ...deDosPisos,
    codigo: "H-002",
    texto: "El enchufe de la cocina, al lado del lavaplatos, saca chispas al enchufar",
    foto_url: null,
    zona: enDosPisos("C1-COC", { x: 8.6, y: 7.3 }),
    tipo: "Enchufe en mal estado",
    partida: { id: "par-dos-411", codigo: "4.1.1", nombre: "Instalación eléctrica interior" },
    prioridad: "rojo",
    solucion_propuesta: "Cortar el circuito de la cocina en el tablero y cambiar el enchufe hoy.",
    asignacion_propuesta: { cuadrilla: { id: "cua-dos-ele", nombre: "Cuadrilla Eléctrica" }, trabajador: { id: "tra-dos-bravo", nombre: "C. Bravo" } },
    ...sinDecidir,
    reportado_por: pedro,
    creado_en: "2026-12-19T10:20:00-03:00",
  },
  {
    id: "hal-dos-001",
    ...deDosPisos,
    codigo: "H-001",
    texto: "En el living el guardapolvo de la pared del fondo está suelto",
    foto_url: null,
    zona: enDosPisos("C1-LIV", { x: 1.6, y: 4.2 }),
    tipo: "Guardapolvo suelto",
    partida: { id: "par-dos-511", codigo: "5.1.1", nombre: "Revestimientos y pinturas" },
    prioridad: "verde",
    solucion_propuesta: "Volver a pegar el guardapolvo con adhesivo de montaje y clavos sin cabeza.",
    asignacion_propuesta: { cuadrilla: { id: "cua-dos-ter", nombre: "Cuadrilla Terminaciones" }, trabajador: { id: "tra-dos-munoz", nombre: "A. Muñoz" } },
    ...sinDecidir,
    reportado_por: pedro,
    creado_en: "2026-12-19T09:45:00-03:00",
  },
].map((h) => Hallazgo.parse(h));

const planoDepto = Plano.parse(deptoInstalaciones);
const enDepto = (codigo: string, punto: { x: number; y: number }) => {
  const r = planoDepto.recintos.find((x) => x.codigo === codigo)!;
  return { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto };
};
const deDepto = { empresa_id: planoDepto.empresa_id, obra_id: planoDepto.obra_id };
const hallazgosDepto = [
  {
    id: "hal-depto-002",
    ...deDepto,
    codigo: "H-002",
    texto: "El enchufe de la cocina que está al lado de la logia se calienta y huele a quemado",
    foto_url: null,
    zona: enDepto("R-105", { x: 11.1, y: 5.5 }),
    tipo: "Enchufe en mal estado",
    partida: { id: "par-depto-411", codigo: "4.1.1", nombre: "Instalación eléctrica interior" },
    prioridad: "rojo",
    solucion_propuesta: "Cortar el circuito de enchufes en el tablero de la cocina y cambiar el enchufe hoy.",
    asignacion_propuesta: { cuadrilla: { id: "cua-depto-ele", nombre: "Cuadrilla Eléctrica" }, trabajador: { id: "tra-depto-bravo", nombre: "C. Bravo" } },
    ...sinDecidir,
    reportado_por: pedro,
    creado_en: "2026-12-19T10:40:00-03:00",
  },
  {
    id: "hal-depto-001",
    ...deDepto,
    codigo: "H-001",
    texto: "Gotea agua bajo el lavamanos del baño, la cañería de agua fría está suelta",
    foto_url: null,
    zona: enDepto("R-102", { x: 8, y: 1.1 }),
    tipo: "Filtración",
    partida: { id: "par-depto-321", codigo: "3.2.1", nombre: "Agua potable y alcantarillado" },
    prioridad: "amarillo",
    solucion_propuesta: "Cerrar la llave de paso del baño, apretar la unión de agua fría del lavamanos y revisar que no quede humedad.",
    asignacion_propuesta: { cuadrilla: { id: "cua-depto-san", nombre: "Cuadrilla Sanitaria" }, trabajador: { id: "tra-depto-toro", nombre: "L. Toro" } },
    ...sinDecidir,
    reportado_por: pedro,
    creado_en: "2026-12-19T10:05:00-03:00",
  },
].map((h) => Hallazgo.parse(h));

export interface PlanoEjemplo {
  id: string;
  nombre: string;
  /** Para los botones de la pantalla. */
  corto: string;
  plano: Plano;
  hallazgos: typeof hallazgos;
}

export const planosEjemplo: PlanoEjemplo[] = [
  { id: "aromos", nombre: "Los Aromos · 5 capas y hallazgos", corto: "Los Aromos", plano: planoAromos, hallazgos },
  { id: "medidas", nombre: "Planilla con medidas · 2 pisos", corto: "Con medidas", plano: Plano.parse(conMedidas), hallazgos: [] },
  { id: "casa", nombre: "Casa FZK · casa real de 2 pisos con hallazgos", corto: "Casa FZK", plano: planoCasa, hallazgos: hallazgosCasa },
  { id: "dos-pisos", nombre: "Casa de 2 pisos · piezas en ambos pisos, con techo", corto: "Casa 2 pisos", plano: planoDosPisos, hallazgos: hallazgosDosPisos },
  { id: "instalaciones", nombre: "Depto con instalaciones · desde un CAD, cada una en su recinto", corto: "Instalaciones", plano: planoDepto, hallazgos: hallazgosDepto },
  { id: "duplex", nombre: "Duplex desde un DWG · 2 plantas, recintos deducidos", corto: "Duplex DWG", plano: Plano.parse(duplexDwg), hallazgos: [] },
  { id: "solo-m2", nombre: "Planilla solo con m² · subterráneo", corto: "Solo m²", plano: Plano.parse(soloM2), hallazgos: [] },
];

/** Área común para dibujar los planos de ejemplo: así se comparan a simple vista, a la misma escala. */
export const marcoEjemplos = marcoDe(planosEjemplo.map((p) => p.plano));
