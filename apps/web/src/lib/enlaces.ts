/**
 * Enlaces entre pantallas que abren un hallazgo ya elegido: así «Revisar en Aprobar» y «Ver en plano» muestran
 * el hallazgo que se tocó, no el primero de la lista.
 */
const conParametros = (ruta: string, obraId: string | null | undefined, ver: string | null | undefined) => {
  const p = new URLSearchParams({ ...(obraId ? { obra: obraId } : {}), ...(ver ? { ver } : {}) }).toString();
  return p ? `${ruta}?${p}` : ruta;
};

/** /aprobar con la obra y el hallazgo que se abre al entrar. */
export const urlAprobar = (obraId: string | null | undefined, ver?: string | null) => conParametros("/aprobar", obraId, ver);

/** /plano con la obra y el hallazgo elegido (su piso, capa y color quedan prendidos). */
export const urlPlano = (obraId: string | null | undefined, ver?: string | null) => conParametros("/plano", obraId, ver);
