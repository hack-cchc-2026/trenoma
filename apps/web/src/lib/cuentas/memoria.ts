import { usuarios } from "@trenoma/contracts/ejemplos";
import { randomUUID } from "node:crypto";
import type { EntradaAcceso, EntradaInvitacion, Pendiente, Persona } from "./reglas.ts";

/** Modo de ejemplo: el equipo en memoria, con las mismas reglas que pone la base. Se borra al reiniciar. */
export class EquipoEjemplo {
  personas: Persona[] = Object.values(usuarios).map((u) => ({
    id: u.sub,
    nombre: u.nombre,
    email: `${u.nombre.split(" ")[0]!.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()}@andes-sur.example`,
    rol: u.rol,
    administra: u.rol === "jefa_obra",
    activo: true,
  }));
  pendientes: Pendiente[] = [];

  administra(id: string): boolean {
    return this.personas.some((p) => p.id === id && p.administra && p.activo);
  }

  invitar({ para, rol, administra }: EntradaInvitacion): string {
    const vence_en = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    this.pendientes.unshift({ id: randomUUID(), para, rol, administra, vence_en });
    return "ejemplo";
  }

  /** Código de error como los de la base, o null si quedó guardado. */
  cambiar({ id, rol, administra, activo }: EntradaAcceso): string | null {
    const persona = this.personas.find((p) => p.id === id);
    if (!persona) return "no_existe";
    if (!this.personas.some((p) => (p.id === id ? administra && activo : p.administra && p.activo))) return "falta_administrador";
    Object.assign(persona, { rol, administra, activo });
    return null;
  }

  anular(id: string): string | null {
    const antes = this.pendientes.length;
    this.pendientes = this.pendientes.filter((p) => p.id !== id);
    return this.pendientes.length < antes ? null : "invitacion_invalida";
  }
}

export const equipoEjemplo = (): EquipoEjemplo =>
  ((globalThis as { __equipoEjemploModuar?: EquipoEjemplo }).__equipoEjemploModuar ??= new EquipoEjemplo());
