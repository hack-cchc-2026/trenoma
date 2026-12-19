import { API, Rol } from "@trenoma/contracts";

/**
 * Pantallas de la app y quién entra a cada una. Los roles salen del contrato de la API.
 * `escritorio`: en el celular no va en la barra de abajo (se abre desde el encabezado).
 */
/** 3.6: indicadores de la obra. Los lee la jefa y quienes siguen la obra desde la oficina o la prevención. */
const ROLES_INDICADORES: readonly Rol[] = ["jefa_obra", "prevencionista", "oficina_tecnica", "administrador_contrato"];

export const SECCIONES = [
  { ruta: "/proyectos", etiqueta: "Proyectos", roles: Rol.options, escritorio: true },
  { ruta: "/reportar", etiqueta: "Reportar", roles: API.chat.roles },
  { ruta: "/aprobar", etiqueta: "Aprobar", roles: API.decidir.roles },
  { ruta: "/plano", etiqueta: "Plano", roles: API.verPlano.roles },
  // En el celular se abre desde el encabezado: la barra de abajo ya va llena.
  { ruta: "/indicadores", etiqueta: "Indicadores", roles: ROLES_INDICADORES, escritorio: true },
  { ruta: "/registro", etiqueta: "Registro", roles: API.listarRegistro.roles },
  // Archivos de la empresa y plantilla de trabajadores. En el celular se abre desde el encabezado.
  { ruta: "/db", etiqueta: "DB", roles: Rol.options, escritorio: true },
  // Todos: cada persona registra su WhatsApp. El modelo de IA dentro de Ajustes sigue siendo solo de la jefa.
  { ruta: "/ajustes", etiqueta: "Ajustes", roles: Rol.options },
] as const;

export type RutaSeccion = (typeof SECCIONES)[number]["ruta"];
export interface Seccion {
  ruta: RutaSeccion;
  etiqueta: string;
  roles: readonly Rol[];
  escritorio?: boolean;
}

/** Primera pantalla de cada rol al entrar. */
export const INICIO: Record<Rol, RutaSeccion> = {
  capataz: "/reportar",
  prevencionista: "/reportar",
  jefa_obra: "/aprobar",
  oficina_tecnica: "/plano",
  administrador_contrato: "/plano",
  bodeguero: "/plano",
};

export const seccionesDe = (rol: Rol): readonly Seccion[] => SECCIONES.filter((s) => s.roles.includes(rol));
