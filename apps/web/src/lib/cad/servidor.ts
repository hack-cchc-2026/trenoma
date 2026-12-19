import "server-only";
import { API, DibujoCad, type ResumenDibujoCad, type Rol } from "@trenoma/contracts";
import ejemploJson from "@/ejemplos/dibujo-cad-ejemplo.json" with { type: "json" };
import { jwtSesion } from "@/lib/chat/sesion-api";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { ErrorCadWeb, listarDibujosCad, verDibujoCad } from "./api.ts";

/** Plano CAD ficticio (departamento de 9 × 7 m) para el modo de ejemplo. Sale de services/plano/ejemplos. */
export const dibujoEjemplo: DibujoCad = DibujoCad.parse(ejemploJson);

export function resumenDe(d: DibujoCad): ResumenDibujoCad {
  return { ...d, capas: d.capas.map((c) => c.nombre) };
}

export interface CadPantalla {
  lista: ResumenDibujoCad[];
  dibujo: DibujoCad | null;
  /** Algo que la persona tiene que saber: modo de ejemplo, servicio caído, plano que ya no está. */
  aviso: string | null;
  /** Se pueden subir y borrar planos (servicio conectado y rol con permiso). */
  puedeSubir: boolean;
}

export const puedeSubirCad = (rol: Rol) => API.subirDibujoCad.roles.includes(rol);

/** Lo que necesita la pantalla /plano/cad: la lista de la obra y el plano elegido (o el más nuevo). */
export async function cadDePantalla({ obraId, id, rol }: { obraId: string | null; id?: string; rol: Rol }): Promise<CadPantalla> {
  if (modoEjemplo()) {
    return {
      lista: [resumenDe(dibujoEjemplo)],
      dibujo: dibujoEjemplo,
      aviso: "Modo de ejemplo: ves un plano ficticio. Para subir los tuyos, la app tiene que estar conectada al servicio de planos.",
      puedeSubir: false,
    };
  }
  const base = process.env.PLANO_URL;
  if (!base || !configSupabase()) {
    return { lista: [], dibujo: null, aviso: "El servicio de planos no está conectado en este sitio.", puedeSubir: false };
  }
  const token = await jwtSesion();
  if (!token) return { lista: [], dibujo: null, aviso: "Tu sesión venció. Vuelve a entrar.", puedeSubir: false };
  if (!obraId) return { lista: [], dibujo: null, aviso: "No hay una construcción elegida.", puedeSubir: false };
  try {
    const lista = await listarDibujosCad({ obraId, token, base });
    const elegido = lista.find((d) => d.id === id) ?? lista[0];
    const aviso = id && !lista.some((d) => d.id === id) ? "Ese plano ya no está en esta obra. Te muestro el más nuevo." : null;
    const dibujo = elegido ? await verDibujoCad({ obraId, token, base, id: elegido.id }) : null;
    return { lista, dibujo, aviso, puedeSubir: puedeSubirCad(rol) };
  } catch (e) {
    return { lista: [], dibujo: null, aviso: e instanceof ErrorCadWeb ? e.message : "No se pudieron traer los planos CAD.", puedeSubir: false };
  }
}
