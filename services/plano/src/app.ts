/**
 * API HTTP del bloque PLANO (Hono), según `API` de @trenoma/contracts.
 *
 *   GET  /salud                     → { ok: true }
 *   POST /api/plano                 → API.generarPlano: { obra_id, recintos: FilaRecinto[] } → Plano
 *   GET  /api/plano?obra_id=...     → API.verPlano: el último plano generado de esa obra
 *   PUT  /api/plano                 → API.guardarPlano (3.23): el plano editado en la app
 *   POST /api/plano/planilla        → (extra) multipart con `planilla` (xlsx/xls/ods/csv) y `obra_id`,
 *                                      opcionales `hoja` y `altura_piso` → { plano, recintos, avisos }.
 *                                      Si el archivo es un modelo IFC, lo lee como en /modelo.
 *   POST /api/plano/modelo          → (extra) multipart con `modelo` (.ifc o .ifczip, hasta 100 MB) y
 *                                      `obra_id` → { plano, recintos, avisos, resumen }
 *   /api/plano/cad                  → planos CAD (.dwg y .dxf) de la obra: ver src/cad/rutas.ts
 *   GET  /interno/plano?empresa_id=&obra_id= → solo entre servicios, con `Authorization: Bearer <AGENTE_INTERNO_SECRETO>`:
 *                                      el plano de una obra para que el agente lo dibuje y lo mande por WhatsApp.
 *                                      Nginx no publica /interno.
 *
 * Todas las rutas /api piden `Authorization: Bearer <token>`. `empresa_id` y `rol` salen solo
 * del token verificado. Los errores responden `ErrorApi`.
 */
import { API, type ErrorApi, INTERNO, Plano, type Rol, type Token, ubicarInstalaciones } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { generarPlano } from "./generador.ts";
import { ErrorModelo, esModeloIfc, leerIfc } from "./ifc.ts";
import { dibujosEnMemoria, type AlmacenDibujos } from "./cad/almacen.ts";
import { RUTA_CAD, rutasCad } from "./cad/rutas.ts";
import { planoDesdeModelo } from "./modelo.ts";
import { aFilasContrato, ErrorPlanilla, filasDesdeContrato, leerPlanilla } from "./planilla.ts";

export const LIMITE_BYTES = 5 * 1024 * 1024;
/** Los modelos IFC pesan bastante más que una planilla. */
export const LIMITE_MODELO_BYTES = 100 * 1024 * 1024;
const RUTA_MODELO = "/api/plano/modelo";

/** Lo que entrega `crearAutorizador` de @trenoma/login. En pruebas se reemplaza. */
export type Autorizar = (authorization: string | null | undefined, roles: readonly Rol[]) => Promise<Token>;

/**
 * Dónde se guarda el último plano de cada obra. Por ahora en memoria;
 * cuando DATOS tenga la tabla, se cambia por una que guarde en Supabase.
 */
export interface AlmacenPlanos {
  guardar(plano: Plano): Promise<void>;
  buscar(empresa_id: string, obra_id: string): Promise<Plano | null>;
}

export function almacenEnMemoria(): AlmacenPlanos {
  const planos = new Map<string, Plano>();
  const clave = (empresa: string, obra: string) => JSON.stringify([empresa, obra]);
  return {
    async guardar(plano) {
      planos.set(clave(plano.empresa_id, plano.obra_id), plano);
    },
    async buscar(empresa_id, obra_id) {
      return planos.get(clave(empresa_id, obra_id)) ?? null;
    },
  };
}

/**
 * Planos en carpeta (3.23): un JSON por obra en `<carpeta>/<empresa>/<obra>.json`, para que lo editado o
 * pasado desde un CAD no se pierda al reiniciar. Ids con caracteres seguros: nada sale de la carpeta.
 */
export function planosEnCarpeta(raiz: string): AlmacenPlanos {
  const seguro = /^[A-Za-z0-9_-]{1,100}$/;
  const ruta = (empresa: string, obra: string) => (seguro.test(empresa) && seguro.test(obra) ? join(raiz, empresa, `${obra}.json`) : null);
  return {
    async guardar(plano) {
      const r = ruta(plano.empresa_id, plano.obra_id);
      if (!r) throw new Error("Id de empresa u obra no válido para una carpeta.");
      await mkdir(join(raiz, plano.empresa_id), { recursive: true });
      // Escribe aparte y renombra: un corte a medio escribir no deja el plano dañado.
      await writeFile(`${r}.tmp`, JSON.stringify(plano));
      await rename(`${r}.tmp`, r);
    },
    async buscar(empresa_id, obra_id) {
      const r = ruta(empresa_id, obra_id);
      if (!r) return null;
      try {
        const p = Plano.safeParse(JSON.parse(await readFile(r, "utf8")));
        return p.success && p.data.empresa_id === empresa_id && p.data.obra_id === obra_id ? p.data : null;
      } catch {
        return null;
      }
    },
  };
}

