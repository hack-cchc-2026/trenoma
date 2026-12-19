import "server-only";
import { documentosDe, ubicarArchivo, type Hallazgo, type Token } from "@trenoma/contracts";
import { randomUUID } from "node:crypto";
import { listarDibujosCad } from "@/lib/cad/api";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { equipoEjemplo } from "@/lib/cuentas/memoria";
import { memoriaEjemplo } from "@/lib/ejemplo/memoria";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { obrasDeSesion } from "@/lib/obra";
import { memoriaPlantilla } from "@/lib/plantilla/memoria";
import { crearSupabase } from "@/lib/supabase";
import { editaArchivo, memoriaArchivos, veArchivo } from "./memoria";
import {
  explicarErrorArchivo,
  nombreSeguro,
  tipoLegible,
  veTodo,
  type ArchivoVista,
  type DatosArchivo,
  type EntradaArchivo,
  type Ref,
} from "./reglas";

export type { ArchivoVista, Ref } from "./reglas";

export class ErrorArchivo extends Error {}

const BUCKET = "archivos";
const BUCKET_FOTOS = () => process.env.FOTOS_BUCKET || "fotos";

function fallar(error: { code?: string; message: string }): never {
  const conocido = explicarErrorArchivo(error.code);
  if (!conocido) console.error("[archivos]", error.message);
  throw new ErrorArchivo(conocido ?? "No se pudo guardar. Revisa la señal y vuelve a intentar.");
}

const NO_ESTA = () => new ErrorArchivo("Ese archivo ya no está o no tienes acceso. Recarga la pantalla.");

export interface PantallaArchivos {
  archivos: ArchivoVista[];
  /** Personas activas de la empresa, para compartir. */
  personas: Ref[];
  obras: Ref[];
  trabajadores: Ref[];
  veTodo: boolean;
  yo: string;
  /** Para subir directo a Storage desde el navegador. null en modo de ejemplo. */
  storage: { url: string; llave: string } | null;
  aviso: string | null;
  error: string | null;
}

const porId = <T extends Ref>(lista: T[]) => new Map(lista.map((x) => [x.id, x]));
const ref = (m: Map<string, Ref>, id: string | null | undefined): Ref | null => (id ? (m.get(id) ?? { id, nombre: "Sin nombre" }) : null);

/** ¿La persona administra las cuentas? (eso también le deja ver todos los archivos). */
async function administra(token: Token): Promise<boolean> {
  if (modoEjemplo()) return equipoEjemplo().administra(token.sub);
  const { data, error } = await (await crearSupabase()).from("usuario").select("administra,activo").eq("id", token.sub).maybeSingle();
  if (error) console.error("[archivos] no se pudo ver si administra:", error.message);
  return data?.administra === true && data.activo === true;
}

