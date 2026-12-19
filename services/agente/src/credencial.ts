import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { PASO_QR_MS, type Credencial, type CredencialActivada, type CredencialNueva, type EntradaEscaneo, type Listo, type ResultadoEscaneo, type Token } from "@trenoma/contracts";
import type { Base } from "./base.ts";
import { ErrorAgente } from "./errores.ts";
import { marcar } from "./vivo/encargos.ts";
import type { Motor } from "./vivo/motor.ts";

/** Credencial del trabajador en la app de teléfono (3.29). Cómo funciona: `credencial.ts` de los contratos. */

// Sin I, L, O ni U: no se confunden al dictarlo. 10 letras son 50 bits, y el código vence y sirve una vez.
const LETRAS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LARGO = 10;
const DURA = "48 hours";
/**
 * Cuántos QR atrás y adelante se aceptan: el que se ve, el que acaba de cambiar y un reloj algo adelantado.
 * La app ya corrige su reloj con `Credencial.ahora`, así que una captura sirve como mucho 60 s.
 */
const ATRAS = 1;
const ADELANTE = 1;

/**
 * Último QR aceptado de cada credencial, para que la misma captura no sirva dos veces (por ejemplo, para marcar la
 * llegada y después la salida). Vive en memoria: alcanza porque un QR vence en 60 s. Una segunda lectura del mismo
 * QR para lo mismo, en la misma obra, se acepta: la cámara suele leer dos veces y no marca nada nuevo.
 */
const usados = new Map<string, { paso: number; presente: boolean; obra_id: string }>();
const QR_USADO = "Este QR ya se usó. Pídele que muestre el que tiene ahora en la app";

const huella = (texto: string) => createHash("sha256").update(texto).digest("hex");
const huellaLlave = (llave: string) => huella(`moduar-llave:${llave}`);
export const claveDe = (llave: string) => huella(`moduar-qr:${llave}`);
export const firmar = (clave: string, id: string, paso: number) => createHmac("sha256", clave).update(`${id}.${paso}`).digest("base64url").slice(0, 22);
export const crearQR = (llave: string, id: string, ms: number) => {
  const paso = Math.floor(ms / PASO_QR_MS);
  return `MODUAR1.${id}.${paso}.${firmar(claveDe(llave), id, paso)}`;
};

const limpiar = (codigo: string) => codigo.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");

const QR_MALO = "Este QR no es una credencial de MODUAR";

/** Reemplaza la credencial que hubiera: el celular anterior deja de servir. */
export async function crearCredencial(base: Base, token: Token, trabajador_id: string): Promise<CredencialNueva> {
  const codigo = Array.from({ length: LARGO }, () => LETRAS[randomInt(LETRAS.length)]).join("");
  const [fila] = await base.comoUsuario(token, async (q) => {
    const [t] = await q("select 1 from public.trabajador where empresa_id = $1 and id = $2", [token.empresa_id, trabajador_id]);
    if (!t) throw new ErrorAgente("no_existe", "Esa persona no está en la plantilla");
    await q("delete from public.credencial where empresa_id = $1 and trabajador_id = $2", [token.empresa_id, trabajador_id]);
    return q<{ vence_en: string }>(
      `insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por)
       values ($1, $2, $3, now() + interval '${DURA}', $4) returning to_json(codigo_vence) as vence_en`,
      [token.empresa_id, trabajador_id, huella(codigo), token.sub],
    );
  });
  return { codigo: `${codigo.slice(0, 5)}-${codigo.slice(5)}`, vence_en: fila!.vence_en };
}

export async function anularCredencial(base: Base, token: Token, trabajador_id: string): Promise<Listo> {
  await base.comoUsuario(token, (q) => q("delete from public.credencial where empresa_id = $1 and trabajador_id = $2", [token.empresa_id, trabajador_id]));
  return { ok: true };
}

