import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { PersonaRef } from "@trenoma/contracts";

/** El WhatsApp que una persona registró en Ajustes. */
export interface NumeroGuardado {
  telefono: string;
  usuario_id: string;
  empresa_id: string;
  /** Correo de su cuenta, para abrir su sesión. */
  correo: string;
  nombre: string;
  actualizado_por: PersonaRef;
  actualizado_en: string;
}

/** Ese número ya es de otra persona. */
export class NumeroOcupado extends Error {
  readonly de: NumeroGuardado;
  constructor(de: NumeroGuardado) {
    super("Ese número ya está registrado");
    this.de = de;
    this.name = "NumeroOcupado";
  }
}

/**
 * Números de WhatsApp por persona, en un JSON del servidor (como el modelo de IA del agente): no hace
 * falta migración y queda fuera del repo. Un número es de una sola persona y cada persona tiene uno.
 * Sin archivo, vive en memoria (pruebas).
 */
export function crearNumeros(archivo: string | null) {
  let lista: NumeroGuardado[] = [];
  if (archivo) {
    try {
      lista = JSON.parse(readFileSync(archivo, "utf8")) as NumeroGuardado[];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(`No se pudo leer ${archivo}: ${(e as Error).message}`);
    }
  }

  function escribir() {
    if (!archivo) return;
    mkdirSync(dirname(archivo), { recursive: true });
    const temporal = `${archivo}.tmp`;
    writeFileSync(temporal, JSON.stringify(lista, null, 2), { mode: 0o600 });
    renameSync(temporal, archivo);
  }

  return {
    porTelefono: (telefono: string) => lista.find((n) => n.telefono === telefono),
    porUsuario: (usuario_id: string) => lista.find((n) => n.usuario_id === usuario_id),
    deEmpresa: (empresa_id: string) => lista.filter((n) => n.empresa_id === empresa_id),
    deTodos: () => [...lista],

    /** Guarda o cambia el número de la persona. Lanza NumeroOcupado si es de otra. */
    guardar(numero: NumeroGuardado): NumeroGuardado {
      const otro = lista.find((n) => n.telefono === numero.telefono && n.usuario_id !== numero.usuario_id);
      if (otro) throw new NumeroOcupado(otro);
      lista = [...lista.filter((n) => n.usuario_id !== numero.usuario_id), numero];
      escribir();
      return numero;
    },

    borrar(usuario_id: string): void {
      const antes = lista.length;
      lista = lista.filter((n) => n.usuario_id !== usuario_id);
      if (lista.length !== antes) escribir();
    },
  };
}

export type Numeros = ReturnType<typeof crearNumeros>;
