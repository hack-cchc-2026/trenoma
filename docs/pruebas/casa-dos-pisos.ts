/**
 * Prueba completa del agente con una casa real de 2 pisos (tarea 3.14 de AVANCE).
 *
 * La casa es el modelo IFC "AC20-FZK-Haus" del KIT (Instituto de Tecnología de Karlsruhe), un modelo
 * de referencia abierto. Sus 7 recintos (IfcSpace) se pasaron a `datos/planilla-casa-fzk.csv` con
 * `docs/pruebas/ifc-a-planilla.py`, y la obra con partidas y cuadrillas está en `datos/casa-fzk.sql`.
 *
 * Recorrido, con el código real de cada bloque:
 * 1. DATOS: base en memoria (PGlite) con migraciones, seed y `datos/casa-fzk.sql`.
 * 2. PLANO: la jefa sube la planilla de la casa y el plano sale con los pisos 1 y 2.
 * 3. AGENTE: dos reportes del capataz por el chat:
 *    - foto + frase de una filtración en el baño del piso 1 → Filtración en C1-BAN, sanitaria;
 *    - solo frase de un cable pelado en la galería del piso 2 → Cable expuesto en C2-GAL, eléctrica, rojo.
 * 4. AGENTE + WEB: el capataz no puede aprobar; la jefa aprueba el cable, sube la filtración a rojo
 *    y los ve con `pedirHallazgos`. La otra empresa no ve nada.
 * 5. WEB: cada hallazgo cae en su piso, dentro de su recinto, en 2D y 3D.
 *
 * Se simulan el modelo de IA (modelo de prueba que usa las herramientas reales) y Supabase Auth.
 *
 * Correr desde la raíz, después de `pnpm install`:
 *   node docs/pruebas/casa-dos-pisos.ts
 */
import { generateKeyPairSync, randomUUID, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Rol } from "../../packages/contracts/src/index.ts";
import { Hallazgo, Plano } from "../../packages/contracts/src/index.ts";
import { crearAutorizador } from "../../db/login/src/index.ts";
import { crearApp as crearAgente } from "../../services/agente/src/app.ts";
import { crearApp as crearPlano } from "../../services/plano/src/app.ts";
import { crearBase } from "../../services/agente/test/apoyo.ts";
import { fotosParaAgente } from "../../apps/web/src/lib/chat/fotos-agente.ts";
import { ErrorPlano, pedirHallazgos } from "../../apps/web/src/lib/plano/api.ts";
import { escenaDelNivel } from "../../apps/web/src/lib/plano/escena3d.ts";
import { hallazgosDelNivel, semaforoPorRecinto } from "../../apps/web/src/lib/plano/geometria.ts";

const raiz = new URL("../../", import.meta.url);
const archivo = (ruta: string) => readFileSync(new URL(ruta, raiz));

// ─── Datos ficticios (datos/seed.sql y datos/casa-fzk.sql) ──────────────────
const ANDES = "aaaaaaaa-0000-4000-8000-000000000001";
const CASA = "aaaaaaaa-0000-4000-8000-000000002002"; // Casa FZK
const BIOBIO = "bbbbbbbb-0000-4000-8000-000000000001";
type Persona = { sub: string; nombre: string; empresa_id: string; rol: Rol };
const PERSONAS = {
  capataz: { sub: "aaaaaaaa-0000-4000-8000-000000000102", nombre: "Pedro Soto", empresa_id: ANDES, rol: "capataz" },
  jefa: { sub: "aaaaaaaa-0000-4000-8000-000000000101", nombre: "Carla Muñoz", empresa_id: ANDES, rol: "jefa_obra" },
  jefaOtra: { sub: "bbbbbbbb-0000-4000-8000-000000000101", nombre: "Rosa Contreras", empresa_id: BIOBIO, rol: "jefa_obra" },
} satisfies Record<string, Persona>;