/** Todo lo que ve la persona en Archivos: lo subido, las fotos, los documentos del agente y los planos CAD. */
export async function archivosDePantalla(token: Token): Promise<PantallaArchivos> {
  const todo = veTodo(token.rol, await administra(token));
  const { obras: obrasSesion } = await obrasDeSesion();
  const obras: Ref[] = obrasSesion.map(({ id, nombre }) => ({ id, nombre }));
  const mapaObras = porId(obras);
  const base = { veTodo: todo, yo: token.sub, obras, aviso: null, error: null };

  if (modoEjemplo()) {
    const personas = equipoEjemplo().personas.filter((p) => p.activo).map(({ id, nombre }) => ({ id, nombre }));
    const trabajadores = memoriaPlantilla.trabajadores.filter((t) => t.empresa_id === token.empresa_id).map(({ id, nombre }) => ({ id, nombre }));
    const mp = porId(personas);
    const mt = porId(trabajadores);
    const subidos: ArchivoVista[] = memoriaArchivos
      .filter((a) => veArchivo(a, token.sub, token.empresa_id, todo))
      .map((a) => ({
        id: a.id,
        origen: "subido",
        nombre: a.nombre,
        tipo: tipoLegible(a.nombre, a.tipo),
        peso: a.peso,
        carpeta: a.carpeta,
        ruta: ubicarArchivo({ origen: "subido", nombre: a.nombre, carpeta: a.carpeta, trabajador: ref(mt, a.trabajador_id) }),
        obra: ref(mapaObras, a.obra_id),
        subido_por: ref(mp, a.subido_por),
        creado_en: a.creado_en,
        trabajador: ref(mt, a.trabajador_id),
        hallazgo: null,
        compartido_con: a.compartido_con.map((id) => ref(mp, id)!),
        puede_editar: editaArchivo(a, token.sub, token.empresa_id, todo),
        enlace: null,
      }));
    const hallazgos = [...memoriaEjemplo().hallazgos.values()].filter((h) => h.empresa_id === token.empresa_id);
    const fotos = hallazgos.filter((h) => h.foto_url && (todo || h.reportado_por.id === token.sub)).map((h) => vistaDeFoto(h, null, mapaObras));
    return {
      ...base,
      archivos: [...subidos, ...fotos, ...documentosDelAgente(hallazgos, mapaObras)],
      personas,
      trabajadores,
      storage: null,
      aviso: "Datos de ejemplo. Lo que subas queda en memoria (hasta 1 MB por archivo) y se borra al reiniciar el servidor.",
    };
  }

  try {
    const supabase = await crearSupabase();
    const [filas, compartidos, usuarios, trabajadores, hallazgos] = await Promise.all([
      supabase.from("archivo").select("id,nombre,tipo,peso,carpeta,obra_id,subido_por,trabajador_id,creado_en"),
      supabase.from("archivo_compartido").select("archivo_id,usuario_id"),
      supabase.from("usuario").select("id,nombre,activo").order("nombre"),
      supabase.from("trabajador").select("id,nombre").order("nombre"),
      // La vista del contrato: trae el hallazgo completo, con las reglas de la base para esta persona.
      supabase.from("hallazgo_contrato").select("dato"),
    ]);
    const fallo = filas.error ?? compartidos.error ?? usuarios.error;
    if (fallo) throw new Error(fallo.message);
    if (trabajadores.error) console.error("[archivos] no se pudieron leer los trabajadores:", trabajadores.error.message);
    if (hallazgos.error) console.error("[archivos] no se pudieron leer los hallazgos:", hallazgos.error.message);

    const gente = (usuarios.data ?? []) as { id: string; nombre: string; activo: boolean }[];
    const mp = porId(gente);
    const listaTrabajadores = (trabajadores.data ?? []) as Ref[];
    const mt = porId(listaTrabajadores);
    const porArchivo = new Map<string, Ref[]>();
    for (const c of (compartidos.data ?? []) as { archivo_id: string; usuario_id: string }[]) {
      porArchivo.set(c.archivo_id, [...(porArchivo.get(c.archivo_id) ?? []), ref(mp, c.usuario_id)!]);
    }

    const subidos: ArchivoVista[] = ((filas.data ?? []) as {
      id: string;
      nombre: string;
      tipo: string;
      peso: number;
      carpeta: string;
      obra_id: string | null;
      subido_por: string;
      trabajador_id: string | null;
      creado_en: string;
    }[]).map((a) => ({
      id: a.id,
      origen: "subido",
      nombre: a.nombre,
      tipo: tipoLegible(a.nombre, a.tipo),
      peso: Number(a.peso),
      carpeta: a.carpeta,
      ruta: ubicarArchivo({ origen: "subido", nombre: a.nombre, carpeta: a.carpeta, trabajador: ref(mt, a.trabajador_id) }),
      obra: ref(mapaObras, a.obra_id),
      subido_por: ref(mp, a.subido_por),
      creado_en: a.creado_en,
      trabajador: ref(mt, a.trabajador_id),
      hallazgo: null,
      compartido_con: porArchivo.get(a.id) ?? [],
      puede_editar: todo || a.subido_por === token.sub,
      enlace: null,
    }));

    const lista = ((hallazgos.data ?? []) as { dato: Hallazgo }[]).map((h) => h.dato);
    const [fotos, { cad, aviso }] = await Promise.all([
      fotosDeHallazgos(lista.filter((h) => todo || h.reportado_por.id === token.sub), token, mapaObras),
      planosCad(token, obras),
    ]);
    const avisos = [aviso, hallazgos.error && "No se pudieron traer las fotos ni los documentos del agente."].filter(Boolean);

    return {
      ...base,
      archivos: [...subidos, ...fotos, ...documentosDelAgente(lista, mapaObras), ...cad],
      personas: gente.filter((p) => p.activo).map(({ id, nombre }) => ({ id, nombre })),
      trabajadores: listaTrabajadores,
      storage: configSupabase(),
      aviso: avisos.join(" ") || null,
    };
  } catch (e) {
    console.error("[archivos] no se pudieron leer:", e);
    return {
      ...base,
      archivos: [],
      personas: [],
      trabajadores: [],
      storage: null,
      error: "No se pudieron cargar los archivos. Revisa la señal y vuelve a intentar.",
    };
  }
}