const leer = (base: Base, empresa_id: string, id: string): Promise<Credencial> =>
  base.comoAgente(empresa_id, async (q) => {
    const [fila] = await q<{ dato: Credencial }>(
      `select json_build_object(
                'id', $2::text, 'trabajador', json_build_object('id', t.id, 'nombre', t.nombre), 'cargo', t.cargo,
                'cuadrilla', c.nombre, 'especialidad', c.especialidad, 'obra', o.nombre, 'empresa', e.nombre,
                'llego_en', (select a.entrada from public.en_obra a where a.trabajador_id = t.id),
                'asistencia', coalesce((select json_agg(json_build_object('entrada', x.entrada, 'salida', x.salida) order by x.entrada desc)
                                        from (select a.entrada, a.salida from public.asistencia a
                                              where a.empresa_id = t.empresa_id and a.trabajador_id = t.id order by a.entrada desc limit 7) x), '[]'::json),
                'ahora', now()) as dato
       from public.trabajador t
       join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
       join public.obra o on o.id = c.obra_id and o.empresa_id = c.empresa_id
       join public.empresa e on e.id = t.empresa_id
       where t.empresa_id = $1 and t.id = app.credencial_trabajador($2)`,
      [empresa_id, id],
    );
    if (!fila) throw new ErrorAgente("sin_sesion", "Tu credencial ya no sirve. Pide un código nuevo en la obra");
    return fila.dato;
  });

export async function activarCredencial(base: Base, codigo: string): Promise<CredencialActivada> {
  const llave = randomBytes(32).toString("base64url");
  const [fila] = await base.comoAgente(null, (q) =>
    q<{ credencial_id: string; empresa_id: string }>("select * from app.credencial_activar($1, $2, $3)", [huella(limpiar(codigo)), huellaLlave(llave), claveDe(llave)]),
  );
  if (!fila) throw new ErrorAgente("no_existe", "Ese código no sirve o ya se usó. Pide uno nuevo en la obra");
  return { llave, credencial: await leer(base, fila.empresa_id, fila.credencial_id) };
}

/** `authorization` trae la llave del celular, no una sesión de Supabase. */
export async function verCredencial(base: Base, authorization: string | undefined): Promise<Credencial> {
  const llave = /^Bearer ([\w-]{43})$/.exec(authorization ?? "")?.[1];
  const [fila] = llave ? await base.comoAgente(null, (q) => q<{ credencial_id: string; empresa_id: string }>("select * from app.credencial_de($1)", [huellaLlave(llave)])) : [];
  if (!fila) throw new ErrorAgente("sin_sesion", "Tu credencial ya no sirve. Pide un código nuevo en la obra");
  return leer(base, fila.empresa_id, fila.credencial_id);
}

/** Revisa la firma y la hora del QR, y marca con los permisos de quien escanea. */
export async function escanearCredencial(motor: Motor, base: Base, token: Token, { obra_id, qr, presente }: EntradaEscaneo, ahora = Date.now()): Promise<ResultadoEscaneo> {
  const [, id, pasoTexto, firma] = /^MODUAR1\.([\w-]{1,64})\.(\d{1,12})\.([\w-]{22})$/.exec(qr) ?? [];
  if (!id || !pasoTexto || !firma) throw new ErrorAgente("entrada_invalida", QR_MALO);

  const [credencial] = await base.comoAgente(token.empresa_id, (q) => q<{ trabajador_id: string; clave: string }>("select * from app.credencial_clave($1)", [id]));
  if (!credencial) throw new ErrorAgente("no_existe", "Esta credencial se anuló o es de otra empresa");
  const paso = Number(pasoTexto);
  if (!timingSafeEqual(Buffer.from(firmar(credencial.clave, id, paso)), Buffer.from(firma))) throw new ErrorAgente("entrada_invalida", QR_MALO);
  const atraso = Math.floor(ahora / PASO_QR_MS) - paso;
  if (atraso > ATRAS || atraso < -ADELANTE) throw new ErrorAgente("estado_invalido", "Este QR ya venció. Pídele que abra su credencial en la app");

  const previo = usados.get(id);
  if (previo && (paso < previo.paso || (paso === previo.paso && (previo.presente !== presente || previo.obra_id !== obra_id)))) {
    throw new ErrorAgente("estado_invalido", QR_USADO);
  }
  // Se reserva antes de marcar, sin esperas entre medio: dos lecturas a la vez de la misma captura no pasan las dos.
  const nuevo = { paso, presente, obra_id };
  usados.set(id, nuevo);
  for (const [otro, u] of usados) if (u.paso < paso - ATRAS - ADELANTE) usados.delete(otro);

  try {
    const { trabajador, cuadrilla, cambio, cuando } = await marcar(motor, base, token, { obra_id, trabajador_id: credencial.trabajador_id, presente }, "con su credencial");
    return { trabajador, cuadrilla, presente, ya_estaba: !cambio, cuando };
  } catch (e) {
    // No se marcó: el QR sigue sirviendo.
    if (usados.get(id) === nuevo) {
      if (previo) usados.set(id, previo);
      else usados.delete(id);
    }
    throw e;
  }
}