/** Lo que reporta el capataz y lo que debería quedar. */
type Reporte = {
  frase: string;
  foto: string | null;
  /** Lo que el modelo de prueba busca con las herramientas (lo que sacaría un modelo de la frase). */
  busca: { texto: string; nivel: number; especialidad: string; partida: RegExp };
  propone: { tipo: string; prioridad: "rojo" | "amarillo" | "verde"; solucion: string };
  espera: { recinto: string; nivel: number };
};
const REPORTES: Reporte[] = [
  {
    frase: "Está saliendo agua por debajo del lavamanos del baño del primer piso, el piso está mojado",
    foto: "docs/pruebas/foto-filtracion-d204.jpg",
    busca: { texto: "baño", nivel: 1, especialidad: "sanitaria", partida: /agua|alcantarillado/i },
    propone: { tipo: "Filtración", prioridad: "amarillo", solucion: "Cortar el agua del baño, revisar la unión del desagüe del lavamanos y sellar." },
    espera: { recinto: "C1-BAN", nivel: 1 },
  },
  {
    frase: "En la galería del segundo piso hay un cable pelado colgando del cielo, cerca de la escalera",
    foto: null,
    busca: { texto: "galería", nivel: 2, especialidad: "electrica", partida: /eléctrica/i },
    propone: { tipo: "Cable expuesto", prioridad: "rojo", solucion: "Cortar el circuito en el tablero, aislar el cable y canalizarlo hoy." },
    espera: { recinto: "C2-GAL", nivel: 2 },
  },
];

// ─── Resultado ──────────────────────────────────────────────────────────────
let fallas = 0;
function revisar(ok: unknown, texto: string, detalle?: unknown): asserts ok {
  console.log(`${ok ? "  ✓" : "  ✗"} ${texto}`);
  if (!ok) {
    fallas++;
    if (detalle !== undefined) console.log("    ", typeof detalle === "string" ? detalle : JSON.stringify(detalle, null, 2));
    throw new Error(`Falló: ${texto}`);
  }
}
const paso = (titulo: string) => console.log(`\n${titulo}`);

// ─── Supabase Auth simulado: claves ES256 y JWKS ────────────────────────────
const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

function firmador(privada: KeyObject) {
  /** Token con la forma del de Supabase: empresa, rol y nombre en app_metadata (como @trenoma/login). */
  return (persona: Persona, supabaseUrl: string) => {
    const ahora = Math.floor(Date.now() / 1000);
    const cuerpo = {
      iss: new URL("/auth/v1", supabaseUrl).href,
      aud: "authenticated",
      sub: persona.sub,
      exp: ahora + 600,
      iat: ahora,
      role: "authenticated",
      app_metadata: { empresa_id: persona.empresa_id, rol: persona.rol, nombre: persona.nombre },
    };
    const datos = `${b64({ alg: "ES256", typ: "JWT", kid: "prueba-moduar" })}.${b64(cuerpo)}`;
    const firma = sign("sha256", Buffer.from(datos), { key: privada, dsaEncoding: "ieee-p1363" }).toString("base64url");
    return `${datos}.${firma}`;
  };
}

async function servirJwks(jwk: Record<string, unknown>, puerto: number) {
  const servidor = createServer((req, res) => {
    if (req.url === "/auth/v1/.well-known/jwks.json") {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ keys: [jwk] }));
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((listo) => servidor.listen(puerto, "0.0.0.0", listo));
  const direccion = servidor.address();
  return { servidor, puerto: typeof direccion === "object" && direccion ? direccion.port : puerto };
}

// ─── Modelo de prueba ───────────────────────────────────────────────────────
/**
 * Hace lo que haría un modelo con visión: lee el mensaje, busca recinto, partida y cuadrilla con las
 * herramientas reales y propone con lo que ellas devolvieron. El reporte en curso dice qué buscar.
 */
