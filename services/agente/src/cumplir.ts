/**
 * Que el agente no diga que hizo algo que no hizo. En cada mensaje el modelo ve sus respuestas anteriores solo como texto,
 * sin las herramientas que usó: un modelo chico copia el "lo dejé guardado" de antes y no guarda nada. Aquí se compara lo
 * que escribió con las herramientas que de verdad terminaron bien en esta respuesta.
 */

/** Lo que pasó en esta respuesta. */
export interface Hecho {
  /** Herramientas que terminaron bien. */
  hechas: ReadonlySet<string>;
  /** Lo que devolvieron, para saber si un código que nombra salió de ahí. */
  vistos: string;
}

type Accion = keyof typeof AVISO_NO_HECHO;

/** Si después de la segunda vuelta sigue sin hacerlo, la persona lee esto y no la respuesta del modelo. */
export const AVISO_NO_HECHO = {
  reporte: "No quedó guardado ningún reporte nuevo. Escríbeme de nuevo qué pasó y en qué recinto, por ejemplo: filtración en el baño del 204.",
  mensaje: "No mandé ningún WhatsApp. Dime de nuevo a quién le escribo y qué le digo.",
  tarea: "No cambió ninguna tarea programada. Dime de nuevo qué, para cuándo y a quién.",
} as const;

// `\b` no sirve con tildes: "guardé" termina en una letra que para \b no es letra.
const palabra = (s: string) => new RegExp(`(?<!\\p{L})(?<!(?<!\\p{L})(?:no|ni|nunca|tampoco) (?:(?:me|te|se|le|les|lo|la|los|las|he|ha) ){0,3})(?:${s})(?!\\p{L})`, "u");
const PARTICIPIO = "(?:guardad|registrad|cread|ingresad|anotad|reportad|agregad|añadid|marcad|ubicad|levantad)[oa]s?";
const COSA = "(?:reporte|hallazgo|propuesta|problema|registro)s?";

const DICE: Record<Accion, { con: readonly string[]; frases: RegExp[] }> = {
  reporte: {
    con: ["proponer_hallazgo"],
    frases: [
      palabra("guardé|registré|reporté|creé|ingresé|anoté|agregué|añadí|levanté|propuse|marqué|ubiqué|generé"),
      palabra(`(?:he|hemos) ${PARTICIPIO}`),
      palabra(`(?:quedó|quedaron|ha sido|han sido) (?:ya |bien )?${PARTICIPIO}`),
      palabra(`dejé (?:\\S+ ){0,4}(?:${PARTICIPIO}|${COSA})`),
      palabra(`${COSA} (?:ya )?${PARTICIPIO}`),
    ],
  },
  mensaje: {
    con: ["mandar_mensaje", "mandar_plano", "avisar_trabajos", "proponer_hallazgo"],
    frases: [palabra("(?:le|les) (?:escribí|avisé|mandé|envié|notifiqué|informé|he (?:escrito|avisado|mandado|enviado|notificado))"), palabra("mensaje (?:ya )?(?:enviado|mandado)")],
  },
  tarea: {
    con: ["programar_tarea", "cancelar_tarea"],
    frases: [palabra("programé|cancelé"), palabra("(?:quedó|dejé) (?:\\S+ ){0,3}(?:programad|cancelad)[oa]s?")],
  },
};
/** Anuncia que lo va a hacer y termina ahí. Con una pregunta es otra cosa: espera un dato. */
const PROMETE = palabra("(?:voy a|procedo a|procederé a) (?:guardar|registrar|crear|reportar|ingresar|anotar|agregar|añadir|generar|levantar|dejar|marcar)(?:lo|la|los|las)?");
/** Las que muestran lo que ya pasó: contarlo no es decir que lo hizo ahora. */
const HISTORIA = ["ver_registro", "contar_hallazgos", "ver_trabajos", "ver_tareas"];

/** Qué dice haber hecho sin haberlo hecho, o null si lo que escribió calza con lo que pasó. */
export function dijoSinHacer(texto: string, { hechas, vistos }: Hecho): Accion | null {
  if (HISTORIA.some((h) => hechas.has(h))) return null;
  const t = texto.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  const codigos = t.match(/(?<!\p{L})h-\d+/gu) ?? [];
  if (codigos.length > 0 && codigos.every((c) => vistos.toLowerCase().includes(c))) return null;
  // Lo pedido puede ser otra cosa: si dice que programó y programó, no importa que además diga "anoté".
  for (const accion of ["tarea", "mensaje", "reporte"] as const) {
    const { con, frases } = DICE[accion];
    if (!frases.some((f) => f.test(t))) continue;
    return con.some((h) => hechas.has(h)) ? null : accion;
  }
  if (PROMETE.test(t) && !t.includes("?") && !hechas.has("proponer_hallazgo")) return "reporte";
  return null;
}

/** Lo que se le pide al modelo cuando dijo algo que no hizo. Lo agrega el código, no la persona. */
export const PEDIDO_CUMPLIR =
  "Aviso de la app: la persona todavía no lee tu última respuesta, porque dice que hiciste algo y en esta respuesta ninguna herramienta lo hizo. Si la persona lo pidió, hazlo ahora con la herramienta que corresponde (un reporte nuevo se guarda solo con proponer_hallazgo) y después cuéntaselo. Si una herramienta lo rechazó, corrige lo que pide y repite. Si te falta un dato, pregúntalo. Si no había nada que hacer, responde de nuevo sin decir que lo hiciste.";
