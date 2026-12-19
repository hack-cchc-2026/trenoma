import "server-only";
import type { Hallazgo, Token } from "@trenoma/contracts";
import { hallazgosObraEnMarcha } from "@/ejemplos/obra-en-marcha";
import { urlAgente } from "@/lib/chat/agente";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { ErrorPlano, pedirHallazgos } from "@/lib/plano/api";
import { calcularIndicadores, type Indicadores } from "./calculo.ts";

/** Datos del modo de ejemplo: la obra en marcha de 3.17 o lo que se reportó y decidió en la app. */
export const EJEMPLOS_INDICADORES = [
  { id: "obra-en-marcha", corto: "Obra en marcha" },
  { id: "app", corto: "Lo de la app" },
] as const;
export type EjemploIndicadores = (typeof EJEMPLOS_INDICADORES)[number]["id"];

export interface PantallaIndicadores {
  indicadores: Indicadores | null;
  obraNombre: string | null;
  /** Hora del cálculo, para decir "al 19 dic 08:00". */
  calculadoEn: string;
  ejemplo: EjemploIndicadores | null;
  aviso: string | null;
  error: string | null;
}

const conError = (error: string): PantallaIndicadores => ({
  indicadores: null,
  obraNombre: null,
  calculadoEn: new Date().toISOString(),
  ejemplo: null,
  aviso: null,
  error,
});

/** Solo la obra actual y la empresa del token, aunque la fuente mande más. */
const deLaObra = (hallazgos: Hallazgo[], token: Token, obraId: string) =>
  hallazgos.filter((h) => h.empresa_id === token.empresa_id && h.obra_id === obraId);

/**
 * Indicadores de la obra de la persona.
 * - Modo de ejemplo: la obra en marcha (16 hallazgos, `?ejemplo=obra-en-marcha`, por defecto) o lo que hay
 *   en la memoria compartida con Reportar, Aprobar y Plano (`?ejemplo=app`).
 * - Con Supabase: `GET /api/hallazgos` del agente (`AGENTE_URL`) con el token de la sesión, para `obraActual`.
 *   Si falla, lo dice: nunca muestra datos de ejemplo en su lugar.
 */
export async function indicadoresDePantalla(token: Token, obraPedida?: string | string[], ejemplo?: string): Promise<PantallaIndicadores> {
  const ahora = new Date();
  const obra = await obraActual(obraPedida);

  if (modoEjemplo()) {
    const elegido: EjemploIndicadores = EJEMPLOS_INDICADORES.find((e) => e.id === ejemplo)?.id ?? "obra-en-marcha";
    const fuente = elegido === "app" ? [...memoriaEjemplo().hallazgos.values()] : hallazgosObraEnMarcha(ahora);
    const hallazgos = obra ? deLaObra(fuente, token, obra.id) : [];
    return {
      indicadores: calcularIndicadores(hallazgos, ahora),
      obraNombre: obra?.nombre ?? null,
      calculadoEn: ahora.toISOString(),
      ejemplo: elegido,
      aviso:
        elegido === "app"
          ? "Datos de ejemplo: lo que se reportó y decidió en la app desde que partió el servidor."
          : "Datos de ejemplo de una obra en marcha (los 16 hallazgos de la guía de pruebas).",
      error: null,
    };
  }

  const base = urlAgente();
  if (!base) return conError("Falta conectar el agente (AGENTE_URL en el .env) para traer los hallazgos.");
  const jwt = await jwtSesion();
  if (!jwt) return conError("Tu sesión venció. Vuelve a entrar para ver los indicadores.");
  if (!obra) return conError("Tu usuario no tiene una obra asignada, o no se pudo leer. Revisa la señal y vuelve a intentar.");

  try {
    const hallazgos = await pedirHallazgos({ obraId: obra.id, token: jwt, base, signal: AbortSignal.timeout(15_000) });
    return {
      indicadores: calcularIndicadores(deLaObra(hallazgos, token, obra.id), ahora),
      obraNombre: obra.nombre,
      calculadoEn: ahora.toISOString(),
      ejemplo: null,
      aviso: null,
      error: null,
    };
  } catch (e) {
    return conError(e instanceof ErrorPlano ? e.message : "No se pudieron traer los hallazgos. Revisa la señal y vuelve a intentar.");
  }
}