const vistaDeFoto = (h: Hallazgo, peso: number | null, obras: Map<string, Ref>): ArchivoVista => ({
  id: `foto:${h.id}`,
  origen: "foto",
  nombre: `${h.codigo} · ${h.tipo}`,
  tipo: "Imagen",
  peso,
  carpeta: "Fotos de hallazgos",
  ruta: ubicarArchivo({ origen: "foto", nombre: "" }),
  obra: ref(obras, h.obra_id),
  subido_por: h.reportado_por,
  creado_en: h.creado_en,
  trabajador: null,
  hallazgo: h.codigo,
  compartido_con: [],
  puede_editar: false,
  enlace: null,
});

/** Propuestas, informes y reportes diarios. No se guardan: se arman al abrirlos (`lib/archivos/documento.ts`). */
const documentosDelAgente = (hallazgos: Hallazgo[], obras: Map<string, Ref>): ArchivoVista[] =>
  documentosDe(hallazgos).map(({ obra_id, ...d }) => ({ ...d, carpeta: d.ruta.at(-1)!.nombre, obra: ref(obras, obra_id), compartido_con: [], puede_editar: false }));

/** Fotos de hallazgos de la carpeta de la empresa, con su peso leído de Storage. */
async function fotosDeHallazgos(hallazgos: Hallazgo[], token: Token, obras: Map<string, Ref>): Promise<ArchivoVista[]> {
  const propias = hallazgos.flatMap((h) => (h.foto_url?.startsWith(`${token.empresa_id}/`) ? [{ h, foto: h.foto_url }] : []));
  const pesos = new Map<string, number>();
  const carpetas = [...new Set(propias.map(({ foto }) => foto.slice(0, foto.lastIndexOf("/"))))];
  if (carpetas.length) {
    const supabase = await crearSupabase();
    await Promise.all(
      carpetas.map(async (carpeta) => {
        const { data, error } = await supabase.storage.from(BUCKET_FOTOS()).list(carpeta, { limit: 1000 });
        if (error) return console.error("[archivos] no se pudo leer el peso de las fotos:", error.message);
        for (const o of data ?? []) {
          const peso = (o.metadata as { size?: number } | null)?.size;
          if (typeof peso === "number") pesos.set(`${carpeta}/${o.name}`, peso);
        }
      }),
    );
  }
  return propias.map(({ h, foto }) => vistaDeFoto(h, pesos.get(foto) ?? null, obras));
}

/** Planos CAD que guarda el servicio de planos. Los ve todo el que ve el plano de la obra, igual que en `/plano/cad`. */
async function planosCad(token: Token, obras: Ref[]): Promise<{ cad: ArchivoVista[]; aviso: string | null }> {
  const base = process.env.PLANO_URL;
  if (!base || obras.length === 0) return { cad: [], aviso: null };
  const jwt = await jwtSesion();
  if (!jwt) return { cad: [], aviso: null };
  const resultados = await Promise.allSettled(obras.map((o) => listarDibujosCad({ obraId: o.id, token: jwt, base }).then((l) => ({ obra: o, lista: l }))));
  const cad: ArchivoVista[] = [];
  for (const r of resultados) {
    if (r.status !== "fulfilled") continue;
    for (const d of r.value.lista) {
      if (d.empresa_id !== token.empresa_id) continue;
      cad.push({
        id: `cad:${d.obra_id}:${d.id}`,
        origen: "cad",
        nombre: d.nombre,
        tipo: "Plano CAD",
        peso: null,
        carpeta: "Planos CAD",
        ruta: ubicarArchivo({ origen: "cad", nombre: d.nombre }),
        obra: r.value.obra,
        subido_por: d.subido_por,
        creado_en: d.subido_en,
        trabajador: null,
        hallazgo: null,
        compartido_con: [],
        puede_editar: false,
        enlace: `/plano/cad?obra=${encodeURIComponent(d.obra_id)}&id=${encodeURIComponent(d.id)}`,
      });
    }
  }
  const fallaron = resultados.some((r) => r.status === "rejected");
  return { cad, aviso: fallaron ? "No se pudieron traer los planos CAD de alguna construcción." : null };
}

