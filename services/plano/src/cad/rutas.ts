/**
 * Rutas de los planos CAD (contratos `API.listarDibujosCad`, `verDibujoCad`, `subirDibujoCad`, `borrarDibujoCad`).
 *
 *   GET    /api/plano/cad?obra_id=          → ResumenDibujoCad[] de esa obra, el más nuevo primero
 *   GET    /api/plano/cad/:id?obra_id=      → DibujoCad con sus capas y trazos
 *   POST   /api/plano/cad                   → multipart con `archivo` (.dwg o .dxf, hasta 15 MB) y `obra_id`
 *   DELETE /api/plano/cad/:id?obra_id=      → el resumen del plano borrado
 *
 * La empresa sale solo del token: todo se guarda y se busca con ella. Un id de otra empresa responde
 * `no_existe`, igual que uno que no existe.
 */
import { API, LIMITE_CAD_BYTES, type ErrorApi, type Rol, type Token } from "@trenoma/contracts";
import type { Hono, Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ID_SEGURO, MAX_DIBUJOS_POR_OBRA, resumen, type AlmacenDibujos } from "./almacen.ts";
import { ErrorCad } from "./dxf.ts";
import { leerArchivoCad } from "./leer.ts";

export const RUTA_CAD = API.subirDibujoCad.ruta;

type Autorizar = (authorization: string | null | undefined, roles: readonly Rol[]) => Promise<Token>;
type Codigo = ErrorApi["error"]["codigo"];

function fallar(c: Context, codigo: Codigo, mensaje: string, status: 400 | 404 | 409 | 413) {
  const cuerpo: ErrorApi = { error: { codigo, mensaje } };
  return c.json(cuerpo, status);
}

/** `obra_id` de la query: también sirve de nombre de carpeta, así que solo caracteres seguros. */
function obraDe(c: Context): string | null {
  const entrada = API.listarDibujosCad.entrada.safeParse(c.req.query());
  return entrada.success && ID_SEGURO.test(entrada.data.obra_id) ? entrada.data.obra_id : null;
}

const SIN_OBRA = "Falta obra_id, o no es válido.";
const NO_EXISTE = "Ese plano CAD no existe en esta obra.";

export function rutasCad(app: Hono, { autorizar, dibujos }: { autorizar: Autorizar; dibujos: AlmacenDibujos }) {
  // El multipart agrega unos bytes al archivo: se deja un margen sobre el tope del archivo.
  const limite = bodyLimit({
    maxSize: LIMITE_CAD_BYTES + 256 * 1024,
    onError: (c) => fallar(c, "entrada_invalida", "El archivo supera los 15 MB. Borra lo que no se usa (comando PURGE) o expórtalo sin imágenes.", 413),
  });

  app.get(RUTA_CAD, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.listarDibujosCad.roles);
    const obra = obraDe(c);
    if (!obra) return fallar(c, "entrada_invalida", SIN_OBRA, 400);
    return c.json(await dibujos.listar(token.empresa_id, obra));
  });

  app.get(`${RUTA_CAD}/:id`, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.verDibujoCad.roles);
    const obra = obraDe(c);
    if (!obra) return fallar(c, "entrada_invalida", SIN_OBRA, 400);
    const dibujo = await dibujos.buscar(token.empresa_id, obra, c.req.param("id"));
    return dibujo ? c.json(dibujo) : fallar(c, "no_existe", NO_EXISTE, 404);
  });

  app.delete(`${RUTA_CAD}/:id`, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.borrarDibujoCad.roles);
    const obra = obraDe(c);
    if (!obra) return fallar(c, "entrada_invalida", SIN_OBRA, 400);
    const borrado = await dibujos.borrar(token.empresa_id, obra, c.req.param("id"));
    return borrado ? c.json(borrado) : fallar(c, "no_existe", NO_EXISTE, 404);
  });

  app.post(RUTA_CAD, limite, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.subirDibujoCad.roles);
    if (!(c.req.header("content-type") ?? "").includes("multipart/form-data")) {
      return fallar(c, "entrada_invalida", "Envía el plano como multipart/form-data en el campo archivo.", 400);
    }
    const form = await c.req.formData();
    const archivo = form.get("archivo");
    if (!archivo || typeof archivo === "string") return fallar(c, "entrada_invalida", 'Falta el archivo en el campo "archivo".', 400);
    const obra = String(form.get("obra_id") ?? "").trim();
    if (!ID_SEGURO.test(obra)) return fallar(c, "entrada_invalida", SIN_OBRA, 400);
    if ((await dibujos.listar(token.empresa_id, obra)).length >= MAX_DIBUJOS_POR_OBRA) {
      return fallar(c, "estado_invalido", `Esta obra ya tiene ${MAX_DIBUJOS_POR_OBRA} planos CAD. Borra uno para subir otro.`, 409);
    }
    try {
      const dibujo = await leerArchivoCad(new Uint8Array(await archivo.arrayBuffer()), {
        empresa_id: token.empresa_id,
        obra_id: obra,
        nombre: archivo.name,
        subido_por: { id: token.sub, nombre: token.nombre },
      });
      await dibujos.guardar(dibujo);
      return c.json(resumen(dibujo));
    } catch (e) {
      if (e instanceof ErrorCad) {
        if (e.detalles.some(Boolean)) console.warn(`Plano CAD rechazado (${archivo.name}):`, e.detalles.join(" "));
        return fallar(c, "entrada_invalida", e.message, 400);
      }
      throw e;
    }
  });
}
