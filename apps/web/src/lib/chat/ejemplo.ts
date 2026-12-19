/**
 * Respuesta de ejemplo del chat, para probar la pantalla sin el agente (services/agente) ni llaves de IA.
 * No clasifica de verdad: busca palabras de la frase y arma un hallazgo propuesto con datos ficticios.
 * Cuando el agente esté conectado (AGENTE_URL), esto no se usa.
 */
import type { Hallazgo, PersonaRef, Prioridad, Token, ZonaMarcada } from "@trenoma/contracts";
import { cuadrillas, partidas, plano } from "@trenoma/contracts/ejemplos";

interface Regla {
  palabras: RegExp;
  tipo: string;
  prioridad: Prioridad;
  partida: string;
  cuadrilla: string;
  solucion: string;
}

// La primera que calce gana. Orden: lo más grave primero.
const REGLAS: Regla[] = [
  {
    palabras: /baranda|caída|caida|vacío|vacio|borde|andamio|arnés|arnes/i,
    tipo: "Falta baranda",
    prioridad: "rojo",
    partida: "1.4.2",
    cuadrilla: "cua-gruesa-2",
    solucion: "Cerrar el paso y señalizar el borde. Instalar una baranda provisoria firme, con rodapié. Revisar que no ceda antes de abrir el paso.",
  },
  {
    palabras: /agua|filtra|gotea|húmed|humed|mojad|fuga|cañer|caner/i,
    tipo: "Filtración",
    prioridad: "rojo",
    partida: "3.2.1",
    cuadrilla: "cua-sanitaria-1",
    solucion: "Cortar el agua del sector y proteger lo que esté debajo. Buscar de dónde viene y reparar ese punto. Probar con agua antes de cerrar.",
  },
  {
    palabras: /tablero|chispa|cable|enchufe|eléctric|electric|luz/i,
    tipo: "Instalación eléctrica",
    prioridad: "amarillo",
    partida: "4.1.3",
    cuadrilla: "cua-electrica",
    solucion: "Cortar la energía del circuito. Revisar cajas y conexiones y corregir lo que esté suelto. Probar antes de dar la energía.",
  },
  {
    palabras: /ventana|sello|silicona|marco/i,
    tipo: "Sello de ventana",
    prioridad: "amarillo",
    partida: "5.2.4",
    cuadrilla: "cua-terminaciones",
    solucion: "Retirar el sello dañado, limpiar el marco y volver a sellar todo el contorno. Probar con agua por fuera.",
  },
  {
    palabras: /pintura|mancha|fisura|grieta|terminaci/i,
    tipo: "Detalle de terminación",
    prioridad: "verde",
    partida: "5.3.1",
    cuadrilla: "cua-terminaciones",
    solucion: "Reparar y repintar el paño en la próxima pasada de terminaciones.",
  },
];

const OTRO: Omit<Regla, "palabras"> = {
  tipo: "Observación de terreno",
  prioridad: "verde",
  partida: "5.3.1",
  cuadrilla: "cua-terminaciones",
  solucion: "Revisar en terreno con la jefa de obra y definir la partida.",
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

/**
 * Busca un recinto del plano de ejemplo por su código en la frase ("D-204-B", "d-204", "P-201").
 * Si solo viene el depto, elige el recinto que nombra la frase ("baño", "estar") o el primero del depto.
 */
function zonaDe(texto: string): Hallazgo["zona"] {
  // «depto 204», «dpto. 204» o «departamento 204» se leen como D-204.
  const t = sinTildes(texto).replace(/\b(?:DEPTO|DPTO|DEPARTAMENTO)\.?\s*(\d{3})\b/g, "D-$1");
  const completo = plano.recintos.find((r) => t.includes(r.codigo));
  const delDepto = plano.recintos.filter((r) => {
    const base = r.codigo.match(/^(D-\d{3}|P-\d{3}|ESC-\d)/)?.[1];
    return base !== undefined && t.includes(base);
  });
  const recinto =
    completo ?? delDepto.find((r) => t.includes(sinTildes(r.nombre.split(" · ").at(-1)!).replace(/ \d+$/, ""))) ?? delDepto[0];
  if (!recinto) return null;
  return { recinto_id: recinto.id, codigo: recinto.codigo, nombre: recinto.nombre, nivel: recinto.nivel, punto: null };
}

/** Fecha ISO con la zona de Chile continental ("2026-12-19T09:42:00-03:00"), como la escribiría el servidor de la obra. */
export function fechaChile(fecha: Date): string {
  const partes = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  }).formatToParts(fecha);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  // Algunos motores escriben el signo menos de Unicode (−) en la zona: el contrato pide el guion normal.
  const zona = v("timeZoneName").replace("GMT", "").replace("\u2212", "-") || "Z";
  return `${v("year")}-${v("month")}-${v("day")}T${v("hour")}:${v("minute")}:${v("second")}${zona}`;
}

