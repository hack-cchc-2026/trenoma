/**
 * 3.24 · Historial de chats de reporte. Se guarda en el navegador (localStorage), por persona y obra:
 * así el capataz retoma un reporte aunque se le corte la señal, sin tocar la base.
 * Lo que queda en la base es lo de siempre: los hallazgos y el registro.
 *
 * Las funciones puras (sin `window`) se prueban con node; `almacenHistorial` envuelve localStorage.
 */
import type { MensajeObra } from "./mensajes.ts";
import { textoDe } from "./mensajes.ts";

export interface ChatGuardado {
  id: string;
  /** La primera frase de la persona. */
  titulo: string;
  creado_en: string;
  actualizado_en: string;
  /** Códigos de los hallazgos que propuso el agente en este chat (H-101…). */
  hallazgos: string[];
  /** De dónde salió: la pantalla Reportar o la burbuja. */
  origen: "reportar" | "burbuja";
  mensajes: MensajeObra[];
}

/** Topes para no llenar el almacenamiento del celular (unos 5 MB por sitio). */
export const MAX_CHATS = 30;
export const MAX_FOTO_CHARS = 150_000;

export const claveHistorial = (persona: string, obra: string | null) => `moduar:chats:${persona}:${obra ?? "sin-obra"}`;

export function tituloDe(mensajes: readonly MensajeObra[]): string {
  const primera = mensajes.find((m) => m.role === "user");
  const t = primera ? textoDe(primera) : "";
  if (!t) return "Reporte sin texto";
  return t.length > 70 ? `${t.slice(0, 67).trimEnd()}…` : t;
}

export function hallazgosDe(mensajes: readonly MensajeObra[]): string[] {
  const codigos = mensajes.flatMap((m) => m.parts.flatMap((p) => (p.type === "data-hallazgo" ? [p.data.codigo] : [])));
  return [...new Set(codigos)];
}

/** Saca las fotos pesadas incrustadas (`data:`) para que el historial quepa; los enlaces quedan. */
export function aligerar(mensajes: readonly MensajeObra[]): MensajeObra[] {
  return mensajes.map((m) => ({
    ...m,
    parts: m.parts.filter((p) => !(p.type === "file" && p.url.startsWith("data:") && p.url.length > MAX_FOTO_CHARS)),
  }));
}

/** Agrega o actualiza un chat y deja la lista del más reciente al más antiguo, con tope. */
export function guardarEn(lista: readonly ChatGuardado[], id: string, mensajes: readonly MensajeObra[], origen: ChatGuardado["origen"], ahora = new Date()): ChatGuardado[] {
  if (!mensajes.some((m) => m.role === "user")) return [...lista];
  const previo = lista.find((c) => c.id === id);
  const chat: ChatGuardado = {
    id,
    titulo: tituloDe(mensajes),
    creado_en: previo?.creado_en ?? ahora.toISOString(),
    actualizado_en: ahora.toISOString(),
    hallazgos: hallazgosDe(mensajes),
    origen: previo?.origen ?? origen,
    mensajes: aligerar(mensajes),
  };
  return [chat, ...lista.filter((c) => c.id !== id)].slice(0, MAX_CHATS);
}

export function leerLista(crudo: string | null): ChatGuardado[] {
  if (!crudo) return [];
  try {
    const v: unknown = JSON.parse(crudo);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (c): c is ChatGuardado =>
        !!c && typeof c === "object" && typeof c.id === "string" && typeof c.titulo === "string" && Array.isArray(c.mensajes),
    );
  } catch {
    return [];
  }
}

/** Evento para que la burbuja y Reportar vean los cambios del otro en la misma pestaña. */
export const EVENTO_HISTORIAL = "moduar:historial";

export function almacenHistorial(persona: string, obra: string | null) {
  const clave = claveHistorial(persona, obra);
  const leer = () => (typeof window === "undefined" ? [] : leerLista(window.localStorage.getItem(clave)));
  const escribir = (lista: ChatGuardado[]) => {
    try {
      window.localStorage.setItem(clave, JSON.stringify(lista));
    } catch {
      // Sin espacio: se dejan solo los 10 más nuevos.
      try {
        window.localStorage.setItem(clave, JSON.stringify(lista.slice(0, 10)));
      } catch {
        return;
      }
    }
    window.dispatchEvent(new Event(EVENTO_HISTORIAL));
  };
  return {
    leer,
    guardar(id: string, mensajes: readonly MensajeObra[], origen: ChatGuardado["origen"]) {
      escribir(guardarEn(leer(), id, mensajes, origen));
    },
    borrar(id: string) {
      escribir(leer().filter((c) => c.id !== id));
    },
  };
}

export const nuevoIdChat = () => `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
