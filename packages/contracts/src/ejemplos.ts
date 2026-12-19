/**
 * Datos ficticios para avanzar sin backend. Personas, empresa y obra son inventadas.
 * Se importan aparte para que no lleguen a producción:
 *
 *   import { hallazgos, plano } from "@trenoma/contracts/ejemplos";
 */
import type { PersonaRef, Rol } from "./comun.ts";
import type { Asignacion, Hallazgo, Zona } from "./hallazgo.ts";
import type { Cuadrilla, Empresa, FilaRecinto, Obra, Partida, Proyecto } from "./obra.ts";
import type { CapaPlano, ElementoPlano, Nivel, Plano, Punto, Recinto } from "./plano.ts";
import type { Quien, Registro } from "./registro.ts";
import type { Token } from "./token.ts";

export const empresa: Empresa = { id: "emp-andes", nombre: "Constructora Andes Sur (ficticia)" };
/** Proyectos de la empresa: el primero tiene la obra con datos; los demás, construcciones vacías. */
export const proyectos: Proyecto[] = [
  {
    id: "pro-aromos",
    empresa_id: empresa.id,
    nombre: "Condominio Los Aromos",
    ubicacion: "Ñuñoa, Santiago",
    descripcion: "Dos edificios de departamentos con subterráneo común",
  },
  { id: "pro-maipu", empresa_id: empresa.id, nombre: "Plaza Maipú", ubicacion: "Maipú, Santiago", descripcion: null },
];
export const obra: Obra = { id: "obra-aromos", empresa_id: empresa.id, nombre: "Edificio Los Aromos", proyecto_id: "pro-aromos" };
/** Todas las construcciones de la empresa. Solo `obra` trae plano, hallazgos y registro. */
export const obras: Obra[] = [
  obra,
  { id: "obra-aromos-b", empresa_id: empresa.id, nombre: "Torre B Los Aromos", proyecto_id: "pro-aromos" },
  { id: "obra-maipu-1", empresa_id: empresa.id, nombre: "Edificio Plaza Maipú", proyecto_id: "pro-maipu" },
];
const deObra = { empresa_id: empresa.id, obra_id: obra.id };

/** Un usuario por rol, con la forma del token ya verificado. Vence en 2030. */
const usuario = (sub: string, nombre: string, rol: Rol): Token => ({
  sub,
  nombre,
  rol,
  empresa_id: empresa.id,
  exp: 1893456000,
});
export const usuarios: Record<Rol, Token> = {
  jefa_obra: usuario("usr-carla", "Carla Muñoz", "jefa_obra"),
  capataz: usuario("usr-pedro", "Pedro Soto", "capataz"),
  prevencionista: usuario("usr-ines", "Inés Araya", "prevencionista"),
  oficina_tecnica: usuario("usr-tomas", "Tomás Leiva", "oficina_tecnica"),
  administrador_contrato: usuario("usr-elena", "Elena Pizarro", "administrador_contrato"),
  bodeguero: usuario("usr-raul", "Raúl Cortés", "bodeguero"),
};

export const partidas: Partida[] = [
  { ...deObra, id: "par-142", codigo: "1.4.2", nombre: "Protecciones colectivas", especialidad: "obra_gruesa" },
  { ...deObra, id: "par-321", codigo: "3.2.1", nombre: "Impermeabilización", especialidad: "sanitaria" },
  { ...deObra, id: "par-413", codigo: "4.1.3", nombre: "Cajas y enchufes", especialidad: "electrica" },
  { ...deObra, id: "par-421", codigo: "4.2.1", nombre: "Tableros eléctricos", especialidad: "electrica" },
  { ...deObra, id: "par-524", codigo: "5.2.4", nombre: "Sellos de ventanas", especialidad: "terminaciones" },
  { ...deObra, id: "par-531", codigo: "5.3.1", nombre: "Pintura interior", especialidad: "terminaciones" },
];

