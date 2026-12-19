/**
 * Obra en marcha para los indicadores en modo de ejemplo (tarea 3.6): los mismos 16 hallazgos de Edificio
 * Los Aromos que carga `datos/demo/obra-en-marcha.sql` (3.17), con fechas contadas desde ahora como lo hace
 * ese archivo, pero con los ids del modo de ejemplo (`@trenoma/contracts/ejemplos`). Datos ficticios.
 * Sin dependencias de Next, para probarlo solo.
 */
import type { Asignacion, Hallazgo, PersonaRef, Prioridad } from "@trenoma/contracts";
import { obra, plano, usuarios } from "@trenoma/contracts/ejemplos";
import { diaEnChile, sumarDias } from "../lib/plano/semaforo.ts";

const ref = (rol: keyof typeof usuarios): PersonaRef => ({ id: usuarios[rol].sub, nombre: usuarios[rol].nombre });
const PEDRO = ref("capataz");
const INES = ref("prevencionista");
const CARLA = ref("jefa_obra");

const PARTIDAS: Record<string, string> = {
  "1.4.2": "Protecciones colectivas",
  "1.5.1": "Aseo y retiro de escombros",
  "2.1.3": "Reparación de hormigón",
  "3.2.1": "Impermeabilización",
  "3.3.2": "Redes de agua y alcantarillado",
  "4.1.3": "Cajas y enchufes",
  "5.2.4": "Sellos de ventanas",
  "5.3.1": "Pintura interior",
  "5.4.1": "Cerámicas y pisos",
  "6.1.1": "Ductos de extracción",
};

const CUADRILLAS = {
  gruesa: { id: "cua-gruesa-2", nombre: "Cuadrilla Obra gruesa 2" },
  sanitaria: { id: "cua-sanitaria-1", nombre: "Cuadrilla Sanitaria 1" },
  electrica: { id: "cua-electrica", nombre: "Cuadrilla Eléctrica" },
  terminaciones: { id: "cua-terminaciones", nombre: "Cuadrilla Terminaciones" },
  clima: { id: "cua-clima", nombre: "Cuadrilla Clima" },
} as const;

const asignar = (cuadrilla: keyof typeof CUADRILLAS, trabajador?: string): Asignacion => ({
  cuadrilla: CUADRILLAS[cuadrilla],
  trabajador: trabajador ? { id: `tra-${trabajador.split(" ").at(-1)!.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()}`, nombre: trabajador } : null,
});

/** Desfase de Chile en un instante, como "-03:00". */
function desfase(fecha: Date): string {
  const nombre = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", timeZoneName: "longOffset" })
    .formatToParts(fecha)
    .find((p) => p.type === "timeZoneName")?.value;
  return nombre?.match(/GMT([+-]\d{2}:\d{2})/)?.[1] ?? "-03:00";
}

/** Una hora de Chile hace tantos días, como `pg_temp.dia(hace, hora)` del archivo SQL. */
function dia(ahora: Date, hace: number, hora: string): string {
  const fecha = sumarDias(diaEnChile(ahora), -hace);
  const tentativo = new Date(`${fecha}T${hora}:00-03:00`);
  return `${fecha}T${hora}:00${desfase(tentativo)}`;
}

/** Hace tantos minutos, con el desfase de Chile. */
function hace(ahora: Date, minutos: number): string {
  const t = new Date(ahora.getTime() - minutos * 60_000);
  const local = new Date(t.getTime() + offsetMinutos(desfase(t)) * 60_000).toISOString().slice(0, 19);
  return `${local}${desfase(t)}`;
}
const offsetMinutos = (d: string) => (d.startsWith("-") ? -1 : 1) * (Number(d.slice(1, 3)) * 60 + Number(d.slice(4, 6)));

interface Fila {
  n: number;
  recinto: string | null;
  texto: string;
  tipo: string;
  partida: string;
  prioridad: Prioridad;
  solucion: string;
  propuesta: Asignacion | null;
  asignacion?: Asignacion;
  estado: Hallazgo["estado"];
  reporta: PersonaRef;
  creado: string;
  aprobado?: string;
  cerrado?: string;
}

