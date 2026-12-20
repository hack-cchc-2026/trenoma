/**
 * Que el agente no diga que hizo algo que no hizo. En cada mensaje el modelo ve sus respuestas anteriores solo como texto,
 * sin las herramientas que usó: un modelo chico copia el "lo dejé guardado" de antes y no guarda nada. Aquí se compara lo
 * que escribió con las herramientas que de verdad terminaron bien en esta respuesta.
 */

/** Lo que pasó en esta respuesta. */
export interface Hecho {
  /** Herramientas que terminaron bien. */
  hechas: ReadonlySet<string>;
  /** Lo que devolvieron (y por qué fallaron), para saber si un código que nombra salió de ahí. */
  vistos: string;
  /** Lo que escribió la persona. Un código que nombró ella no lo inventó el modelo. */
  persona?: string;
  /** Todo lo escrito en la conversación, también por el agente: los nombres que ya salieron. */
  conversacion?: string;
}

/** Lo que pone `hechas` cuando a alguien de verdad le salió un WhatsApp en esta respuesta, o hace minutos. */
export const WHATSAPP = "whatsapp";

/**
 * Si esa herramienta dejó un WhatsApp en manos de alguien. Haberla usado no basta: `avisar_trabajos` termina bien aunque
 * no haya nada que avisar, y el agente contaba "ya le avisé" sin que saliera ningún mensaje.
 */
export function salioWhatsApp(herramienta: string, salida: unknown): boolean {
  if (herramienta === "mandar_mensaje" || herramienta === "mandar_plano") return !JSON.stringify(salida ?? "").includes("NO SALIÓ");
  const w = (salida as { whatsapp?: { enviados?: unknown[]; ya_sabian?: unknown[] } } | null)?.whatsapp;
  return (w?.enviados?.length ?? 0) > 0 || (w?.ya_sabian?.length ?? 0) > 0;
}

type Accion = keyof typeof AVISO_NO_HECHO;

/** Si después de la segunda vuelta sigue sin hacerlo, la persona lee esto y no la respuesta del modelo. */
export const AVISO_NO_HECHO = {
  reporte: "No quedó guardado ningún reporte nuevo. Escríbeme de nuevo qué pasó y en qué recinto, por ejemplo: filtración en el baño del 204.",
  mensaje: "No mandé ningún WhatsApp. Dime de nuevo a quién le escribo y qué le digo.",
  tarea: "No cambió ninguna tarea programada. Dime de nuevo qué, para cuándo y a quién.",
  cambio: "No cambié nada. Un reporte ya guardado se cambia en la app, en Aprobar: ahí eliges el lugar, la persona o la prioridad.",
  dato: "No encontré eso en esta obra, así que no te lo puedo confirmar. Dime el código del reporte, el recinto o el nombre de la persona y lo reviso.",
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
      palabra(`(?:quedó|quedaron|queda|quedan|ha sido|han sido) (?:ya |bien )?${PARTICIPIO}`),
      palabra("(?:guardad|registrad|cread)[oa] como"),
      palabra(`dejé (?:\\S+ ){0,4}(?:${PARTICIPIO}|${COSA})`),
      palabra(`${COSA} (?:ya )?${PARTICIPIO}`),
    ],
  },
  mensaje: {
    con: [WHATSAPP],
    frases: [
      palabra("(?:le|les|lo|la|los|las|te) (?:escribí|avisé|mandé|envié|notifiqué|informé|reenvié|he (?:escrito|avisado|mandado|enviado|notificado))"),
      palabra("(?:le|les) (?:llegó|avisó|escribió|notificó)"),
      palabra("(?:mensaje|whatsapp|aviso) (?:(?!no |ni |nunca )\\S+ ){0,7}(?:salió|llegó|enviado|mandado)"),
      palabra("(?:quedó|quedaron|fue|fueron|ya está|ya están) (?:avisad|notificad)[oa]s?"),
    ],
  },
  // Ninguna herramienta cambia un hallazgo ya guardado.
  cambio: {
    con: ["cambiar_obra"],
    frases: [palabra("corregí|actualicé|reasigné|cambié|moví"), palabra("guardo el cambio"), palabra("listo, (?:corregid|actualizad|cambiad|reasignad)[oa]")],
  },
  // Lo que nombra sin que haya salido de la obra se revisa aparte, en `desconocidos`.
  dato: { con: [], frases: [] },
  tarea: {
    con: ["programar_tarea", "cancelar_tarea"],
    frases: [palabra("programé|cancelé"), palabra("(?:quedó|dejé) (?:\\S+ ){0,3}(?:programad|cancelad)[oa]s?")],
  },
};
/** Anuncia que lo va a hacer y termina ahí. Con una pregunta es otra cosa: espera un dato. */
const PROMETE = palabra("(?:voy a|procedo a|procederé a) (?:guardar|registrar|crear|reportar|ingresar|anotar|agregar|añadir|generar|levantar|dejar|marcar)(?:lo|la|los|las)?");
/** Las que muestran lo que ya pasó: contarlo no es decir que lo hizo ahora. */
const HISTORIA = ["ver_registro", "contar_hallazgos", "ver_trabajos", "ver_tareas"];
/** Cómo se ve en esos resultados algo que sí pasó. Si vienen vacíos, no hay nada que contar. */
const PASO: Partial<Record<Accion, RegExp>> = {
  // Con mayúscula, como lo anota el agente de fondo: "No digas que se le avisó" no es prueba de nada.
  mensaje: /se le mandó por WhatsApp|Le (?:insistió|encargó|pidió|avisó)/u,
  reporte: /h-\d+/iu,
  tarea: /t-\d+/iu,
};
/** "a M. Rojas": como se guardan los trabajadores. Con la preposición, para no confundir "el baño B. Cortar el agua". */
const PERSONA = /(?<!\p{L})(?:a|de|para|con) (\p{Lu}\. \p{Lu}\p{Ll}+)/gu;

