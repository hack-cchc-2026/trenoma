import {
  API,
  calzaBusqueda,
  documentoDeHallazgo,
  documentoDelDia,
  documentosDe,
  leerIdDocumento,
  ListaArchivos,
  ResumenDibujoCad,
  textoDeArchivo,
  tipoLegible,
  ubicarArchivo,
  type ArchivoObra,
  type Documento,
  type EntradaArchivos,
  type Hallazgo,
  type Registro,
} from "@trenoma/contracts";
import type { Alcance, Base, Consultar } from "./base.ts";
import { ErrorAgente } from "./errores.ts";
import { exigirObra } from "./hallazgos.ts";

/**
 * 3.30 · Archivos de la obra en carpetas, para la app y para el chat. Aquí no interviene el modelo.
 *
 * Quién ve qué lo decide la base (0009): la jefa de obra, administración y quien lleva las cuentas ven todo; el resto,
 * lo que subió y lo que le compartieron. Las fotos siguen la misma regla. Los documentos del agente y los planos los ve
 * todo el que ve los hallazgos y el plano de la obra.
 */

/** Planos CAD de la obra, pedidos a PLANO con la sesión de la persona. */
export type LeerPlanos = (authorization: string, obra_id: string) => Promise<ResumenDibujoCad[]>;

export const leerPlanosDe =
  (url: string): LeerPlanos =>
  async (authorization, obra_id) => {
    const res = await fetch(`${url.replace(/\/$/, "")}${API.listarDibujosCad.ruta}?${new URLSearchParams({ obra_id })}`, {
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`PLANO respondió ${res.status}`);
    return ResumenDibujoCad.array().parse(await res.json());
  };

/** Los planos de esta obra para esta persona, o null si este servidor no tiene PLANO. */
export type MisPlanos = (() => Promise<ResumenDibujoCad[]>) | null;

interface FilaArchivo {
  id: string;
  nombre: string;
  tipo: string;
  peso: string | number;
  carpeta: string;
  obra_id: string | null;
  creado_en: string;
  subido_por: { id: string; nombre: string };
  trabajador: { id: string; nombre: string } | null;
}

/** Todo lo que la persona puede abrir en esta obra, sin los planos CAD. */
async function leerArchivos(consultar: Consultar, { token, obra_id }: Alcance): Promise<ArchivoObra[]> {
  const ids = [token.empresa_id, obra_id];
  const subidos = await consultar<FilaArchivo>(
    `select a.id, a.nombre, a.tipo, a.peso, a.carpeta, a.obra_id, to_jsonb(a.creado_en) #>> '{}' as creado_en,
            jsonb_build_object('id', a.subido_por, 'nombre', coalesce(u.nombre, 'Sin nombre')) as subido_por,
            case when t.id is null then null else jsonb_build_object('id', t.id, 'nombre', t.nombre) end as trabajador
     from public.archivo a
     left join public.usuario u on u.id = a.subido_por and u.empresa_id = a.empresa_id
     left join public.trabajador t on t.id = a.trabajador_id and t.empresa_id = a.empresa_id
     where a.empresa_id = $1 and (a.obra_id = $2 or a.obra_id is null)`,
    ids,
  );
  const hallazgos = await consultar<{ dato: Hallazgo; ve_foto: boolean }>(
    `select v.dato, (app.ve_todos_archivos() or v.dato -> 'reportado_por' ->> 'id' = app.usuario_actual()) as ve_foto
     from public.hallazgo_contrato v where v.empresa_id = $1 and v.obra_id = $2`,
    ids,
  );
  return [
    ...subidos.map((a): ArchivoObra => ({
      id: a.id,
      origen: "subido",
      nombre: a.nombre,
      tipo: tipoLegible(a.nombre, a.tipo),
      peso: Number(a.peso),
      ruta: ubicarArchivo({ origen: "subido", nombre: a.nombre, carpeta: a.carpeta, trabajador: a.trabajador }),
      obra_id: a.obra_id,
      subido_por: a.subido_por,
      creado_en: a.creado_en,
      trabajador: a.trabajador,
      hallazgo: null,
      enlace: enlaceArchivo(a.id),
    })),
    ...hallazgos
      .filter((h) => h.ve_foto && h.dato.foto_url)
      .map(({ dato: h }): ArchivoObra => ({
        id: `foto:${h.id}`,
        origen: "foto",
        nombre: `${h.codigo} · ${h.tipo}`,
        tipo: "Imagen",
        peso: null,
        ruta: ubicarArchivo({ origen: "foto", nombre: "" }),
        obra_id: h.obra_id,
        subido_por: h.reportado_por,
        creado_en: h.creado_en,
        trabajador: null,
        hallazgo: h.codigo,
        enlace: enlaceArchivo(`foto:${h.id}`),
      })),
    ...documentosDe(hallazgos.map((h) => h.dato)),
  ];
}

/** La pantalla de archivos, abierta en la carpeta de ese archivo. */
const enlaceArchivo = (id: string) => `/db?archivo=${encodeURIComponent(id)}`;

const deCad = (d: ResumenDibujoCad): ArchivoObra => ({
  id: `cad:${d.obra_id}:${d.id}`,
  origen: "cad",
  nombre: d.nombre,
  tipo: "Plano CAD",
  peso: null,
  ruta: ubicarArchivo({ origen: "cad", nombre: d.nombre }),
  obra_id: d.obra_id,
  subido_por: d.subido_por,
  creado_en: d.subido_en,
  trabajador: null,
  hallazgo: null,
  enlace: `/plano/cad?obra=${encodeURIComponent(d.obra_id)}&id=${encodeURIComponent(d.id)}`,
});

export type FiltroArchivos = Omit<EntradaArchivos, "obra_id"> & {
  /** Nombre o parte del nombre de una persona, como lo dice la gente. Lo usa el chat, que no conoce los ids. */
  trabajador?: string;
};

/**
 * Busca en los archivos de la obra y de toda la empresa, lo más nuevo primero. `consultar` corre con los permisos de
 * la persona.
 */
export async function buscarArchivos(consultar: Consultar, alcance: Alcance, filtro: FiltroArchivos, planos: MisPlanos): Promise<ListaArchivos> {
  await exigirObra(consultar, alcance);
  const archivos = await leerArchivos(consultar, alcance);
  let aviso: string | null = null;
  if (planos && (!filtro.carpeta || filtro.carpeta === "planos")) {
    try {
      const { token, obra_id } = alcance;
      archivos.push(...(await planos()).filter((d) => d.empresa_id === token.empresa_id && d.obra_id === obra_id).map(deCad));
    } catch (e) {
      console.error("[archivos] no se pudieron leer los planos CAD:", (e as Error).message);
      aviso = "No se pudieron traer los planos CAD";
    }
  }
  return {
    archivos: archivos
      .filter((a) => !filtro.carpeta || a.ruta[0]!.id === filtro.carpeta)
      .filter((a) => !filtro.trabajador_id || a.trabajador?.id === filtro.trabajador_id)
      .filter((a) => !filtro.trabajador?.trim() || (a.trabajador !== null && calzaBusqueda(filtro.trabajador, a.trabajador.nombre)))
      .filter((a) => !filtro.texto?.trim() || calzaBusqueda(filtro.texto, textoDeArchivo(a)))
      .sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en) || a.nombre.localeCompare(b.nombre, "es")),
    aviso,
  };
}