function hallazgo(f: Fila): Hallazgo {
  const r = f.recinto ? plano.recintos.find((x) => x.codigo === f.recinto) : undefined;
  if (f.recinto && !r) throw new Error(`Recinto ${f.recinto} no está en el plano de ejemplo`);
  const codigo = `H-${String(f.n).padStart(3, "0")}`;
  const aprobado = f.estado === "aprobado" || f.estado === "modificado" || f.estado === "cerrado";
  return {
    id: `hal-om-${String(f.n).padStart(3, "0")}`,
    empresa_id: obra.empresa_id,
    obra_id: obra.id,
    codigo,
    texto: f.texto,
    foto_url: null,
    zona: r ? { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto: null } : null,
    tipo: f.tipo,
    partida: { id: `par-${f.partida.replaceAll(".", "")}`, codigo: f.partida, nombre: PARTIDAS[f.partida]! },
    prioridad: f.prioridad,
    solucion_propuesta: f.solucion,
    asignacion_propuesta: f.propuesta,
    asignacion: aprobado ? (f.asignacion ?? f.propuesta) : null,
    estado: f.estado,
    reportado_por: f.reporta,
    creado_en: f.creado,
    aprobado_por: aprobado ? CARLA : null,
    aprobado_en: aprobado ? (f.aprobado ?? f.creado) : null,
    cerrado_en: f.estado === "cerrado" ? (f.cerrado ?? null) : null,
  };
}

/**
 * Cerrados: H-001, H-002 y H-003 a tiempo; H-004 y H-005 atrasados. Rechazado: H-006.
 * En curso: H-007 (rojo, vencido), H-008, H-010 (por vencer), H-011, H-012. Por aprobar: H-009 (vencido), H-013 a H-016.
 */