/** La construcción tiene que ser de la persona (la base lo revisa igual con la llave compuesta). */
async function exigirObra(obraId: string | null): Promise<void> {
  if (!obraId) return;
  const { obras } = await obrasDeSesion();
  if (!obras.some((o) => o.id === obraId)) throw new ErrorArchivo("Esa construcción ya no está. Recarga la pantalla.");
}

export interface Subida {
  id: string;
  ruta: string;
  /** Token de Storage para subir una sola vez a esa ruta. */
  token: string;
}

/**
 * Crea la fila del archivo y una subida firmada para que el navegador mande el archivo directo a Storage
 * (sin pasar por Nginx, que corta en 15 MB). Si la subida falla, el navegador llama a `cancelarSubida`.
 */
export async function prepararSubida(token: Token, entrada: EntradaArchivo): Promise<Subida> {
  await exigirObra(entrada.obra_id);
  const id = randomUUID();
  const ruta = `${token.empresa_id}/${id}/${nombreSeguro(entrada.nombre)}`;
  const supabase = await crearSupabase();
  const { error } = await supabase.from("archivo").insert({ id, empresa_id: token.empresa_id, ruta, subido_por: token.sub, ...entrada });
  if (error) fallar(error);
  const firmada = await supabase.storage.from(BUCKET).createSignedUploadUrl(ruta);
  if (firmada.error || !firmada.data) {
    await supabase.from("archivo").delete().eq("id", id);
    console.error("[archivos] no se pudo preparar la subida:", firmada.error?.message);
    throw new ErrorArchivo("No se pudo preparar la subida. Vuelve a intentar.");
  }
  return { id, ruta, token: firmada.data.token };
}

/** Borra la fila de una subida que no terminó. Solo la de quien la empezó. */
export async function cancelarSubida(token: Token, id: string): Promise<void> {
  const supabase = await crearSupabase();
  const { data } = await supabase.from("archivo").select("ruta").eq("id", id).eq("subido_por", token.sub).maybeSingle();
  if (!data) return;
  await supabase.storage.from(BUCKET).remove([data.ruta as string]);
  await supabase.from("archivo").delete().eq("id", id).eq("subido_por", token.sub);
}

/** Modo de ejemplo: el archivo llega entero en la acción y queda en memoria. */
export async function subirEjemplo(token: Token, entrada: EntradaArchivo, datos: Buffer): Promise<void> {
  await exigirObra(entrada.obra_id);
  memoriaArchivos.push({
    id: `arc-${randomUUID().slice(0, 8)}`,
    empresa_id: token.empresa_id,
    subido_por: token.sub,
    creado_en: new Date().toISOString(),
    compartido_con: [],
    ...entrada,
    peso: datos.length,
    datos,
  });
}

async function veTodoToken(token: Token) {
  return veTodo(token.rol, await administra(token));
}

/** Enlace de descarga que dura 5 minutos. Storage lo firma solo si la persona puede ver el archivo. */
export async function enlaceDescarga(token: Token, id: string): Promise<string> {
  if (id.startsWith("foto:")) return enlaceFoto(token, id.slice("foto:".length));
  if (modoEjemplo()) {
    const a = memoriaArchivos.find((x) => x.id === id);
    if (!a || !veArchivo(a, token.sub, token.empresa_id, await veTodoToken(token))) throw NO_ESTA();
    return `data:${a.tipo || "application/octet-stream"};base64,${a.datos.toString("base64")}`;
  }
  const supabase = await crearSupabase();
  const { data, error } = await supabase.from("archivo").select("ruta,nombre").eq("id", id).maybeSingle();
  if (error) fallar(error);
  if (!data) throw NO_ESTA();
  const firmada = await supabase.storage.from(BUCKET).createSignedUrl(data.ruta as string, 300, { download: data.nombre as string });
  if (firmada.error || !firmada.data) {
    console.error("[archivos] no se pudo firmar:", firmada.error?.message);
    throw new ErrorArchivo("No se pudo abrir el archivo. Puede que la subida no haya terminado.");
  }
  return firmada.data.signedUrl;
}

