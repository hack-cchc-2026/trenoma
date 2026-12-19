import "server-only";
import type { Cuadrilla, EntradaDecision, Hallazgo, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { urlAgente } from "@/lib/chat/agente";
import { fechaChile } from "@/lib/chat/ejemplo";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { ErrorPlano, pedirHallazgos } from "@/lib/plano/api";
import { crearSupabase } from "@/lib/supabase";
import { enviarDecision } from "./api.ts";
import { aplicarDecision, ErrorDecision, porRevisar } from "./decidir.ts";

// Modo de ejemplo: las decisiones viven en memoria y se pierden al reiniciar el servidor.
// En globalThis para que sobrevivan a la recarga en caliente de `next dev`.
const memoria = ((globalThis as { __hallazgosEjemplo?: Map<string, Hallazgo> }).__hallazgosEjemplo ??= new Map(
  ejemplos.hallazgos.map((h) => [h.id, h]),
));

/** Cuadrilla con lo justo para el formulario Cambiar. */
export type CuadrillaOpcion = Pick<Cuadrilla, "id" | "nombre" | "trabajadores">;

export interface Bandeja {
  hallazgos: Hallazgo[];
  cuadrillas: CuadrillaOpcion[];
  /** Obra que se está viendo, para abrirla en el plano. null en modo de ejemplo. */
  obraId: string | null;
  aviso: string | null;
  /** No se pudo leer la lista. Nunca se reemplaza por datos de ejemplo: aquí se toman decisiones. */
  error: string | null;
}

const conError = (error: string): Bandeja => ({ hallazgos: [], cuadrillas: [], obraId: null, aviso: null, error });

/**
 * Propuestas por revisar. En modo de ejemplo, las de contracts; con Supabase, las del agente (`AGENTE_URL`)
 * para la obra de la persona (`obraActual`). Empresa y permisos salen siempre del token.
 */
export async function bandejaDePantalla(token: Token, obraPedida?: string | string[]): Promise<Bandeja> {
  if (modoEjemplo()) {
    return {
      hallazgos: porRevisar([...memoria.values()].filter((h) => h.empresa_id === token.empresa_id)),
      cuadrillas: ejemplos.cuadrillas,
      obraId: null,
      aviso: "Datos de ejemplo. Lo que decidas se borra al reiniciar el servidor.",
      error: null,
    };
  }

  const base = urlAgente();
  if (!base) return conError("Falta conectar el agente (AGENTE_URL en el .env) para traer las propuestas.");
  const jwt = await jwtSesion();
  if (!jwt) return conError("Tu sesión venció. Vuelve a entrar para ver las propuestas.");

  const obra = await obraActual(obraPedida);
  if (!obra) return conError("Tu usuario no tiene una obra asignada, o no se pudo leer. Revisa la señal y vuelve a intentar.");
  const obraId = obra.id;

  try {
    const supabase = await crearSupabase();
    const [hallazgos, cuadrillas] = await Promise.all([
      pedirHallazgos({ obraId, token: jwt, base, signal: AbortSignal.timeout(15_000) }),
      supabase.from("cuadrilla").select("id,nombre,trabajadores:trabajador(id,nombre,disponible)").eq("obra_id", obraId).order("nombre"),
    ]);
    if (cuadrillas.error) console.error("[aprobar] no se pudieron leer las cuadrillas:", cuadrillas.error.message);
    return {
      hallazgos: await conFotosFirmadas(porRevisar(hallazgos), token),
      cuadrillas: cuadrillas.data ?? [],
      obraId,
      aviso: cuadrillas.error ? "No se pudieron traer las cuadrillas: por ahora solo puedes aprobar o rechazar." : null,
      error: null,
    };
  } catch (e) {
    return conError(e instanceof ErrorPlano ? e.message : "No se pudieron traer las propuestas. Revisa la señal y vuelve a intentar.");
  }
}

/** El agente guarda la ruta de la foto en Storage. Se firma solo si es de la carpeta de la empresa del token. */
async function conFotosFirmadas(hallazgos: Hallazgo[], token: Token): Promise<Hallazgo[]> {
  const rutas = hallazgos.flatMap((h) => (h.foto_url?.startsWith(`${token.empresa_id}/`) ? [h.foto_url] : []));
  const enlaces = new Map<string, string>();
  if (rutas.length > 0) {
    const bucket = process.env.FOTOS_BUCKET || "fotos";
    const { data, error } = await (await crearSupabase()).storage.from(bucket).createSignedUrls(rutas, 60 * 60);
    if (error) console.error("[aprobar] no se pudieron firmar las fotos:", error.message);
    for (const f of data ?? []) if (f.path && f.signedUrl) enlaces.set(f.path, f.signedUrl);
  }
  // Lo que no es una ruta propia ni un enlace web se muestra sin foto, no como imagen rota.
  return hallazgos.map((h) => ({
    ...h,
    foto_url: h.foto_url && (enlaces.get(h.foto_url) ?? (h.foto_url.startsWith("https://") ? h.foto_url : null)),
  }));
}

/** Toma la decisión. Quien llama ya revisó la sesión y el rol. Lanza ErrorDecision si no se puede. */
export async function decidirHallazgo(token: Token, hallazgoId: string, decision: EntradaDecision): Promise<Hallazgo> {
  if (modoEjemplo()) {
    const h = memoria.get(hallazgoId);
    if (!h || h.empresa_id !== token.empresa_id) throw new ErrorDecision("Ese hallazgo no existe.");
    const nuevo = aplicarDecision(h, decision, {
      quien: { id: token.sub, nombre: token.nombre },
      ahora: fechaChile(new Date()),
      cuadrillas: ejemplos.cuadrillas,
    });
    memoria.set(h.id, nuevo);
    return nuevo;
  }
  const base = urlAgente();
  if (!base) throw new ErrorDecision("Falta conectar el agente (AGENTE_URL en el .env).");
  const jwt = await jwtSesion();
  if (!jwt) throw new ErrorDecision("Tu sesión venció. Vuelve a entrar para decidir.");
  return enviarDecision({ hallazgoId, decision, token: jwt, base });
}
