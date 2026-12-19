/** Archivos que encontró el agente en el chat (herramienta `buscar_archivos`), para abrirlos con un toque. */
export interface ArchivoHallado {
  nombre: string;
  carpeta: string;
  enlace: string;
}

const MAXIMO = 5;

/** Algunos modelos responden con Markdown y el chat muestra texto simple: se quitan las marcas y queda lo escrito. */
export const sinMarkdown = (texto: string) =>
  texto
    .replace(/^(\s*)\* /gm, "$1- ")
    .replace(/^#{1,4} +/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/(^|[\s(])\*(?=\S)([^*\n]+?)\*(?=$|[\s).,;:])/gm, "$1$2");

/**
 * Los archivos para abrir debajo de una respuesta. El agente puede buscar varias veces: quedan los que nombra en lo
 * que escribió, y si no nombra ninguno, los que encontró.
 */
export function archivosDeRespuesta(resultados: unknown[], texto: string): ArchivoHallado[] {
  const todos = [...new Map(resultados.flatMap(archivosHallados).map((a) => [a.enlace, a])).values()];
  const dicho = sinMarkdown(texto).toLowerCase();
  const nombrados = todos.filter((a) => dicho.includes(a.nombre.toLowerCase()));
  return (nombrados.length > 0 ? nombrados : todos).slice(0, MAXIMO);
}

/**
 * Lee el resultado de la herramienta. Solo deja enlaces a las dos páginas de la app que abren archivos: lo que viene
 * en una conversación nunca puede llevar a otro sitio.
 */
export function archivosHallados(resultado: unknown): ArchivoHallado[] {
  const lista = (resultado as { archivos?: unknown } | null)?.archivos;
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((a: Partial<ArchivoHallado> | null) =>
    typeof a?.nombre === "string" && typeof a.enlace === "string" && /^\/(db|plano\/cad)(\/documento\/[^/\\?]+)?\?/.test(a.enlace)
      ? [{ nombre: a.nombre, carpeta: String(a.carpeta ?? ""), enlace: a.enlace }]
      : [],
  );
}
