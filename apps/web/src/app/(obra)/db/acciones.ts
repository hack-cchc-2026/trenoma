"use server";

import { revalidatePath } from "next/cache";
import { DatosArchivo, EntradaArchivo } from "@/lib/archivos/reglas";
import {
  borrarArchivo,
  cancelarSubida,
  compartirArchivo,
  editarArchivo,
  enlaceDescarga,
  ErrorArchivo,
  prepararSubida,
  subirEjemplo,
  type Subida,
} from "@/lib/archivos/servidor";
import { modoEjemplo } from "@/lib/entorno";
import { obtenerSesion } from "@/lib/sesion";

export type Resultado = { ok: boolean; mensaje: string };

const SIN_SESION: Resultado = { ok: false, mensaje: "Tu sesión venció. Vuelve a entrar." };
const primerError = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Revisa los datos.";

function falla(e: unknown): Resultado {
  if (e instanceof ErrorArchivo) return { ok: false, mensaje: e.message };
  console.error("[archivos] error inesperado:", e);
  return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentar." };
}

/** Todos los roles suben. La base deja la fila a nombre de quien sube y en su empresa. */
export async function empezarSubida(datos: unknown): Promise<Resultado & { subida?: Subida }> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  const entrada = EntradaArchivo.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  try {
    return { ok: true, mensaje: "", subida: await prepararSubida(token, entrada.data) };
  } catch (e) {
    return falla(e);
  }
}

export async function terminarSubida(nombre: string): Promise<Resultado> {
  revalidatePath("/db");
  return { ok: true, mensaje: `Subiste ${nombre}.` };
}

export async function anularSubida(id: string): Promise<void> {
  const token = await obtenerSesion();
  if (token) await cancelarSubida(token, id).catch((e) => console.error("[archivos] no se pudo anular la subida:", e));
}

/** Modo de ejemplo: el archivo viene en el formulario (las acciones aceptan hasta 1 MB). */
export async function subirArchivoEjemplo(formulario: FormData): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  if (!modoEjemplo()) return { ok: false, mensaje: "Esta subida es solo para el modo de ejemplo." };
  const archivo = formulario.get("archivo");
  if (!(archivo instanceof File)) return { ok: false, mensaje: "Elige un archivo." };
  const entrada = EntradaArchivo.safeParse(JSON.parse(String(formulario.get("datos") ?? "{}")));
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  try {
    await subirEjemplo(token, entrada.data, Buffer.from(await archivo.arrayBuffer()));
    revalidatePath("/db");
    return { ok: true, mensaje: `Subiste ${entrada.data.nombre}.` };
  } catch (e) {
    return falla(e);
  }
}

export async function abrirArchivo(id: string): Promise<Resultado & { enlace?: string }> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  try {
    return { ok: true, mensaje: "", enlace: await enlaceDescarga(token, id) };
  } catch (e) {
    return falla(e);
  }
}

export async function guardarArchivo(id: string, datos: unknown): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  const entrada = DatosArchivo.safeParse(datos);
  if (!entrada.success) return { ok: false, mensaje: primerError(entrada.error) };
  try {
    await editarArchivo(token, id, entrada.data);
    revalidatePath("/db");
    return { ok: true, mensaje: `Guardaste ${entrada.data.nombre}.` };
  } catch (e) {
    return falla(e);
  }
}

export async function compartir(id: string, personas: unknown): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  if (!Array.isArray(personas) || personas.some((p) => typeof p !== "string")) return { ok: false, mensaje: "Elige a quién compartirlo." };
  try {
    await compartirArchivo(token, id, personas as string[]);
    revalidatePath("/db");
    const n = new Set(personas).size;
    return { ok: true, mensaje: n === 0 ? "Ya no está compartido con nadie." : n === 1 ? "Quedó compartido con 1 persona." : `Quedó compartido con ${n} personas.` };
  } catch (e) {
    return falla(e);
  }
}

export async function borrar(id: string): Promise<Resultado> {
  const token = await obtenerSesion();
  if (!token) return SIN_SESION;
  try {
    await borrarArchivo(token, id);
    revalidatePath("/db");
    return { ok: true, mensaje: "Borraste el archivo." };
  } catch (e) {
    return falla(e);
  }
}