export interface OpcionesApp {
  autorizar: Autorizar;
  almacen?: AlmacenPlanos;
  /** Planos CAD subidos. Por defecto en memoria. */
  dibujos?: AlmacenDibujos;
  /** `AGENTE_INTERNO_SECRETO`. Sin él no existe `/interno/plano`. */
  secreto?: string;
}

const EntradaInterna = z.object({ empresa_id: z.string().min(1).max(100), obra_id: z.string().min(1).max(100) });

/** El encabezado trae el secreto. Compara en tiempo constante. */
function traeSecreto(authorization: string | undefined, secreto: string): boolean {
  const [a, b] = [Buffer.from(authorization ?? ""), Buffer.from(`Bearer ${secreto}`)];
  return a.length === b.length && timingSafeEqual(a, b);
}

type Codigo = ErrorApi["error"]["codigo"];
const STATUS: Record<Codigo, 400 | 401 | 403 | 404 | 409 | 500> = {
  entrada_invalida: 400,
  sin_sesion: 401,
  sin_permiso: 403,
  no_existe: 404,
  estado_invalido: 409,
  agente_en_pausa: 409,
  interno: 500,
};

function fallar(c: Context, codigo: Codigo, mensaje: string, status: number = STATUS[codigo]) {
  const cuerpo: ErrorApi = { error: { codigo, mensaje } };
  return c.json(cuerpo, status as 400);
}

