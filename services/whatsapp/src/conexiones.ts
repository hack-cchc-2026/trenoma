import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ResultadoEnvio, VinculoWhatsApp } from "@trenoma/contracts";
import type { Entrante } from "./puente.ts";
import type { Conexion, Fin, OpcionesConexion } from "./whatsapp.ts";

/** Lo que responde los mensajes que llegan al número de una empresa. */
export interface Receptor {
  recibir(entrante: Entrante): Promise<void>;
  /** Avisa que viene una foto de ese teléfono (se está bajando): el turno espera. Devuelve con qué avisar que terminó. */
  esperando?(telefono: string): () => void;
  terminar(): Promise<void>;
}

export interface OpcionesConexiones {
  /** Una carpeta por empresa adentro, con su sesión vinculada. */
  carpeta: string;
  conectar: (opciones: OpcionesConexion) => Conexion;
  /** Crea el puente de una empresa: solo atiende a su gente y responde por su número. */
  crearReceptor: (empresa_id: string, conexion: Pick<Conexion, "enviar" | "escribiendo">) => Receptor;
  /** Cuántas empresas pueden estar vinculadas a la vez: cada una ocupa memoria. */
  maximo?: number;
  log?: (texto: string) => void;
}

/** No hay espacio para otra empresa. */
export class SinEspacio extends Error {}

const AVISOS: Record<Fin, string> = {
  vencido: "El QR venció sin que nadie lo escaneara. Vuelve a intentar.",
  desvinculado: "El número se desvinculó desde el celular.",
  reemplazado: "Otro servidor está usando este mismo número.",
};
const REPETIDO = "Ese número ya está vinculado en otra empresa. Usa otro.";

/** Los números de WhatsApp vinculados, uno por empresa. Nada de una empresa pasa por la conexión de otra. */
export function crearConexiones({ carpeta, conectar, crearReceptor, maximo = 10, log = console.log }: OpcionesConexiones) {
  interface Activa {
    conexion: Conexion;
    receptor: Receptor;
  }
  const activas = new Map<string, Activa>();
  const avisos = new Map<string, string>();

  function rutaDe(empresa_id: string): string {
    // Viene del token firmado, pero igual termina siendo el nombre de una carpeta.
    if (!/^[\w-]{1,80}$/.test(empresa_id)) throw new Error("empresa_id no sirve como carpeta");
    return join(carpeta, empresa_id);
  }

  /** Se quita recién cuando terminó de borrar su carpeta: así no se pisa con una vinculación nueva. */
  function quitar(empresa_id: string, conexion: Conexion, aviso: string | null) {
    if (activas.get(empresa_id)?.conexion !== conexion) return;
    activas.delete(empresa_id);
    if (aviso) avisos.set(empresa_id, aviso);
  }

  function abrir(empresa_id: string) {
    let receptor: Receptor;
    const conexion = conectar({
      carpeta: rutaDe(empresa_id),
      log: (texto) => log(`[whatsapp ${empresa_id.slice(0, 8)}] ${texto}`),
      alRecibir: (entrante) => receptor.recibir(entrante),
      alConectar: (numero) => {
        const repetido = numero !== null && [...activas].some(([id, a]) => id !== empresa_id && a.conexion.estado().numero === numero);
        log(`[whatsapp ${empresa_id.slice(0, 8)}] ${repetido ? "número repetido en otra empresa, se desvincula" : "conectado"}`);
        if (!repetido) return;
        void conexion
          .desvincular()
          .catch((e) => log(`[whatsapp] no se pudo desvincular: ${e}`))
          .finally(() => quitar(empresa_id, conexion, REPETIDO));
      },
      alTerminar: (fin) => {
        quitar(empresa_id, conexion, AVISOS[fin]);
      },
    });
    receptor = crearReceptor(empresa_id, conexion);
    activas.set(empresa_id, { conexion, receptor });
  }

  const estado = (empresa_id: string): VinculoWhatsApp => {
    const activa = activas.get(empresa_id);
    if (!activa) return { estado: "sin_vincular", numero: null, qr: null, aviso: avisos.get(empresa_id) ?? null };
    return { ...activa.conexion.estado(), aviso: null };
  };

  return {
    estado,

    /** Reabre los números que ya estaban vinculados. */
    iniciar(): number {
      mkdirSync(carpeta, { recursive: true });
      for (const e of readdirSync(carpeta, { withFileTypes: true })) {
        if (e.isDirectory() && existsSync(join(carpeta, e.name, "creds.json"))) abrir(e.name);
      }
      return activas.size;
    },

    /** Empieza a mostrar el QR de la empresa. Si ya está en eso o conectada, no hace nada. */
    vincular(empresa_id: string): VinculoWhatsApp {
      if (!activas.has(empresa_id)) {
        if (activas.size >= maximo) throw new SinEspacio();
        avisos.delete(empresa_id);
        abrir(empresa_id);
      }
      return estado(empresa_id);
    },

    /** Un mensaje que parte del agente. Lanza si WhatsApp está reconectando: se intenta más tarde. */
    async enviar(empresa_id: string, telefono: string, texto: string, imagen?: Buffer): Promise<ResultadoEnvio["estado"]> {
      const activa = activas.get(empresa_id);
      if (!activa || activa.conexion.estado().estado === "vinculando") return "sin_whatsapp";
      if (!(await activa.conexion.existe(telefono))) return "sin_whatsapp";
      await activa.conexion.enviar(telefono, texto, imagen);
      return "enviado";
    },

    async desvincular(empresa_id: string): Promise<VinculoWhatsApp> {
      const activa = activas.get(empresa_id);
      avisos.delete(empresa_id);
      if (activa) {
        await activa.conexion.desvincular();
        quitar(empresa_id, activa.conexion, null);
      }
      return estado(empresa_id);
    },

    /** Para apagar con calma: termina los turnos en curso y deja las sesiones guardadas. */
    async cerrar(): Promise<void> {
      await Promise.all(
        [...activas.values()].map(async ({ conexion, receptor }) => {
          await receptor.terminar();
          await conexion.cerrar();
        }),
      );
    },
  };
}

export type Conexiones = ReturnType<typeof crearConexiones>;
