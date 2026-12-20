/**
 * Cómo escribirle por la API oficial a alguien que no ha hablado con el número en las últimas 24 horas.
 *
 * Meta solo deja mandar una plantilla aprobada, y sus variables no aceptan varias líneas. Por eso la plantilla lleva un
 * resumen y un botón: al tocarlo (o al escribir cualquier cosa) se abre el plazo y sale el mensaje completo, que
 * mientras tanto espera aquí.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const BOTON = "Ver mensaje";

/** Se crea sola en Kapso al partir. Meta no deja editarla: para cambiar el texto hay que cambiar también el nombre. */
export const PLANTILLA = {
  name: "moduar_aviso_obra",
  language: "es",
  category: "UTILITY",
  parameter_format: "NAMED",
  components: [
    {
      type: "BODY",
      text: `Hola. Tienes un aviso de tu obra en MODUAR: "{{aviso}}". Toca ${BOTON} para leerlo completo y responder.`,
      example: { body_text_named_params: [{ param_name: "aviso", example: "Ana Díaz, te toca H-012 · Filtración en R-201 Baño" }] },
    },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: BOTON }] },
  ],
} as const;

/** La primera línea del mensaje, sin formato: lo que Meta acepta dentro de una variable. */
export function resumir(texto: string): string {
  const linea = (texto.split("\n").find((l) => l.trim()) ?? "").replace(/[*_~`"]/g, "").replace(/\s+/g, " ").trim();
  const corto = linea.length > 160 ? `${linea.slice(0, 159).trimEnd()}…` : linea.replace(/[.:]$/, "");
  return corto || "Tienes algo nuevo";
}

/** El mensaje que manda la plantilla a Kapso. */
export const conPlantilla = (telefono: string, texto: string) => ({
  recipient_type: "individual",
  to: telefono,
  type: "template",
  template: {
    name: PLANTILLA.name,
    language: { code: PLANTILLA.language },
    components: [
      { type: "body", parameters: [{ type: "text", parameter_name: "aviso", text: resumir(texto) }] },
      { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: "ver_mensaje" }] },
    ],
  },
});

/** Un mensaje que espera. `imagen`: id del media ya subido a Kapso (Meta lo guarda 30 días), que sale con el texto de pie. */
export interface ItemPendiente {
  texto: string;
  en: number;
  imagen?: string;
}

interface Espera {
  textos: ItemPendiente[];
  /** Cuándo salió la última plantilla. */
  plantilla_en: number;
}

/** Un aviso de ayer confunde más de lo que ayuda. */
const VENCE_MS = 12 * 60 * 60_000;

/** Mensajes completos que esperan a que la persona toque el botón. Con archivo, sobreviven a un reinicio. */
export function crearPendientes(archivo: string | null, ahora: () => number = Date.now) {
  let todo: Record<string, Espera> = {};
  if (archivo) {
    try {
      todo = JSON.parse(readFileSync(archivo, "utf8")) as Record<string, Espera>;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`[kapso] no se pudo leer ${archivo}: ${(e as Error).message}`);
    }
  }
  const escribir = () => {
    for (const [clave, e] of Object.entries(todo)) {
      e.textos = e.textos.filter((t) => t.en > ahora() - VENCE_MS);
      if (e.textos.length === 0) delete todo[clave];
    }
    if (!archivo) return;
    mkdirSync(dirname(archivo), { recursive: true });
    const temporal = `${archivo}.tmp`;
    writeFileSync(temporal, JSON.stringify(todo), { mode: 0o600 });
    renameSync(temporal, archivo);
  };
  return {
    de: (clave: string): readonly ItemPendiente[] => (todo[clave]?.textos ?? []).filter((t) => t.en > ahora() - VENCE_MS),
    plantillaEn: (clave: string): number => todo[clave]?.plantilla_en ?? 0,
    agregar(clave: string, texto: string, imagen?: string) {
      const item: ItemPendiente = { texto, en: ahora(), ...(imagen && { imagen }) };
      (todo[clave] ??= { textos: [], plantilla_en: 0 }).textos.push(item);
      escribir();
      return item;
    },
    quitar(clave: string, item: ItemPendiente) {
      const e = todo[clave];
      if (e) e.textos = e.textos.filter((t) => t !== item);
      escribir();
    },
    marcarPlantilla(clave: string) {
      if (todo[clave]) todo[clave].plantilla_en = ahora();
      escribir();
    },
  };
}
