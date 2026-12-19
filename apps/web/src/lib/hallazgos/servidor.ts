import "server-only";
import type { Cuadrilla, EntradaDecision, Hallazgo, Token } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import { sincronizarEjemplo, vistaEjemplo } from "@/lib/agente/ejemplo";
import { vivoDePantalla, type Vivo } from "@/lib/agente/servidor";
import { SIN_AGENTE, urlAgente } from "@/lib/chat/agente";
import { fechaChile } from "@/lib/chat/ejemplo";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { guardarDecision, memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { ErrorPlano, pedirHallazgos } from "@/lib/plano/api";
import { crearSupabase } from "@/lib/supabase";
import { enviarDecision } from "./api.ts";
import { aplicarDecision, ErrorDecision } from "./decidir.ts";

/** Cuadrilla con lo justo para el formulario Cambiar. */
export type CuadrillaOpcion = Pick<Cuadrilla, "id" | "nombre" | "trabajadores">;

/** Lo que comparten las pestañas de Aprobar. */
export interface DatosAprobar {
  /** Todos los hallazgos de la obra, en cualquier estado. La foto es la ruta guardada: se firma con `conFotosFirmadas`. */
  hallazgos: Hallazgo[];
  cuadrillas: CuadrillaOpcion[];
  /** Obra que se está viendo, para abrirla en el plano. null en modo de ejemplo. */
  obraId: string | null;
  aviso: string | null;
  /** No se pudo leer la lista. Nunca se reemplaza por datos de ejemplo: aquí se toman decisiones. */
  error: string | null;
  /** Encargos y personas, según el agente. Puede fallar sin que falle la lista de hallazgos. */
  vivo: Vivo;
}

type SinVivo = Omit<DatosAprobar, "vivo">;
const conError = (error: string): SinVivo => ({ hallazgos: [], cuadrillas: [], obraId: null, aviso: null, error });

/**
 * Hallazgos de la obra. En modo de ejemplo, los de contracts; con Supabase, los del agente (`AGENTE_URL`)
 * para la obra de la persona (`obraActual`). Empresa y permisos salen siempre del token.
 */
export async function datosAprobar(token: Token, obraPedida?: string | string[]): Promise<DatosAprobar> {
  const [hallazgos, vivo] = await Promise.all([hallazgosDePantalla(token, obraPedida), vivoDePantalla(obraPedida)]);
  return { ...hallazgos, vivo };
}

async function hallazgosDePantalla(token: Token, obraPedida?: string | string[]): Promise<SinVivo> {
  if (modoEjemplo()) {
    return {
      hallazgos: [...memoriaEjemplo().hallazgos.values()].filter((h) => h.empresa_id === token.empresa_id),
      cuadrillas: ejemplos.cuadrillas,
      obraId: null,
      aviso: "Datos de ejemplo. Lo que decidas se borra al reiniciar el servidor.",
      error: null,
    };
  }

  const base = urlAgente();
  if (!base) return conError(SIN_AGENTE);
  const jwt = await jwtSesion();
  if (!jwt) return conError("Tu sesión venció. Vuelve a entrar para ver las propuestas.");

  const obra = await obraActual(obraPedida);
  if (!obra) return conError("No hay una construcción para mostrar. Créala o elígela en Proyectos.");
  const obraId = obra.id;

  try {
    const supabase = await crearSupabase();
    const [hallazgos, cuadrillas] = await Promise.all([
      pedirHallazgos({ obraId, token: jwt, base, signal: AbortSignal.timeout(15_000) }),
      supabase.from("cuadrilla").select("id,nombre,trabajadores:trabajador(id,nombre,disponible)").eq("obra_id", obraId).order("nombre"),
    ]);
    if (cuadrillas.error) console.error("[aprobar] no se pudieron leer las cuadrillas:", cuadrillas.error.message);
    return {
      hallazgos,
      cuadrillas: cuadrillas.data ?? [],
      obraId,
      aviso: cuadrillas.error ? "No se pudieron traer las cuadrillas: por ahora solo puedes aprobar o rechazar." : null,
      error: null,
    };
  } catch (e) {
    return conError(e instanceof ErrorPlano ? e.message : "No se pudieron traer los hallazgos. Revisa la señal y vuelve a intentar.");
  }
}

/** El agente guarda la ruta de la foto en Storage. Se firma solo si es de la carpeta de la empresa del token. */
export async function conFotosFirmadas<T extends Pick<Hallazgo, "foto_url">>(hallazgos: T[], token: Token): Promise<T[]> {
  if (modoEjemplo()) return hallazgos;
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
    const memoria = memoriaEjemplo();
    const h = memoria.hallazgos.get(hallazgoId);
    if (!h || h.empresa_id !== token.empresa_id) throw new ErrorDecision("Ese hallazgo no existe.");
    const ahora = fechaChile(new Date());
    const nuevo = aplicarDecision(h, decision, {
      quien: { id: token.sub, nombre: token.nombre },
      ahora,
      cuadrillas: ejemplos.cuadrillas,
    });
    guardarDecision(memoria, h, nuevo, decision, token, ahora);
    sincronizarEjemplo(vistaEjemplo(), nuevo);
    return nuevo;
  }
  const base = urlAgente();
  if (!base) throw new ErrorDecision(SIN_AGENTE);
  const jwt = await jwtSesion();
  if (!jwt) throw new ErrorDecision("Tu sesión venció. Vuelve a entrar para decidir.");
  return enviarDecision({ hallazgoId, decision, token: jwt, base });
}