function mensajeZod(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join(".") || "cuerpo"}: ${i.message}`).join("; ");
}

function mensajePlanilla(e: ErrorPlanilla | ErrorModelo): string {
  return [e.message, ...e.detalles.slice(0, 20)].join(" ");
}

const EntradaPlanilla = z.strictObject({
  obra_id: z.string().min(1),
  hoja: z.string().min(1).optional(),
  altura_piso: z.coerce.number().positive().max(10).optional(),
});

const EntradaModelo = z.strictObject({ obra_id: z.string().min(1) });

export function crearApp({ autorizar, almacen = almacenEnMemoria(), dibujos = dibujosEnMemoria(), secreto }: OpcionesApp) {
  const app = new Hono();

  app.get("/salud", (c) => c.json({ ok: true, servicio: "plano" }));

  // Solo entre servicios: el agente pide el plano de una obra con los ids de su propio contexto, nunca del modelo.
  if (secreto) {
    app.get(INTERNO.plano, async (c) => {
      if (!traeSecreto(c.req.header("authorization"), secreto)) return fallar(c, "sin_sesion", "Falta la clave interna");
      const entrada = EntradaInterna.safeParse(c.req.query());
      if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));
      const plano = await almacen.buscar(entrada.data.empresa_id, entrada.data.obra_id);
      if (!plano) return fallar(c, "no_existe", "Esta obra todavía no tiene plano.");
      return c.json(plano);
    });
  }

  const limitePlanilla = bodyLimit({ maxSize: LIMITE_BYTES, onError: (c) => fallar(c, "entrada_invalida", "El archivo supera los 5 MB.", 413) });
  // El modelo IFC y el plano CAD tienen su propio tope.
  // El plano editado (3.23) puede traer miles de trazos de un CAD: mismo tope que Nginx.
  const limitePlano = bodyLimit({ maxSize: 15 * 1024 * 1024, onError: (c) => fallar(c, "entrada_invalida", "El plano supera los 15 MB.", 413) });
  app.use("/api/*", (c, next) =>
    c.req.path === RUTA_MODELO || (c.req.path === RUTA_CAD && c.req.method === "POST")
      ? next()
      : c.req.path === "/api/plano" && c.req.method === "PUT"
        ? limitePlano(c, next)
        : limitePlanilla(c, next),
  );
  app.use(
    RUTA_MODELO,
    bodyLimit({ maxSize: LIMITE_MODELO_BYTES, onError: (c) => fallar(c, "entrada_invalida", "El modelo supera los 100 MB. Sube un .ifczip o exporta solo arquitectura.", 413) }),
  );

  app.post("/api/plano", async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.generarPlano.roles);
    const entrada = API.generarPlano.entrada.safeParse(await c.req.json().catch(() => null));
    if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));
    // TODO DATOS: comprobar que obra_id sea de token.empresa_id; si no, responder no_existe.
    const { plano } = generarPlano(filasDesdeContrato(entrada.data.recintos), {
      empresa_id: token.empresa_id,
      obra_id: entrada.data.obra_id,
    });
    await almacen.guardar(plano);
    return c.json(plano);
  });

  app.get("/api/plano", async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.verPlano.roles);
    const entrada = API.verPlano.entrada.safeParse(c.req.query());
    if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));
    const plano = await almacen.buscar(token.empresa_id, entrada.data.obra_id);
    if (!plano) return fallar(c, "no_existe", "Esta obra todavía no tiene plano. Sube la planilla de recintos.");
    return c.json(plano);
  });

  app.put("/api/plano", async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.guardarPlano.roles);
    const entrada = API.guardarPlano.entrada.safeParse(await c.req.json().catch(() => null));
    if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));
    const p = entrada.data;
    // Solo se edita un plano que ya existe en la obra, siempre de la empresa del token.
    const previo = await almacen.buscar(token.empresa_id, p.obra_id);
    if (!previo) return fallar(c, "no_existe", "Esta obra todavía no tiene plano. Sube la planilla, un IFC o un plano CAD primero.");
    const niveles = new Set(p.niveles.map((n) => n.numero));
    const fuera = [...p.recintos.map((r) => r.nivel), ...p.capas.flatMap((k) => k.elementos.map((e) => e.nivel))].find((n) => !niveles.has(n));
    if (fuera !== undefined) return fallar(c, "entrada_invalida", `Hay piezas en el nivel ${fuera}, que no está en la lista de pisos.`);
    const codigos = new Set<string>();
    for (const r of p.recintos) {
      const k = `${r.nivel}|${r.codigo}`;
      if (codigos.has(k)) return fallar(c, "entrada_invalida", `El código ${r.codigo} está repetido en el mismo piso.`);
      codigos.add(k);
    }
    // 3.25: lo editado puede mover recintos o instalaciones; cada instalación vuelve a quedar en su recinto.
    const plano: Plano = ubicarInstalaciones({ ...p, id: crypto.randomUUID(), empresa_id: token.empresa_id, validado: false, creado_en: new Date().toISOString() });
    await almacen.guardar(plano);
    return c.json(plano);
  });

  app.post("/api/plano/planilla", async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.generarPlano.roles);
    if (!(c.req.header("content-type") ?? "").includes("multipart/form-data")) {
      return fallar(c, "entrada_invalida", "Envía la planilla como multipart/form-data en el campo planilla.");
    }
    const form = await c.req.formData();
    const archivo = form.get("planilla");
    if (!archivo || typeof archivo === "string") return fallar(c, "entrada_invalida", 'Falta el archivo en el campo "planilla".');
    const campos: Record<string, string> = {};
    for (const [k, v] of form.entries()) if (k !== "planilla" && typeof v === "string" && v.trim()) campos[k] = v.trim().replace(",", ".");
    const entrada = EntradaPlanilla.safeParse(campos);
    if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));

    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (esModeloIfc(bytes)) {
      const { plano, recintos, avisos } = planoDesdeModelo(await leerIfc(bytes), { empresa_id: token.empresa_id, obra_id: entrada.data.obra_id });
      await almacen.guardar(plano);
      return c.json({ plano, recintos, avisos });
    }
    const lectura = leerPlanilla(bytes, { hoja: entrada.data.hoja });
    const { plano, avisos } = generarPlano(lectura.filas, {
      empresa_id: token.empresa_id,
      obra_id: entrada.data.obra_id,
      altura_piso: entrada.data.altura_piso,
    });
    await almacen.guardar(plano);
    return c.json({ plano, recintos: aFilasContrato(lectura.filas), avisos: [...lectura.avisos, ...avisos] });
  });

  app.post(RUTA_MODELO, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.generarPlano.roles);
    if (!(c.req.header("content-type") ?? "").includes("multipart/form-data")) {
      return fallar(c, "entrada_invalida", "Envía el modelo como multipart/form-data en el campo modelo.");
    }
    const form = await c.req.formData();
    const archivo = form.get("modelo");
    if (!archivo || typeof archivo === "string") return fallar(c, "entrada_invalida", 'Falta el archivo en el campo "modelo".');
    const entrada = EntradaModelo.safeParse({ obra_id: String(form.get("obra_id") ?? "").trim() || undefined });
    if (!entrada.success) return fallar(c, "entrada_invalida", mensajeZod(entrada.error));
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    if (!esModeloIfc(bytes)) {
      return fallar(c, "entrada_invalida", "El archivo no es un modelo IFC (.ifc o .ifczip). Desde Revit o ArchiCAD, exporta a IFC; si tienes la planilla de recintos, súbela en su lugar.");
    }
    const resultado = planoDesdeModelo(await leerIfc(bytes), { empresa_id: token.empresa_id, obra_id: entrada.data.obra_id });
    await almacen.guardar(resultado.plano);
    return c.json(resultado);
  });

  rutasCad(app, { autorizar, dibujos, planos: almacen });

  app.onError((e, c) => {
    if (e instanceof ErrorSesion) return c.json(e.cuerpo, e.status);
    if (e instanceof ErrorPlanilla || e instanceof ErrorModelo) return fallar(c, "entrada_invalida", mensajePlanilla(e));
    console.error(e);
    return fallar(c, "interno", "Error interno del servicio de plano.");
  });

  return app;
}