export function hallazgosObraEnMarcha(ahora: Date = new Date()): Hallazgo[] {
  const d = (dias: number, hora: string) => dia(ahora, dias, hora);
  const m = (minutos: number) => hace(ahora, minutos);
  const filas: Fila[] = [
    { n: 1, recinto: "D-101-B", texto: "Gotea el cielo del baño del 101, parece que viene del baño de arriba", tipo: "Filtración", partida: "3.2.1", prioridad: "amarillo",
      solucion: "Cortar el agua del baño de arriba, buscar por dónde pasa el agua y rehacer el sello de la descarga. Probar con agua antes de cerrar el cielo.",
      propuesta: asignar("sanitaria", "M. Rojas"), estado: "cerrado", reporta: PEDRO, creado: d(11, "09:10"), aprobado: d(11, "10:05"), cerrado: d(7, "16:40") },
    { n: 2, recinto: "ESC-1", texto: "Escalera del piso 1 sin baranda en el descanso, sube gente a cada rato", tipo: "Falta baranda", partida: "1.4.2", prioridad: "rojo",
      solucion: "Cerrar la escalera y señalizar. Instalar la baranda provisoria con su rodapié, fijarla y revisar que no ceda antes de abrir el paso.",
      propuesta: asignar("gruesa", "J. Reyes"), estado: "cerrado", reporta: INES, creado: d(10, "08:25"), aprobado: d(10, "08:31"), cerrado: d(10, "12:50") },
    { n: 3, recinto: "D-102-D1", texto: "Enchufe del dormitorio 1 del 102 quedó chueco", tipo: "Enchufe mal instalado", partida: "4.1.3", prioridad: "verde",
      solucion: "Cortar el circuito, soltar la caja, nivelarla según el plano y volver a fijarla. Probar el enchufe al terminar.",
      propuesta: asignar("electrica", "L. Vega"), estado: "cerrado", reporta: PEDRO, creado: d(10, "15:20"), aprobado: d(10, "17:00"), cerrado: d(8, "11:15") },
    { n: 4, recinto: "D-104-B", texto: "La descarga del lavamanos del 104 quedó suelta, se mueve con la mano", tipo: "Cañería dañada", partida: "3.3.2", prioridad: "amarillo",
      solucion: "Cortar el agua del baño, cambiar la unión suelta y fijar la cañería al muro. Probar la descarga con agua antes de tapar.",
      propuesta: asignar("sanitaria", "S. Fuentes"), estado: "cerrado", reporta: PEDRO, creado: d(13, "11:40"), aprobado: d(12, "08:50"), cerrado: d(3, "17:30") },
    { n: 5, recinto: "D-201-B", texto: "Quedaron cables pelados en el cielo del baño del 201", tipo: "Cable expuesto", partida: "4.1.3", prioridad: "rojo",
      solucion: "Cortar la energía del circuito en el tablero y señalizar. Canalizar los cables, cerrar la caja y probar antes de dar la energía.",
      propuesta: asignar("electrica", "C. Núñez"), estado: "cerrado", reporta: PEDRO, creado: d(6, "16:55"), aprobado: d(6, "17:20"), cerrado: d(5, "09:35") },
    { n: 6, recinto: "D-203-D1", texto: "Muro del dormitorio 1 del 203 todo manchado", tipo: "Mancha en muro", partida: "5.3.1", prioridad: "verde",
      solucion: "Lijar la zona manchada y aplicar una mano de pintura.",
      propuesta: asignar("terminaciones", "P. Salas"), estado: "rechazado", reporta: INES, creado: d(6, "10:15") },
    { n: 7, recinto: "D-203-B", texto: "Está saliendo agua por el piso del baño del 203, pasa al piso de abajo", tipo: "Filtración", partida: "3.2.1", prioridad: "rojo",
      solucion: "Cortar el agua del baño, buscar el punto de la fuga y reponer la impermeabilización del piso.",
      propuesta: asignar("sanitaria", "M. Rojas"), asignacion: asignar("sanitaria", "S. Fuentes"), estado: "modificado", reporta: PEDRO, creado: d(2, "15:30"), aprobado: d(2, "15:52") },
    { n: 8, recinto: "D-202-B", texto: "Cerámica suelta al lado de la ducha en el baño del 202", tipo: "Terminación dañada", partida: "5.4.1", prioridad: "verde",
      solucion: "Retirar la cerámica suelta, limpiar la base y volver a pegarla. Revisar las de al lado golpeándolas.",
      propuesta: asignar("terminaciones", "P. Salas"), estado: "aprobado", reporta: PEDRO, creado: d(4, "12:05"), aprobado: d(4, "12:40") },
    { n: 9, recinto: "D-204-E", texto: "Grieta en el muro del estar del 204, va desde la puerta hasta el cielo", tipo: "Grieta", partida: "2.1.3", prioridad: "amarillo",
      solucion: "Marcar los extremos de la grieta con fecha para ver si crece y pedir a la oficina técnica que la revise. Reparar según lo que digan.",
      propuesta: asignar("gruesa", "H. Paredes"), estado: "propuesto", reporta: INES, creado: d(8, "09:45") },
    { n: 10, recinto: "D-103-B", texto: "Cañería del baño del 103 golpea y vibra cuando dan el agua", tipo: "Cañería dañada", partida: "3.3.2", prioridad: "amarillo",
      solucion: "Cortar el agua, revisar las fijaciones de la cañería y poner las que faltan. Probar con agua antes de cerrar el shaft.",
      propuesta: asignar("sanitaria", "S. Fuentes"), estado: "aprobado", reporta: PEDRO, creado: m(150 * 60), aprobado: m(148 * 60) },
    { n: 11, recinto: "D-101-E", texto: "Ventana del estar 101 sin sello abajo, se metió el agua con la lluvia", tipo: "Ventana sin sello", partida: "5.2.4", prioridad: "amarillo",
      solucion: "Secar el marco, retirar los restos de sello y volver a sellar todo el contorno. Probar con agua por fuera.",
      propuesta: asignar("terminaciones", "V. Tapia"), estado: "aprobado", reporta: PEDRO, creado: d(2, "09:20"), aprobado: d(2, "10:10") },
    { n: 12, recinto: "ESC-1", texto: "Dejaron pallets en la escalera del piso 1, no se puede pasar con material", tipo: "Paso obstruido", partida: "1.5.1", prioridad: "amarillo",
      solucion: "Señalizar el paso, retirar los pallets al acopio y dejar la escalera despejada en todo su ancho.",
      propuesta: asignar("gruesa", "J. Reyes"), estado: "aprobado", reporta: INES, creado: d(1, "17:40"), aprobado: d(1, "18:05") },
    { n: 13, recinto: "D-203-D1", texto: "Rejilla de ventilación suelta en el dormitorio 1 del 203", tipo: "Ducto dañado", partida: "6.1.1", prioridad: "verde",
      solucion: "Retirar la rejilla, revisar que el ducto esté bien unido y volver a fijarla.",
      propuesta: asignar("clima"), estado: "propuesto", reporta: PEDRO, creado: d(1, "11:30") },
    { n: 14, recinto: "D-102-D1", texto: "Cable pelado colgando en el dormitorio 1 del 102, al lado de la puerta", tipo: "Cable expuesto", partida: "4.1.3", prioridad: "rojo",
      solucion: "Cortar la energía del circuito y cerrar la pieza. Aislar el cable, canalizarlo y probar antes de dar la energía.",
      propuesta: asignar("electrica", "L. Vega"), estado: "propuesto", reporta: PEDRO, creado: m(35) },
    { n: 15, recinto: null, texto: "Una ventana quedó sin sello y entra agua, no anoté en qué depto", tipo: "Ventana sin sello", partida: "5.2.4", prioridad: "amarillo",
      solucion: "Confirmar el departamento con el capataz. Retirar el sello malo y volver a sellar el contorno de la ventana.",
      propuesta: asignar("terminaciones", "V. Tapia"), estado: "propuesto", reporta: PEDRO, creado: m(150) },
    { n: 16, recinto: "D-204-E", texto: "Falta la tapa de un interruptor en el estar del 204", tipo: "Enchufe mal instalado", partida: "4.1.3", prioridad: "verde",
      solucion: "Cortar el circuito, poner la tapa que falta y revisar que el interruptor quede firme.",
      propuesta: asignar("electrica", "L. Vega"), estado: "propuesto", reporta: PEDRO, creado: m(95) },
  ];
  return filas.map(hallazgo);
}