export const cuadrillas: Cuadrilla[] = [
  {
    ...deObra,
    id: "cua-gruesa-2",
    nombre: "Cuadrilla Obra gruesa 2",
    especialidad: "obra_gruesa",
    trabajadores: [
      { id: "tra-reyes", nombre: "J. Reyes", disponible: true },
      { id: "tra-paredes", nombre: "H. Paredes", disponible: false },
    ],
  },
  {
    ...deObra,
    id: "cua-sanitaria-1",
    nombre: "Cuadrilla Sanitaria 1",
    especialidad: "sanitaria",
    trabajadores: [{ id: "tra-rojas", nombre: "M. Rojas", disponible: true }],
  },
  {
    ...deObra,
    id: "cua-electrica",
    nombre: "Cuadrilla Eléctrica",
    especialidad: "electrica",
    trabajadores: [
      { id: "tra-vega", nombre: "L. Vega", disponible: true },
      { id: "tra-nunez", nombre: "C. Núñez", disponible: true },
    ],
  },
  {
    // Sin nadie disponible: caso en que el agente no puede proponer a quién asignar.
    ...deObra,
    id: "cua-terminaciones",
    nombre: "Cuadrilla Terminaciones",
    especialidad: "terminaciones",
    trabajadores: [{ id: "tra-salas", nombre: "P. Salas", disponible: false }],
  },
];

// --- Plano: dos pisos iguales de 14 x 9,5 m ---

const ANCHO = 14;
const LARGO = 9.5;
const GROSOR = 0.15;
const ALTURA = 2.4;

export const niveles: Nivel[] = [
  { numero: 1, nombre: "Piso 1", cota: 0, altura: ALTURA },
  { numero: 2, nombre: "Piso 2", cota: 2.6, altura: ALTURA },
];

const rect = (x: number, y: number, ancho: number, largo: number): Punto[] => [
  { x, y },
  { x: x + ancho, y },
  { x: x + ancho, y: y + largo },
  { x, y: y + largo },
];

function recintosDe(nivel: number): Recinto[] {
  const recinto = (codigo: string, nombre: string, x: number, y: number, ancho: number, largo: number): Recinto => ({
    id: `rec-${codigo.toLowerCase()}`,
    codigo,
    nombre,
    nivel,
    m2: ancho * largo,
    poligono: rect(x, y, ancho, largo),
  });
  const n = `${nivel}0`;
  return [
    recinto(`D-${n}1-E`, `D-${n}1 · Estar`, 0, 0, 5, 4),
    recinto(`D-${n}1-B`, `D-${n}1 · Baño`, 5, 0, 2, 4),
    recinto(`D-${n}2-D1`, `D-${n}2 · Dormitorio 1`, 7, 0, 5, 4),
    recinto(`D-${n}2-B`, `D-${n}2 · Baño`, 12, 0, 2, 4),
    recinto(`P-${n}1`, `Piso ${nivel} · Pasillo P-${n}1`, 0, 4, 11.5, 1.5),
    recinto(`ESC-${nivel}`, `Piso ${nivel} · Escalera`, 11.5, 4, 2.5, 1.5),
    recinto(`D-${n}4-E`, `D-${n}4 · Estar`, 0, 5.5, 5, 4),
    recinto(`D-${n}4-B`, `D-${n}4 · Baño`, 5, 5.5, 2, 4),
    recinto(`D-${n}3-D1`, `D-${n}3 · Dormitorio 1`, 7, 5.5, 5, 4),
    recinto(`D-${n}3-B`, `D-${n}3 · Baño`, 12, 5.5, 2, 4),
  ];
}

const recintos = niveles.flatMap((n) => recintosDe(n.numero));

/** La misma planta, como llegaría desde la planilla. Entrada de `API.generarPlano`. */
export const filasRecintos: FilaRecinto[] = recintos.map(({ codigo, nombre, nivel, m2 }) => ({ codigo, nombre, nivel, m2 }));

