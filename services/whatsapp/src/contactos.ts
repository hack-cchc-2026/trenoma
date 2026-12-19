/** Quién puede hablar con el agente por WhatsApp: su teléfono, su correo en MODUAR y, si se quiere, su obra. */
export interface Contacto {
  telefono: string;
  /** Correo de la cuenta de Supabase Auth (columna `usuario.email`). */
  correo: string;
  /** Obra fija. Sin ella, se usa la obra más antigua que la persona puede ver. */
  obra_id: string | null;
}

/** Solo dígitos, sin `+` ni espacios: "+56 9 1234 5678" → "56912345678". */
export function normalizarTelefono(texto: string): string {
  return texto.replace(/\D/g, "");
}

/**
 * Lee `WHATSAPP_CONTACTOS`: entradas `telefono=correo` o `telefono=correo/obra_id`, separadas por comas
 * o saltos de línea. Ejemplo: `56911111111=pedro@andes-sur.example, 56922222222=carla@andes-sur.example`.
 */
export function leerContactos(texto: string | undefined): Map<string, Contacto> {
  const contactos = new Map<string, Contacto>();
  for (const entrada of (texto ?? "").split(/[,\n]/)) {
    const limpia = entrada.trim();
    if (!limpia || limpia.startsWith("#")) continue;
    const [crudo, destino = ""] = limpia.split("=", 2);
    const telefono = normalizarTelefono(crudo ?? "");
    const [correo = "", obra = ""] = destino.trim().split("/", 2);
    if (telefono.length < 8 || !correo.includes("@")) {
      throw new Error(`WHATSAPP_CONTACTOS: "${limpia}" no tiene el formato telefono=correo o telefono=correo/obra_id`);
    }
    contactos.set(telefono, { telefono, correo: correo.trim().toLowerCase(), obra_id: obra.trim() || null });
  }
  return contactos;
}