function modeloDePrueba() {
  const estado = { reporte: REPORTES[0]!, foto: false, frase: "" };
  type Parte = { type: string; [k: string]: unknown };
  type Mensaje = { role: string; content: string | Parte[] };

  const resultados = (prompt: Mensaje[]) => {
    const r: Record<string, any> = {};
    for (const m of prompt) {
      if (m.role !== "tool" || typeof m.content === "string") continue;
      for (const p of m.content) {
        if (p.type !== "tool-result") continue;
        const salida = p.output as { type?: string; value?: unknown } | undefined;
        r[p.toolName as string] = salida && "value" in salida ? salida.value : salida;
      }
    }
    return r;
  };

  const decidir = (prompt: Mensaje[]) => {
    const { busca, propone } = estado.reporte;
    const r = resultados(prompt);
    if (r.proponer_hallazgo) {
      const h = r.proponer_hallazgo;
      return { texto: `Listo: dejé ${h.codigo} (${h.tipo}) en ${h.zona} como propuesta para la jefa de obra.` };
    }
    if (r.buscar_recintos && r.buscar_partidas && r.ver_cuadrillas) {
      const recinto = r.buscar_recintos.recintos?.[0];
      const partida = r.buscar_partidas.partidas?.find((p: { nombre: string }) => busca.partida.test(p.nombre));
      const cuadrilla = r.ver_cuadrillas.cuadrillas?.[0];
      const trabajador = cuadrilla?.trabajadores?.find((t: { disponible: boolean }) => t.disponible);
      return {
        herramientas: [
          {
            nombre: "proponer_hallazgo",
            entrada: {
              frase: estado.frase,
              foto: estado.foto ? 1 : null,
              tipo: propone.tipo,
              codigo_recinto: recinto?.codigo ?? null,
              codigo_partida: partida?.codigo ?? null,
              prioridad: propone.prioridad,
              solucion: propone.solucion,
              cuadrilla_id: cuadrilla?.id ?? null,
              trabajador_id: trabajador?.id ?? null,
            },
          },
        ],
      };
    }
    const ultimo = [...prompt].reverse().find((m) => m.role === "user");
    const partes = typeof ultimo?.content === "string" ? [{ type: "text", text: ultimo.content }] : (ultimo?.content ?? []);
    estado.foto = partes.some((p) => p.type === "file" && String(p.mediaType).startsWith("image/") && p.data);
    estado.frase = partes.filter((p) => p.type === "text" && !/^Foto \d+:$/.test(String(p.text))).map((p) => String(p.text)).join(" ");
    return {
      herramientas: [
        { nombre: "buscar_recintos", entrada: { texto: busca.texto, nivel: busca.nivel } },
        { nombre: "buscar_partidas", entrada: { texto: "", especialidad: busca.especialidad } },
        { nombre: "ver_cuadrillas", entrada: { especialidad: busca.especialidad } },
      ],
    };
  };

  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };
  let llamadas = 0;
  const modelo = {
    specificationVersion: "v4" as const,
    provider: "prueba",
    modelId: "modelo-de-prueba",
    supportedUrls: {},
    doGenerate: async () => {
      throw new Error("El agente usa stream");
    },
    doStream: async ({ prompt }: { prompt: Mensaje[] }) => {
      llamadas++;
      const d = decidir(prompt);
      const partes: unknown[] = d.texto
        ? [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: d.texto },
            { type: "text-end", id: "t" },
          ]
        : d.herramientas!.map((h, i) => ({ type: "tool-call", toolCallId: `${llamadas}-${i}`, toolName: h.nombre, input: JSON.stringify(h.entrada) }));
      partes.push({ type: "finish", finishReason: { unified: d.texto ? "stop" : "tool-calls", raw: undefined }, usage });
      return {
        stream: new ReadableStream({
          start(c) {
            for (const p of partes) c.enqueue(p);
            c.close();
          },
        }),
      };
    },
  };
  return { modelo, estado };
}

// ─── Llamadas a los servicios ───────────────────────────────────────────────
type App = { request: (url: string, init?: RequestInit) => Response | Promise<Response> };

/** Sirve una app de Hono por HTTP en un puerto libre, para llamarla como lo hace la app web. */
async function servirApp(app: App) {
  const servidor = createServer(async (req, res) => {
    const trozos: Buffer[] = [];
    for await (const t of req) trozos.push(t as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const r = await app.request(`http://servicio${req.url}`, { method: req.method, headers, body: trozos.length ? Buffer.concat(trozos) : undefined });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    if (r.body) for await (const t of r.body) res.write(t);
    res.end();
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  const { port } = servidor.address() as { port: number };
  return { servidor, url: `http://127.0.0.1:${port}` };
}

/** Lee el stream de useChat (SSE del AI SDK) como una lista de partes. */
function leerStream(texto: string): Record<string, any>[] {
  return texto
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)));
}

function dentro(p: { x: number; y: number }, poligono: { x: number; y: number }[]): boolean {
  let adentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i]!;
    const b = poligono[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro;
  }
  return adentro;
}