function capasDe(nivel: number): CapaPlano[] {
  let n = 0;
  const id = (capa: string) => `${capa}-${nivel}-${++n}`;
  const solido = (capa: string, puntos: Punto[], base = 0, altura = ALTURA): ElementoPlano => ({
    id: id(capa),
    nivel,
    forma: "poligono",
    puntos,
    base,
    altura,
  });
  const linea = (capa: string, base: number, ...xy: [number, number][]): ElementoPlano => ({
    id: id(capa),
    nivel,
    forma: "linea",
    puntos: xy.map(([x, y]) => ({ x, y })),
    base,
  });
  const muroH = (capa: string, x1: number, x2: number, y: number) => solido(capa, rect(x1, y, x2 - x1, GROSOR));
  const muroV = (capa: string, x: number, y1: number, y2: number) => solido(capa, rect(x, y1, GROSOR, y2 - y1));
  // Muro del pasillo con un vano de puerta de 0,9 m por recinto.
  const conPuertas = (y: number) =>
    [[0, 2], [2.9, 5.5], [6.4, 9], [9.9, 12.5], [13.4, ANCHO]].map(([a, b]) => muroH("arquitectura", a!, b!, y));
  const banos = [6, 13];

  return [
    {
      id: "arquitectura",
      elementos: [
        ...conPuertas(4 - GROSOR),
        ...conPuertas(5.5),
        ...[5, 7, 12].flatMap((x) => [
          muroV("arquitectura", x, GROSOR, 4 - GROSOR),
          muroV("arquitectura", x, 5.5 + GROSOR, LARGO - GROSOR),
        ]),
      ],
    },
    {
      id: "estructura",
      elementos: [
        muroH("estructura", 0, ANCHO, 0),
        muroH("estructura", 0, ANCHO, LARGO - GROSOR),
        muroV("estructura", 0, GROSOR, LARGO - GROSOR),
        muroV("estructura", ANCHO - GROSOR, GROSOR, LARGO - GROSOR),
        ...[4 - 0.3, 5.5].flatMap((y) => [0, 6.85, ANCHO - 0.3].map((x) => solido("estructura", rect(x, y, 0.3, 0.3)))),
      ],
    },
    {
      id: "electrica",
      elementos: [
        linea("electrica", 2.2, [0.4, 4.4], [11.3, 4.4]),
        ...[3.5, 8].flatMap((x) => [
          linea("electrica", 2.2, [x, 4.4], [x, 0.4]),
          linea("electrica", 2.2, [x, 4.4], [x, 9.1]),
        ]),
      ],
    },
    {
      id: "sanitaria",
      elementos: banos.flatMap((x) => [
        linea("sanitaria", 0.1, [x, 0.5], [x, 3.5]),
        linea("sanitaria", 0.1, [x, 6], [x, 9]),
        // Shaft
        solido("sanitaria", rect(x + 0.35, 6, 0.4, 0.6)),
      ]),
    },
    {
      id: "clima",
      elementos: [solido("clima", rect(0.5, 4.95, 10.5, 0.3), 2.1, 0.25)],
    },
    {
      // 3.25 · Red de gas por el pasillo, con su medidor, y un arranque a cada departamento.
      id: "gas",
      elementos: [
        { ...linea("gas", 0.3, [13, 4.7], [1, 4.7]), tipo: "Red de gas" },
        ...[2.5, 9.5].map((x) => ({ ...linea("gas", 0.3, [x, 4.7], [x, 3.4]), tipo: "Red de gas" })),
        { ...solido("gas", rect(12.6, 4.45, 0.3, 0.2), 0.8, 0.35), tipo: "Medidor de gas" },
      ],
    },
  ];
}

const capasPorNivel = niveles.map((n) => capasDe(n.numero));

export const plano: Plano = {
  id: "pla-aromos",
  ...deObra,
  ancho: ANCHO,
  largo: LARGO,
  niveles,
  recintos,
  capas: capasPorNivel[0]!.map(({ id }) => ({
    id,
    elementos: capasPorNivel.flatMap((capas) => capas.find((c) => c.id === id)!.elementos),
  })),
  validado: false,
  creado_en: "2026-12-17T09:00:00-03:00",
};

// --- Hallazgos ---

const ref = (t: Token): PersonaRef => ({ id: t.sub, nombre: t.nombre });
const carla = ref(usuarios.jefa_obra);
const pedro = ref(usuarios.capataz);

