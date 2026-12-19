/** Por qué una pantalla de obra no tiene qué mostrar, y qué puede hacer la persona. */
export interface FaltaObra {
  titulo: string;
  detalle: string;
  /** A dónde ir para resolverlo. "reintentar": falló la lectura. null: lo resuelve otra persona. */
  accion: { ruta: string; texto: string } | "reintentar" | null;
}

export interface EstadoObras {
  /** No se pudo leer la base: no se sabe si hay construcciones. */
  fallo: boolean;
  /** Nombres de los proyectos de la empresa. */
  proyectos: readonly string[];
  /** Su rol puede crear proyectos y construcciones. */
  puedeCrear: boolean;
}

/** Solo se usa cuando no hay ninguna construcción que mostrar. */
export function explicarFaltaObra({ fallo, proyectos, puedeCrear }: EstadoObras): FaltaObra {
  if (fallo) {
    return {
      titulo: "No se pudieron leer tus construcciones",
      detalle: "Puede ser la señal o el servidor. Lo que tienes guardado no se pierde.",
      accion: "reintentar",
    };
  }
  if (!puedeCrear) {
    return {
      titulo: "Tu empresa todavía no tiene construcciones",
      detalle: "Pídele a la jefa de obra que cree una en Proyectos. Cuando esté lista, aparece aquí sola.",
      accion: null,
    };
  }
  if (proyectos.length === 0) {
    return {
      titulo: "Todavía no tienes proyectos",
      detalle: "Crea tu primer proyecto y agrégale una construcción. Después vuelve a esta pantalla.",
      accion: { ruta: "/proyectos", texto: "Crear proyecto" },
    };
  }
  return {
    titulo: proyectos.length === 1 ? `${proyectos[0]} todavía no tiene construcciones` : "Tus proyectos todavía no tienen construcciones",
    detalle: "Agrega una construcción al proyecto, por ejemplo un edificio o una torre. Reportes, aprobación y plano van por construcción.",
    accion: { ruta: "/proyectos", texto: "Agregar construcción" },
  };
}