async function enlaceFoto(token: Token, hallazgoId: string): Promise<string> {
  const todo = await veTodoToken(token);
  if (modoEjemplo()) {
    const h = [...memoriaEjemplo().hallazgos.values()].find((x) => x.id === hallazgoId && x.empresa_id === token.empresa_id);
    if (!h?.foto_url || !(todo || h.reportado_por.id === token.sub)) throw NO_ESTA();
    return h.foto_url;
  }
  const supabase = await crearSupabase();
  const { data } = await supabase.from("hallazgo").select("foto_url,reportado_por").eq("id", hallazgoId).maybeSingle();
  const ruta = data?.foto_url as string | undefined;
  if (!ruta || !ruta.startsWith(`${token.empresa_id}/`) || !(todo || data!.reportado_por === token.sub)) throw NO_ESTA();
  const firmada = await supabase.storage.from(BUCKET_FOTOS()).createSignedUrl(ruta, 300);
  if (firmada.error || !firmada.data) throw new ErrorArchivo("No se pudo abrir la foto.");
  return firmada.data.signedUrl;
}

export async function editarArchivo(token: Token, id: string, datos: DatosArchivo): Promise<void> {
  await exigirObra(datos.obra_id);
  if (modoEjemplo()) {
    const a = memoriaArchivos.find((x) => x.id === id);
    if (!a || !editaArchivo(a, token.sub, token.empresa_id, await veTodoToken(token))) throw NO_ESTA();
    Object.assign(a, datos);
    return;
  }
  const { data, error } = await (await crearSupabase()).from("archivo").update(datos).eq("id", id).select("id");
  if (error) fallar(error);
  if (!data?.length) throw NO_ESTA();
}

/** Deja el archivo compartido con exactamente esas personas (agrega y quita lo que haga falta). */
export async function compartirArchivo(token: Token, id: string, personas: string[]): Promise<void> {
  const quiero = new Set(personas.filter((p) => p !== token.sub));
  if (modoEjemplo()) {
    const a = memoriaArchivos.find((x) => x.id === id);
    if (!a || !editaArchivo(a, token.sub, token.empresa_id, await veTodoToken(token))) throw NO_ESTA();
    const activos = new Set(equipoEjemplo().personas.filter((p) => p.activo).map((p) => p.id));
    if ([...quiero].some((p) => !activos.has(p))) throw new ErrorArchivo(explicarErrorArchivo("23503")!);
    a.compartido_con = [...quiero];
    return;
  }
  const supabase = await crearSupabase();
  const actual = await supabase.from("archivo_compartido").select("usuario_id").eq("archivo_id", id);
  if (actual.error) fallar(actual.error);
  const tiene = new Set((actual.data ?? []).map((c) => c.usuario_id as string));
  const quitar = [...tiene].filter((p) => !quiero.has(p));
  const agregar = [...quiero].filter((p) => !tiene.has(p));
  if (quitar.length) {
    const { error } = await supabase.from("archivo_compartido").delete().eq("archivo_id", id).in("usuario_id", quitar);
    if (error) fallar(error);
  }
  if (agregar.length) {
    const { error } = await supabase
      .from("archivo_compartido")
      .insert(agregar.map((usuario_id) => ({ archivo_id: id, empresa_id: token.empresa_id, usuario_id, compartido_por: token.sub })));
    if (error) fallar(error);
  }
}

/** Primero el archivo en Storage y después la fila: sin la fila, Storage ya no deja borrarlo. */
export async function borrarArchivo(token: Token, id: string): Promise<void> {
  if (modoEjemplo()) {
    const i = memoriaArchivos.findIndex((x) => x.id === id);
    if (i < 0 || !editaArchivo(memoriaArchivos[i]!, token.sub, token.empresa_id, await veTodoToken(token))) throw NO_ESTA();
    memoriaArchivos.splice(i, 1);
    return;
  }
  const supabase = await crearSupabase();
  const { data, error } = await supabase.from("archivo").select("ruta").eq("id", id).maybeSingle();
  if (error) fallar(error);
  if (!data) throw NO_ESTA();
  const quitado = await supabase.storage.from(BUCKET).remove([data.ruta as string]);
  if (quitado.error) {
    console.error("[archivos] no se pudo borrar de Storage:", quitado.error.message);
    throw new ErrorArchivo("No se pudo borrar el archivo. Vuelve a intentar.");
  }
  const borrado = await supabase.from("archivo").delete().eq("id", id).select("id");
  if (borrado.error) fallar(borrado.error);
  if (!borrado.data?.length) throw new ErrorArchivo("No tienes permiso para borrar este archivo.");
}