const buscar = <T extends object>(lista: T[], campo: keyof T, valor: string): T => {
  const x = lista.find((i) => i[campo] === valor);
  if (!x) throw new Error(`No hay ejemplo con ${String(campo)} = ${valor}`);
  return x;
};
const partida = (codigo: string): Hallazgo["partida"] => {
  const p = buscar(partidas, "codigo", codigo);
  return { id: p.id, codigo: p.codigo, nombre: p.nombre };
};
const asignar = (cuadrillaId: string, trabajadorId: string): Asignacion => {
  const c = buscar(cuadrillas, "id", cuadrillaId);
  const t = buscar(c.trabajadores, "id", trabajadorId);
  return { cuadrilla: { id: c.id, nombre: c.nombre }, trabajador: { id: t.id, nombre: t.nombre } };
};
const zona = (codigo: string, punto: Punto | null): Zona => {
  const r = buscar(recintos, "codigo", codigo);
  return { recinto_id: r.id, codigo: r.codigo, nombre: r.nombre, nivel: r.nivel, punto };
};
/** Imagen de relleno embebida: funciona sin red y sin archivos. */
const foto = (titulo: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#eceae4"/><g fill="#5a5e66" font-family="sans-serif" text-anchor="middle"><text x="200" y="145" font-size="26">${titulo}</text><text x="200" y="180" font-size="18">Foto de ejemplo</text></g></svg>`,
  )}`;

const sinAprobar = { asignacion: null, aprobado_por: null, aprobado_en: null, cerrado_en: null };

/** Del más nuevo al más antiguo. Hay al menos uno por estado y por prioridad. */
export const hallazgos: Hallazgo[] = [
  {
    // Sin zona, foto ni asignación: el agente no pudo completar todo.
    id: "hal-032",
    ...deObra,
    ...sinAprobar,
    codigo: "H-032",
    texto: "Una ventana quedó sin sello y entra agua, no anoté en qué depto.",
    foto_url: null,
    zona: null,
    tipo: "Ventana sin sello",
    partida: partida("5.2.4"),
    prioridad: "amarillo",
    solucion_propuesta: "Confirmar el departamento con el capataz y rehacer el sello perimetral de la ventana.",
    asignacion_propuesta: null,
    estado: "propuesto",
    reportado_por: pedro,
    creado_en: "2026-12-18T10:05:00-03:00",
  },
  {
    id: "hal-031",
    ...deObra,
    ...sinAprobar,
    codigo: "H-031",
    texto: "Borde de losa sin baranda al lado de la escalera, pasa gente.",
    foto_url: foto("Borde de losa"),
    zona: zona("P-201", { x: 11, y: 4.75 }),
    tipo: "Falta baranda en losa",
    partida: partida("1.4.2"),
    prioridad: "rojo",
    solucion_propuesta: "Instalar baranda provisoria de 1 m con rodapié y cerrar el paso con cinta hasta terminar.",
    asignacion_propuesta: asignar("cua-gruesa-2", "tra-reyes"),
    estado: "propuesto",
    reportado_por: pedro,
    creado_en: "2026-12-18T09:42:00-03:00",
  },
  {
    id: "hal-030",
    ...deObra,
    ...sinAprobar,
    codigo: "H-030",
    texto: "Muro del estar manchado, hay que pintar de nuevo.",
    foto_url: foto("Muro manchado"),
    zona: zona("D-201-E", { x: 0.6, y: 2 }),
    tipo: "Mancha en muro",
    partida: partida("5.3.1"),
    prioridad: "verde",
    solucion_propuesta: "Lijar la zona y aplicar una mano de pintura.",
    asignacion_propuesta: null,
    estado: "rechazado",
    reportado_por: ref(usuarios.prevencionista),
    creado_en: "2026-12-18T08:20:00-03:00",
  },
  {
    id: "hal-029",
    ...deObra,
    codigo: "H-029",
    texto: "Mancha de humedad en muro del shaft, parece la matriz.",
    foto_url: foto("Humedad en shaft"),
    zona: zona("D-204-B", { x: 6.2, y: 6.3 }),
    tipo: "Filtración en shaft",
    partida: partida("3.2.1"),
    prioridad: "amarillo",
    solucion_propuesta: "Revisar unión de PVC en shaft y reimpermeabilizar el muro afectado.",
    asignacion_propuesta: asignar("cua-sanitaria-1", "tra-rojas"),
    asignacion: asignar("cua-sanitaria-1", "tra-rojas"),
    estado: "modificado",
    reportado_por: pedro,
    creado_en: "2026-12-18T08:15:00-03:00",
    aprobado_por: carla,
    aprobado_en: "2026-12-18T08:30:00-03:00",
    cerrado_en: null,
  },
  {
    id: "hal-028",
    ...deObra,
    codigo: "H-028",
    texto: "Tablero del pasillo sin tapa, quedaron los cables a la vista.",
    foto_url: foto("Tablero sin tapa"),
    zona: zona("P-101", { x: 0.8, y: 4.4 }),
    tipo: "Tablero sin tapa",
    partida: partida("4.2.1"),
    prioridad: "rojo",
    solucion_propuesta: "Cortar la energía del tablero, instalar la tapa y señalizar.",
    asignacion_propuesta: asignar("cua-electrica", "tra-nunez"),
    asignacion: asignar("cua-electrica", "tra-nunez"),
    estado: "cerrado",
    reportado_por: pedro,
    creado_en: "2026-12-17T17:25:00-03:00",
    aprobado_por: carla,
    aprobado_en: "2026-12-17T17:31:00-03:00",
    cerrado_en: "2026-12-17T18:50:00-03:00",
  },
  {
    id: "hal-027",
    ...deObra,
    codigo: "H-027",
    texto: "Caja de enchufe 3 cm corrida respecto del plano.",
    foto_url: foto("Caja de enchufe"),
    zona: zona("D-202-D1", null),
    tipo: "Enchufe descentrado",
    partida: partida("4.1.3"),
    prioridad: "verde",
    solucion_propuesta: "Reubicar caja antes de empaste.",
    asignacion_propuesta: asignar("cua-electrica", "tra-vega"),
    asignacion: asignar("cua-electrica", "tra-vega"),
    estado: "aprobado",
    reportado_por: pedro,
    creado_en: "2026-12-17T17:10:00-03:00",
    aprobado_por: carla,
    aprobado_en: "2026-12-17T17:20:00-03:00",
    cerrado_en: null,
  },
];

// --- Registro ---

const agente: Quien = { tipo: "agente" };
const jefa: Quien = { tipo: "persona", ...carla, rol: "jefa_obra" };
const oficina: Quien = { tipo: "persona", ...ref(usuarios.oficina_tecnica), rol: "oficina_tecnica" };

const anotar = (
  id: string,
  cuando: string,
  quien: Quien,
  accion: Registro["accion"],
  que: string,
  hallazgo_id: string | null = null,
  por_que: string | null = null,
): Registro => ({ id, ...deObra, hallazgo_id, quien, accion, que, cuando, por_que });

/** Del más nuevo al más antiguo. */
export const registro: Registro[] = [
  anotar("reg-14", "2026-12-18T10:05:00-03:00", agente, "proponer", "propuso el hallazgo H-032 como amarillo", "hal-032"),
  anotar("reg-13", "2026-12-18T09:42:00-03:00", agente, "proponer", "propuso el hallazgo H-031 como rojo", "hal-031"),
  anotar("reg-12", "2026-12-18T08:34:00-03:00", jefa, "rechazar", "rechazó el hallazgo H-030", "hal-030", "Es polvo de la pulida, sale con la limpieza final."),
  anotar("reg-11", "2026-12-18T08:30:00-03:00", jefa, "cambiar", "cambió H-029 de rojo a amarillo", "hal-029", "No hay riesgo para personas, sí para terminaciones."),
  anotar("reg-10", "2026-12-18T08:20:00-03:00", agente, "proponer", "propuso el hallazgo H-030 como verde", "hal-030"),
  anotar("reg-09", "2026-12-18T08:15:00-03:00", agente, "proponer", "propuso el hallazgo H-029 como rojo", "hal-029"),
  anotar("reg-08", "2026-12-18T07:45:00-03:00", jefa, "reanudar_agente", "reanudó el agente"),
  anotar("reg-07", "2026-12-17T19:02:00-03:00", jefa, "pausar_agente", "pausó el agente", null, "Fin de la jornada."),
  anotar("reg-06", "2026-12-17T18:50:00-03:00", jefa, "cerrar", "cerró el hallazgo H-028", "hal-028"),
  anotar("reg-05", "2026-12-17T17:31:00-03:00", jefa, "aprobar", "aprobó el hallazgo H-028", "hal-028"),
  anotar("reg-04", "2026-12-17T17:25:00-03:00", agente, "proponer", "propuso el hallazgo H-028 como rojo", "hal-028"),
  anotar("reg-03", "2026-12-17T17:20:00-03:00", jefa, "aprobar", "aprobó el hallazgo H-027", "hal-027"),
  anotar("reg-02", "2026-12-17T17:10:00-03:00", agente, "proponer", "propuso el hallazgo H-027 como verde", "hal-027"),
  anotar("reg-01", "2026-12-17T09:00:00-03:00", oficina, "generar_plano", "generó el plano desde la planilla de recintos"),
];