// ─── La prueba ──────────────────────────────────────────────────────────────
async function main() {
  const privada = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
  const { x, y, crv, kty } = privada.export({ format: "jwk" });
  const firmar = firmador(privada);
  const jwks = await servirJwks({ kty, crv, x, y, kid: "prueba-moduar", alg: "ES256", use: "sig" }, 0);
  const supabase = `http://127.0.0.1:${jwks.puerto}`;
  const token = (p: Persona) => firmar(p, supabase);
  const autorizar = crearAutorizador(supabase);

  const pg = await crearBase();
  const { base } = pg;
  const plano = crearPlano({ autorizar });
  const { modelo, estado } = modeloDePrueba();
  const agente = await servirApp(crearAgente({ base, modelo: modelo as never, autorizar }));

  try {
    paso("1. La casa en la base");
    await pg.pg.exec(archivo("datos/casa-fzk.sql").toString());
    const recintosBase = await base.comoUsuario(PERSONAS.jefa, (consultar) =>
      consultar<{ codigo: string; nivel: number }>("select codigo, nivel from public.recinto where obra_id = $1 order by nivel, codigo", [CASA]),
    );
    revisar(recintosBase.length === 7, `Casa FZK tiene ${recintosBase.length} recintos: ${recintosBase.map((r) => r.codigo).join(", ")}`);
    const otraEmpresa = await base.comoUsuario(PERSONAS.jefaOtra, (consultar) => consultar("select id from public.recinto where obra_id = $1", [CASA]));
    revisar(otraEmpresa.length === 0, "Biobío Norte no ve los recintos de la casa");

    paso("2. Plano de la casa desde la planilla");
    const form = new FormData();
    form.append("planilla", new Blob([archivo("datos/planilla-casa-fzk.csv")], { type: "text/csv" }), "planilla-casa-fzk.csv");
    form.append("obra_id", CASA);
    const subida = await plano.request("http://servicio/api/plano/planilla", { method: "POST", headers: { authorization: `Bearer ${token(PERSONAS.jefa)}` }, body: form });
    revisar(subida.ok, `la jefa sube la planilla (${subida.status})`, await subida.clone().text());
    const vista = await plano.request(`http://servicio/api/plano?obra_id=${CASA}`, { headers: { authorization: `Bearer ${token(PERSONAS.capataz)}` } });
    const elPlano = Plano.parse(await vista.json());
    const pisos = elPlano.niveles.map((n) => n.numero);
    revisar(pisos.join() === "1,2", `el plano tiene 2 pisos (${pisos.join(" y ")}) y ${elPlano.recintos.length} recintos`);
    const faltan = recintosBase.filter((r) => !elPlano.recintos.some((p) => p.codigo === r.codigo && p.nivel === r.nivel));
    revisar(faltan.length === 0, "los recintos de la base y del plano calzan en código y piso", faltan);

    const propuestos: Hallazgo[] = [];
    for (const [i, reporte] of REPORTES.entries()) {
      paso(`3.${i + 1}. El capataz reporta: «${reporte.frase}»${reporte.foto ? " (con foto)" : " (sin foto)"}`);
      estado.reporte = reporte;
      const fotoApp = `/reportar/foto/${randomUUID()}`;
      const fotoId = reporte.foto ? `${ANDES}/${CASA}/${randomUUID()}.jpg` : undefined;
      const mensaje = {
        id: randomUUID(),
        role: "user",
        metadata: fotoId ? { foto_id: fotoId } : {},
        parts: [...(reporte.foto ? [{ type: "file", mediaType: "image/jpeg", url: fotoApp, filename: "foto.jpg" }] : []), { type: "text", text: reporte.frase }],
      };
      const foto = reporte.foto ? archivo(reporte.foto) : null;
      const [paraAgente] = (await fotosParaAgente([mensaje], async (url) =>
        foto && url === fotoApp ? { tipo: "image/jpeg", datos: foto.buffer.slice(foto.byteOffset, foto.byteOffset + foto.byteLength) } : null,
      )) as (typeof mensaje)[];

      const respuesta = await fetch(`${agente.url}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token(PERSONAS.capataz)}` },
        body: JSON.stringify({ obra_id: CASA, messages: [paraAgente] }),
      });
      const crudo = await respuesta.text();
      revisar(respuesta.ok, `POST /api/chat responde ${respuesta.status}`, crudo.slice(0, 500));
      const partes = leerStream(crudo);
      revisar(estado.foto === Boolean(reporte.foto), reporte.foto ? "el modelo recibió la foto" : "el modelo recibió solo texto");
      const errores = partes.filter((p) => p.type === "error" || p.type === "tool-output-error");
      revisar(errores.length === 0, "ninguna herramienta falló", errores);
      const h = Hallazgo.parse(partes.find((p) => p.type === "data-hallazgo")?.data);
      revisar(
        h.estado === "propuesto" && h.tipo === reporte.propone.tipo && h.zona?.codigo === reporte.espera.recinto && h.zona.nivel === reporte.espera.nivel,
        `${h.codigo}: ${h.tipo} en ${h.zona?.nombre} (piso ${h.zona?.nivel}), prioridad ${h.prioridad}`,
        h,
      );
      revisar(h.prioridad === reporte.propone.prioridad && h.partida !== null && h.asignacion_propuesta?.trabajador != null,
        `partida ${h.partida?.codigo} · ${h.partida?.nombre}; propone a ${h.asignacion_propuesta?.trabajador?.nombre} (${h.asignacion_propuesta?.cuadrilla.nombre})`, h);
      const [fila] = await base.comoUsuario(PERSONAS.jefa, (consultar) => consultar<{ foto_url: string | null }>("select foto_url from public.hallazgo where id = $1", [h.id]));
      revisar((fila?.foto_url ?? undefined) === fotoId, reporte.foto ? "la ruta de la foto quedó guardada" : "queda sin foto", fila);
      console.log(`    El chat responde: «${partes.filter((p) => p.type === "text-delta").map((p) => p.delta).join("")}»`);
      propuestos.push(h);
    }

    paso("4. La jefa de obra revisa, aprueba y cambia");
    const decidir = (h: Hallazgo, quien: Persona, cuerpo: unknown) =>
      fetch(`${agente.url}/api/hallazgos/${h.id}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token(quien)}` },
        body: JSON.stringify(cuerpo),
      });
    const [filtracion, cable] = propuestos as [Hallazgo, Hallazgo];
    const intento = await decidir(cable, PERSONAS.capataz, { accion: "aprobar" });
    revisar(!intento.ok, `el capataz no puede aprobar (${intento.status})`);
    const aprobado = await decidir(cable, PERSONAS.jefa, { accion: "aprobar" });
    const cableAprobado = Hallazgo.parse(await aprobado.json());
    revisar(cableAprobado.estado === "aprobado" && cableAprobado.aprobado_por?.id === PERSONAS.jefa.sub, `aprueba ${cable.codigo} tal cual (${cableAprobado.estado}, ${cableAprobado.prioridad})`, cableAprobado);
    const cambiado = await decidir(filtracion, PERSONAS.jefa, { accion: "cambiar", prioridad: "rojo", motivo: "Moja el piso y alguien se puede resbalar" });
    const filtracionCambiada = Hallazgo.parse(await cambiado.json());
    revisar(filtracionCambiada.estado === "modificado" && filtracionCambiada.prioridad === "rojo", `cambia ${filtracion.codigo} a rojo (${filtracionCambiada.estado})`, filtracionCambiada);

    const hallazgos = await pedirHallazgos({ obraId: CASA, token: token(PERSONAS.jefa), base: agente.url });
    revisar(propuestos.every((p) => hallazgos.some((h) => h.id === p.id)), `GET /api/hallazgos trae los ${hallazgos.length} hallazgos de la casa`);
    const otra = await pedirHallazgos({ obraId: CASA, token: token(PERSONAS.jefaOtra), base: agente.url }).then((l) => l, (e: unknown) => e);
    revisar(otra instanceof ErrorPlano && otra.codigo === "no_existe", "la otra empresa no ve la casa", String(otra));

    paso("5. Cada hallazgo en su piso del plano, en 2D y 3D");
    const capas = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };
    for (const h of [filtracionCambiada, cableAprobado]) {
      const nivel = h.zona!.nivel;
      const { marcadores } = hallazgosDelNivel(elPlano, hallazgos, nivel);
      const marcador = marcadores.find((m) => m.hallazgo.id === h.id);
      revisar(marcador && marcador.recinto.codigo === h.zona!.codigo && dentro(marcador.punto, marcador.recinto.poligono), `${h.codigo} cae dentro de ${h.zona!.nombre} en el piso ${nivel}`);
      const otroPiso = hallazgosDelNivel(elPlano, hallazgos, nivel === 1 ? 2 : 1).marcadores;
      revisar(!otroPiso.some((m) => m.hallazgo.id === h.id), `y no aparece en el piso ${nivel === 1 ? 2 : 1}`);
      const semaforo = semaforoPorRecinto(marcadores);
      const escena = escenaDelNivel(elPlano, nivel, capas, marcadores, semaforo);
      revisar(escena.zonas.find((z) => z.recinto.id === marcador.recinto.id)?.prioridad === h.prioridad, `el recinto se pinta ${h.prioridad} en 3D`);
    }

    console.log(`\nListo: la casa de 2 pisos funciona de punta a punta (${propuestos.map((h) => `${h.codigo} en ${h.zona!.codigo}`).join(", ")}).`);
  } finally {
    jwks.servidor.close();
    agente.servidor.close();
    await pg.pg.close();
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    if (!fallas) console.error(e);
    console.log(`\nLa prueba falló${fallas ? "" : " antes de terminar"}.`);
    process.exit(1);
  },
);
