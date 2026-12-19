import { API, type Rol } from "@trenoma/contracts";

/** Pantallas de la app y quién entra a cada una. Los roles salen del contrato de la API. */
export const SECCIONES = [
  { ruta: "/reportar", etiqueta: "Reportar", roles: API.chat.roles },
  { ruta: "/aprobar", etiqueta: "Aprobar", roles: API.decidir.roles },
  { ruta: "/plano", etiqueta: "Plano", roles: API.verPlano.roles },
  { ruta: "/registro", etiqueta: "Registro", roles: API.listarRegistro.roles },
  { ruta: "/ajustes", etiqueta: "Ajustes", roles: API.guardarConfigIA.roles },
] as const;

export type RutaSeccion = (typeof SECCIONES)[number]["ruta"];

/** Primera pantalla de cada rol al entrar. */
export const INICIO: Record<Rol, RutaSeccion> = {
  capataz: "/reportar",
  prevencionista: "/reportar",
  jefa_obra: "/aprobar",
  oficina_tecnica: "/plano",
  administrador_contrato: "/plano",
  bodeguero: "/plano",
};

export const seccionesDe = (rol: Rol) => SECCIONES.filter((s) => s.roles.includes(rol));