export interface EntradaEjemplo {
  texto: string;
  fotoUrl: string | null;
  autor: Pick<Token, "sub" | "nombre" | "empresa_id">;
  obraId: string;
  /** Fecha ISO con zona. Se pasa para que las pruebas sean repetibles. */
  ahora: string;
  /** Número para el código "H-1xx". */
  numero: number;
  /** 3.31 · Recinto que la persona marcó en el plano: manda sobre lo que dice la frase. */
  marcada?: ZonaMarcada | null;
}

export interface RespuestaEjemplo {
  texto: string;
  hallazgo: Hallazgo;
}

const PLAZO: Record<Prioridad, string> = { rojo: "Rojo · Hoy", amarillo: "Amarillo · Esta semana", verde: "Verde · Leve" };

export function respuestaEjemplo({ texto, fotoUrl, autor, obraId, ahora, numero, marcada }: EntradaEjemplo): RespuestaEjemplo {
  const regla = REGLAS.find((r) => r.palabras.test(texto)) ?? OTRO;
  const zona = marcada ? { ...marcada, punto: null } : zonaDe(texto);
  const p = partidas.find((x) => x.codigo === regla.partida)!;
  const c = cuadrillas.find((x) => x.id === regla.cuadrilla)!;
  const disponible = c.trabajadores.find((t) => t.disponible);
  const trabajador: PersonaRef | null = disponible ? { id: disponible.id, nombre: disponible.nombre } : null;

  const hallazgo: Hallazgo = {
    id: `h-ej-${numero}`,
    empresa_id: autor.empresa_id,
    obra_id: obraId,
    codigo: `H-${100 + numero}`,
    texto,
    foto_url: fotoUrl,
    zona,
    tipo: regla.tipo,
    partida: { id: p.id, codigo: p.codigo, nombre: p.nombre },
    prioridad: regla.prioridad,
    solucion_propuesta: regla.solucion,
    asignacion_propuesta: { cuadrilla: { id: c.id, nombre: c.nombre }, trabajador },
    asignacion: null,
    estado: "propuesto",
    reportado_por: { id: autor.sub, nombre: autor.nombre },
    creado_en: ahora,
    aprobado_por: null,
    aprobado_en: null,
    cerrado_en: null,
  };

  const donde = zona ? `Lo ubiqué en ${zona.nombre} (${zona.codigo}).` : "No pude ubicarlo en el plano: dime el depto o el recinto, por ejemplo D-204.";
  const foto = fotoUrl ? "Recibí la foto." : "Llegó sin foto; si puedes, manda una.";
  const quien = trabajador ? `${trabajador.nombre}, de la ${c.nombre}` : `la ${c.nombre}, que hoy no tiene a nadie disponible`;
  const respuesta = [
    `${foto} ${donde}`,
    `Lo marqué ${PLAZO[regla.prioridad]} como "${regla.tipo}". Propongo asignarlo a ${quien}.`,
    "Queda como propuesta hasta que la jefa de obra lo apruebe.",
  ].join(" ");

  return { texto: respuesta, hallazgo };
}
