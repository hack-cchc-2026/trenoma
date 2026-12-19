import "server-only";
import { API, Documento, documentoDeHallazgo, documentoDelDia, leerIdDocumento, type Token } from "@trenoma/contracts";
import { SIN_AGENTE, urlAgente } from "@/lib/chat/agente";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { modoEjemplo } from "@/lib/entorno";
import { conFotosFirmadas } from "@/lib/hallazgos/servidor";
import { ErrorRegistro, llamar } from "@/lib/registro/api";

/**
 * Un documento del agente (`API.verDocumento`), con la foto lista para mostrar. Lo arma el servicio del agente con lo
 * que hay en la base en ese momento; en modo de ejemplo, aquí mismo con la memoria.
 */
export async function documentoDePantalla(token: Token, id: string, obraId: string | null): Promise<{ documento: Documento } | { error: string }> {
  const NO_ESTA = { error: "Ese documento no está, o es de otra construcción. Búscalo en Archivos." };
  if (modoEjemplo()) {
    const pedido = leerIdDocumento(id);
    if (!pedido) return NO_ESTA;
    const m = memoriaEjemplo();
    const hallazgos = [...m.hallazgos.values()].filter((h) => h.empresa_id === token.empresa_id);
    const registro = m.registro.filter((r) => r.empresa_id === token.empresa_id);
    if ("dia" in pedido) {
      const documento = documentoDelDia(pedido.dia, hallazgos, registro);
      return documento ? { documento } : NO_ESTA;
    }
    const h = hallazgos.find((x) => x.id === pedido.hallazgo_id);
    return h ? { documento: documentoDeHallazgo(h, { registro: registro.filter((r) => r.hallazgo_id === h.id) }) } : NO_ESTA;
  }

  if (!obraId) return NO_ESTA;
  const base = urlAgente();
  if (!base) return { error: SIN_AGENTE };
  const jwt = await jwtSesion();
  if (!jwt) return { error: "Tu sesión venció. Vuelve a entrar para ver el documento." };
  const ruta = `${API.verDocumento.ruta.replace(":id", encodeURIComponent(id))}?${new URLSearchParams({ obra_id: obraId })}`;
  try {
    const documento = await llamar(ruta, { token: jwt, base }, Documento, { method: API.verDocumento.metodo }, "No se pudo traer el documento. Revisa la señal y vuelve a intentar.", {
      sin_sesion: "Tu sesión venció. Vuelve a entrar.",
      no_existe: NO_ESTA.error,
    });
    const [conFoto] = await conFotosFirmadas([documento], token);
    return { documento: conFoto! };
  } catch (e) {
    if (e instanceof ErrorRegistro) return { error: e.message };
    throw e;
  }
}
