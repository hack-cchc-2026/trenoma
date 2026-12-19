/** Archivos que encontró el agente en el chat (herramienta `buscar_archivos`), para abrirlos con un toque. */
export interface ArchivoHallado {
  nombre: string;
  carpeta: string;
  enlace: string;
}

const MAXIMO = 5;

/**
 * Lee el resultado de la herramienta. Solo deja enlaces a las dos páginas de la app que abren archivos: lo que viene
 * en una conversación nunca puede llevar a otro sitio.
 */
export function archivosHallados(resultado: unknown): ArchivoHallado[] {
  const lista = (resultado as { archivos?: unknown } | null)?.archivos;
  if (!Array.isArray(lista)) return [];
  return lista
    .flatMap((a: Partial<ArchivoHallado> | null) =>
      typeof a?.nombre === "string" && typeof a.enlace === "string" && /^\/(db|plano\/cad)(\/documento\/[^/\\?]+)?\?/.test(a.enlace)
        ? [{ nombre: a.nombre, carpeta: String(a.carpeta ?? ""), enlace: a.enlace }]
        : [],
    )
    .slice(0, MAXIMO);
}