export const listarArchivos = (base: Base, { obra_id, ...filtro }: EntradaArchivos, token: Alcance["token"], planos: MisPlanos): Promise<ListaArchivos> =>
  base.comoUsuario(token, (consultar) => buscarArchivos(consultar, { token, obra_id }, filtro, planos));

/** Arma el documento con lo que hay ahora en la base. */
export const verDocumento = (base: Base, alcance: Alcance, id: string): Promise<Documento> =>
  base.comoUsuario(alcance.token, async (consultar) => {
    await exigirObra(consultar, alcance);
    const noEsta = new ErrorAgente("no_existe", "Ese documento no existe");
    const pedido = leerIdDocumento(id);
    if (!pedido) throw noEsta;
    const ids = [alcance.token.empresa_id, alcance.obra_id];

    if ("dia" in pedido) {
      const hallazgos = await consultar<{ dato: Hallazgo }>(
        `select dato from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2
           and (creado_en at time zone 'America/Santiago')::date = $3::date`,
        [...ids, pedido.dia],
      );
      const registro = await consultar<{ dato: Registro }>(
        `select dato from public.registro_contrato where empresa_id = $1 and obra_id = $2
           and (cuando at time zone 'America/Santiago')::date = $3::date`,
        [...ids, pedido.dia],
      );
      const documento = documentoDelDia(pedido.dia, hallazgos.map((f) => f.dato), registro.map((f) => f.dato));
      if (!documento) throw noEsta;
      return documento;
    }

    const [fila] = await consultar<{ dato: Hallazgo; vence_en: string }>(
      `select dato, to_jsonb(vence_en) #>> '{}' as vence_en from public.hallazgo_contrato where empresa_id = $1 and obra_id = $2 and id = $3`,
      [...ids, pedido.hallazgo_id],
    );
    if (!fila) throw noEsta;
    const registro = await consultar<{ dato: Registro }>(
      "select dato from public.registro_contrato where empresa_id = $1 and obra_id = $2 and hallazgo_id = $3",
      [...ids, pedido.hallazgo_id],
    );
    const [foto] = await consultar<{ id: string }>(
      `select f.encargo_id as id from public.encargo_foto f join public.encargo e on e.id = f.encargo_id and e.empresa_id = f.empresa_id
       where e.empresa_id = $1 and e.obra_id = $2 and e.hallazgo_id = $3 order by f.creado_en desc limit 1`,
      [...ids, pedido.hallazgo_id],
    );
    return documentoDeHallazgo(fila.dato, { registro: registro.map((f) => f.dato), vence_en: fila.vence_en, encargo_foto_id: foto?.id ?? null });
  });