/** Nombra un hallazgo o una persona que no devolvió ninguna herramienta ni escribió la persona. */
function desconocidos(texto: string, t: string, { vistos, persona = "", conversacion = persona }: Hecho): boolean {
  const [v, p] = [vistos.toLowerCase(), persona.toLowerCase()];
  // Un código que dijo la persona se puede repetir para preguntarle algo, pero no para contarle cómo va sin buscarlo.
  const codigos = (t.match(/(?<!\p{L})h-\d+/gu) ?? []).filter((c) => !v.includes(c));
  if (codigos.some((c) => !p.includes(c) || !t.includes("?"))) return true;
  return [...texto.matchAll(PERSONA)].some(([, nombre]) => !vistos.includes(nombre!) && !conversacion.includes(nombre!));
}

/** Qué dice haber hecho sin haberlo hecho, o null si lo que escribió calza con lo que pasó. */
export function dijoSinHacer(texto: string, hecho: Hecho): Accion | null {
  const { hechas, vistos } = hecho;
  // Sin las marcas de negrita: "quedó *guardado*" es lo mismo.
  const limpio = texto.normalize("NFC").replace(/[*_`]/g, "").replace(/\s+/g, " ");
  const t = limpio.toLowerCase();
  const codigos = t.match(/(?<!\p{L})h-\d+/gu) ?? [];
  const deLaObra = codigos.length > 0 && codigos.every((c) => vistos.toLowerCase().includes(c));
  const historia = HISTORIA.some((h) => hechas.has(h));
  // Lo pedido puede ser otra cosa: si dice que programó y programó, no importa que además diga "anoté".
  for (const accion of ["tarea", "mensaje", "cambio", "reporte"] as const) {
    const { con, frases } = DICE[accion];
    if (!frases.some((f) => f.test(t))) continue;
    if (con.some((h) => hechas.has(h))) break;
    // Contar lo que ya había pasado, con lo que devolvió una búsqueda, no es inventar.
    if (PASO[accion]?.test(vistos) && (historia || (deLaObra && accion !== "mensaje"))) break;
    return accion;
  }
  if (desconocidos(limpio, t, hecho)) return "dato";
  if (PROMETE.test(t) && !t.includes("?") && !hechas.has("proponer_hallazgo")) return "reporte";
  return null;
}

/** Lo que se le pide al modelo cuando dijo algo que no hizo. Lo agrega el código, no la persona. */
export const PEDIDO_CUMPLIR =
  "Aviso de la app: la persona todavía no lee tu última respuesta, porque dice que hiciste algo y en esta respuesta ninguna herramienta lo hizo. Si la persona lo pidió, hazlo ahora con la herramienta que corresponde (un reporte nuevo se guarda solo con proponer_hallazgo) y después cuéntaselo. Si una herramienta lo rechazó, corrige lo que pide y repite. Si nombraste un código o una persona que ninguna herramienta devolvió, búscalo con una herramienta y, si no aparece, di que no está: nunca lo completes tú. Si no salió ningún WhatsApp, dilo. Si te falta un dato, pregúntalo. Si no había nada que hacer, responde de nuevo sin decir que lo hiciste.";
