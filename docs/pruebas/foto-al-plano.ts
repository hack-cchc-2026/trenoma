/**
 * Prueba de punta a punta (tarea 1.8 de AVANCE): una foto con una frase entra por el chat, el agente
 * la clasifica y guarda el hallazgo, y el hallazgo cae en la capa de hallazgos del plano, en su recinto.
 *
 * Usa el código real de cada bloque, con los datos ficticios de `datos/`:
 * - PLANO: el plano de Los Aromos sale de `datos/planilla-los-aromos.csv` (POST /api/plano/planilla).
 * - WEB: el mensaje tiene la forma que arma /reportar, y la foto se cambia por `data:` con `fotosParaAgente`.
 * - AGENTE: POST /api/chat con el token del capataz, herramientas y base reales.
 * - DATOS: esquema, reglas RLS y seed reales.
 * - AGENTE + WEB: `GET /api/hallazgos` del agente, pedido con `pedirHallazgos` del visor.
 * - WEB: `hallazgosDelNivel`, `semaforoPorRecinto` y `escenaDelNivel` ubican el hallazgo en el 2D y el 3D.
 *
 * Lo que se simula: el modelo de IA (modelo de prueba, como en las pruebas del agente, mientras 0.2
 * no tenga llaves) y Supabase Auth (claves de firma locales; los servicios las piden con el mismo
 * `crearAutorizador` de @trenoma/login).
 *
 * Correr desde la raíz, después de `pnpm install`:
 *   node docs/pruebas/foto-al-plano.ts                 # base en memoria (PGlite), sin Docker
 * Con la base y el plano del docker compose, ver docs/pruebas/README.md.
 */
import { generateKeyPairSync, createPrivateKey, randomUUID, sign, type KeyObject } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Rol } from "../../packages/contracts/src/index.ts";
import { Hallazgo, Plano } from "../../packages/contracts/src/index.ts";
import { crearAutorizador } from "../../db/login/src/index.ts";
import { crearApp as crearAgente } from "../../services/agente/src/app.ts";
import { conectar, type Base } from "../../services/agente/src/base.ts";
import { crearApp as crearPlano } from "../../services/plano/src/app.ts";
import { fotosParaAgente } from "../../apps/web/src/lib/chat/fotos-agente.ts";
import { ErrorPlano, pedirHallazgos } from "../../apps/web/src/lib/plano/api.ts";
import { escenaDelNivel } from "../../apps/web/src/lib/plano/escena3d.ts";
import { hallazgosDelNivel, semaforoPorRecinto } from "../../apps/web/src/lib/plano/geometria.ts";

const raiz = new URL("../../", import.meta.url);
const archivo = (ruta: string) => readFileSync(new URL(ruta, raiz));

// ─── Datos ficticios del seed (datos/seed.sql) ──────────────────────────────
const ANDES = "aaaaaaaa-0000-4000-8000-000000000001";
const OBRA = "aaaaaaaa-0000-4000-8000-000000000002"; // Edificio Los Aromos
const BIOBIO = "bbbbbbbb-0000-4000-8000-000000000001";
const PERSONAS = {
  capataz: { sub: "aaaaaaaa-0000-4000-8000-000000000102", nombre: "Pedro Soto", empresa_id: ANDES, rol: "capataz" },
  jefa: { sub: "aaaaaaaa-0000-4000-8000-000000000101", nombre: "Carla Muñoz", empresa_id: ANDES, rol: "jefa_obra" },
  jefaOtra: { sub: "bbbbbbbb-0000-4000-8000-000000000101", nombre: "Jefa Biobío", empresa_id: BIOBIO, rol: "jefa_obra" },
} satisfies Record<string, { sub: string; nombre: string; empresa_id: string; rol: Rol }>;

const FRASE = "Hay agua bajando por el muro del baño del D-204, viene del cielo";
const RECINTO_ESPERADO = "D-204-B";
const TIPO_ESPERADO = "Filtración";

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
/** La clave queda en un archivo temporal para que un plano en Docker que ya la guardó siga validando. */
function clave(): { privada: KeyObject; jwk: Record<string, unknown> } {
  const ruta = join(tmpdir(), "moduar-prueba-clave.json");
  let pem: string;
  if (existsSync(ruta)) pem = JSON.parse(readFileSync(ruta, "utf8")).pem;
  else {
    pem = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    writeFileSync(ruta, JSON.stringify({ pem }), { mode: 0o600 });
  }
  const privada = createPrivateKey(pem);
  const { x, y, crv, kty } = privada.export({ format: "jwk" });
  return { privada, jwk: { kty, crv, x, y, kid: "prueba-moduar", alg: "ES256", use: "sig" } };
}

const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

function firmador(privada: KeyObject) {
  /** Token con la forma del de Supabase: empresa, rol y nombre en app_metadata (como @trenoma/login). */
  return (persona: (typeof PERSONAS)[keyof typeof PERSONAS], supabaseUrl: string) => {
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
 * Hace lo que haría un modelo con visión: revisa que le llegó la foto, busca el recinto, la partida y
 * la cuadrilla con las herramientas, y propone el hallazgo con lo que ellas devolvieron.
 * No reemplaza medir la clasificación real (`pnpm --filter @trenoma/agente evaluar`, con llaves).
 */
function modeloDePrueba() {
  const visto = { foto: false, frase: "" };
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
    const r = resultados(prompt);
    if (r.proponer_hallazgo) {
      const h = r.proponer_hallazgo;
      return { texto: `Listo: dejé ${h.codigo} (${h.tipo}) en ${h.zona} como propuesta para la jefa de obra.` };
    }
    if (r.buscar_recintos && r.buscar_partidas && r.ver_cuadrillas) {
      const recinto = r.buscar_recintos.recintos?.[0];
      const partida = r.buscar_partidas.partidas?.find((p: { nombre: string }) => /impermeabiliz/i.test(p.nombre)) ?? r.buscar_partidas.partidas?.[0];
      const cuadrilla = r.ver_cuadrillas.cuadrillas?.[0];
      const trabajador = cuadrilla?.trabajadores?.find((t: { disponible: boolean }) => t.disponible);
      return {
        herramientas: [
          {
            nombre: "proponer_hallazgo",
            entrada: {
              frase: visto.frase,
              foto: visto.foto ? 1 : null,
              tipo: /agua|gote|humedad|filtra/i.test(visto.frase) ? "Filtración" : "Otro",
              codigo_recinto: recinto?.codigo ?? null,
              codigo_partida: partida?.codigo ?? null,
              prioridad: "amarillo",
              solucion: "Revisar la impermeabilización del baño del piso de arriba y la red de agua; secar y sellar.",
              cuadrilla_id: cuadrilla?.id ?? null,
              trabajador_id: trabajador?.id ?? null,
            },
          },
        ],
      };
    }
    // Primer paso: leer el mensaje del usuario.
    const ultimo = [...prompt].reverse().find((m) => m.role === "user");
    const partes = typeof ultimo?.content === "string" ? [{ type: "text", text: ultimo.content }] : (ultimo?.content ?? []);
    visto.foto = partes.some((p) => p.type === "file" && String(p.mediaType).startsWith("image/") && p.data);
    visto.frase = partes.filter((p) => p.type === "text" && !/^Foto \d+:$/.test(String(p.text))).map((p) => String(p.text)).join(" ");
    const depto = /D-\d{3}/i.exec(visto.frase)?.[0] ?? "";
    const lugar = /baño/i.test(visto.frase) ? "baño" : "";
    return {
      herramientas: [
        { nombre: "buscar_recintos", entrada: { texto: `${depto} ${lugar}`.trim(), nivel: null } },
        { nombre: "buscar_partidas", entrada: { texto: "", especialidad: "sanitaria" } },
        { nombre: "ver_cuadrillas", entrada: { especialidad: "sanitaria" } },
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
  return { modelo, visto };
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
/** En proceso (app de Hono) o por HTTP si hay URL (por ejemplo el plano del docker compose). */
const llamar = (destino: App | string, ruta: string, init?: RequestInit) =>
  typeof destino === "string" ? fetch(`${destino.replace(/\/$/, "")}${ruta}`, init) : destino.request(`http://servicio${ruta}`, init);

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
  const { privada, jwk } = clave();
  const firmar = firmador(privada);
  const jwks = await servirJwks(jwk, Number(process.env.PUERTO_AUTH_PRUEBA ?? 0));
  const supabaseLocal = `http://127.0.0.1:${jwks.puerto}`;
  // El plano en Docker ve la clave en otra dirección; el emisor del token tiene que calzar con la suya.
  const supabasePlano = process.env.PLANO_SUPABASE_URL ?? supabaseLocal;

  let base: Base;
  let cerrarBase = async () => {};
  if (process.env.DATABASE_URL) {
    base = conectar(process.env.DATABASE_URL);
    console.log("Base: Postgres en DATABASE_URL");
  } else {
    const { crearBase } = await import("../../services/agente/test/apoyo.ts");
    const pg = await crearBase();
    base = pg.base;
    cerrarBase = () => pg.pg.close();
    console.log("Base: PGlite en memoria con db/migrations y datos/seed.sql");
  }
  const plano = process.env.PLANO_URL ?? crearPlano({ autorizar: crearAutorizador(supabasePlano) });
  console.log(`Plano: ${typeof plano === "string" ? plano : "services/plano en proceso"}`);
  const { modelo, visto } = modeloDePrueba();
  const agente = await servirApp(crearAgente({ base, modelo: modelo as never, autorizar: crearAutorizador(supabaseLocal) }));
  console.log(`Agente: services/agente en ${agente.url}, con el modelo de prueba`);

  try {
    paso("1. Plano de Los Aromos desde la planilla de datos/");
    // PLANO_YA_CARGADO=1: usa el plano que el servicio cargó al partir (src/semilla.ts), sin subir la planilla.
    if (process.env.PLANO_YA_CARGADO !== "1") {
      const form = new FormData();
      form.append("planilla", new Blob([archivo("datos/planilla-los-aromos.csv")], { type: "text/csv" }), "planilla-los-aromos.csv");
      form.append("obra_id", OBRA);
      const subida = await llamar(plano, "/api/plano/planilla", { method: "POST", headers: { authorization: `Bearer ${firmar(PERSONAS.jefa, supabasePlano)}` }, body: form });
      revisar(subida.ok, `la jefa de obra sube la planilla (${subida.status})`, await subida.clone().text());
    }
    const vista = await llamar(plano, `/api/plano?obra_id=${OBRA}`, { headers: { authorization: `Bearer ${firmar(PERSONAS.capataz, supabasePlano)}` } });
    const elPlano = Plano.parse(await vista.json());
    revisar(elPlano.obra_id === OBRA && elPlano.empresa_id === ANDES, `el capataz ve el plano de su obra (${elPlano.recintos.length} recintos, pisos ${elPlano.niveles.map((n) => n.numero).join(" y ")})`);
    const recintosBase = await base.comoUsuario(PERSONAS.jefa, (consultar) =>
      consultar<{ codigo: string; nivel: number }>("select codigo, nivel from public.recinto where obra_id = $1", [OBRA]),
    );
    const faltan = recintosBase.filter((r) => !elPlano.recintos.some((p) => p.codigo === r.codigo && p.nivel === r.nivel));
    revisar(faltan.length === 0, `los ${recintosBase.length} recintos de la base están en el plano con el mismo código y piso`, faltan);

    paso("2. Foto y frase desde el chat de /reportar");
    const fotoId = `${ANDES}/${OBRA}/${randomUUID()}.jpg`;
    const fotoApp = `/reportar/foto/${randomUUID()}`;
    // Igual que sendMessage({ text, files, metadata }) en apps/web/src/app/(obra)/reportar/chat.tsx.
    const mensaje = {
      id: randomUUID(),
      role: "user",
      metadata: { foto_id: fotoId },
      parts: [
        { type: "file", mediaType: "image/jpeg", url: fotoApp, filename: "foto.jpg" },
        { type: "text", text: FRASE },
      ],
    };
    const foto = archivo("docs/pruebas/foto-filtracion-d204.jpg");
    const [paraAgente] = (await fotosParaAgente([mensaje], async (url) =>
      url === fotoApp ? { tipo: "image/jpeg", datos: foto.buffer.slice(foto.byteOffset, foto.byteOffset + foto.byteLength) } : null,
    )) as (typeof mensaje)[];
    const parteFoto = paraAgente!.parts.find((p) => p.type === "file");
    revisar(parteFoto?.url.startsWith("data:image/jpeg;base64,"), "la app cambia el enlace de la foto por data: para el agente");

    paso("3. El agente recibe el mensaje y propone el hallazgo");
    const respuesta = await fetch(`${agente.url}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${firmar(PERSONAS.capataz, supabaseLocal)}` },
      body: JSON.stringify({ obra_id: OBRA, messages: [paraAgente] }),
    });
    const crudo = await respuesta.text();
    revisar(respuesta.ok, `POST /api/chat con el token del capataz responde ${respuesta.status}`, crudo.slice(0, 500));
    const partes = leerStream(crudo);
    revisar(visto.foto, "el modelo recibió la foto y la frase");
    const errores = partes.filter((p) => p.type === "error" || p.type === "tool-output-error");
    revisar(errores.length === 0, "ninguna herramienta falló", errores);
    const usadas = [...new Set(partes.filter((p) => p.type === "tool-input-available").map((p) => p.toolName))];
    revisar(usadas.includes("proponer_hallazgo"), `herramientas usadas: ${usadas.join(", ")}`);
    const tarjeta = partes.find((p) => p.type === "data-hallazgo");
    const propuesto = Hallazgo.parse(tarjeta?.data);
    revisar(
      propuesto.estado === "propuesto" && propuesto.tipo === TIPO_ESPERADO && propuesto.zona?.codigo === RECINTO_ESPERADO,
      `llega la tarjeta ${propuesto.codigo}: ${propuesto.tipo} en ${propuesto.zona?.nombre}, ${propuesto.estado}, prioridad ${propuesto.prioridad}`,
      propuesto,
    );
    revisar(propuesto.texto === FRASE, "el hallazgo guarda la frase tal como la escribió el capataz", propuesto.texto);
    const texto = partes.filter((p) => p.type === "text-delta").map((p) => p.delta).join("");
    console.log(`    El chat responde: «${texto}»`);

    paso("4. El hallazgo queda en la base, con su foto");
    const [fila] = await base.comoUsuario(PERSONAS.jefa, (consultar) =>
      consultar<{ foto_url: string | null; reportado_por: string }>("select foto_url, reportado_por from public.hallazgo where id = $1", [propuesto.id]),
    );
    revisar(fila?.foto_url === fotoId, "guarda la ruta de la foto en Storage (foto_url)", fila);
    revisar(fila?.reportado_por === PERSONAS.capataz.sub, "queda a nombre del capataz que reportó");

    paso("5. Lista de hallazgos que recibe el plano");
    // Lo mismo que hace /plano: pedirHallazgos (apps/web) contra GET /api/hallazgos del agente.
    const hallazgos = await pedirHallazgos({ obraId: OBRA, token: firmar(PERSONAS.jefa, supabaseLocal), base: agente.url });
    revisar(hallazgos.some((h) => h.id === propuesto.id), `GET /api/hallazgos lo trae para la jefa de obra (${hallazgos.length} en la obra)`);
    const otra = await pedirHallazgos({ obraId: OBRA, token: firmar(PERSONAS.jefaOtra, supabaseLocal), base: agente.url }).then(
      (lista) => lista,
      (e: unknown) => e,
    );
    revisar(otra instanceof ErrorPlano && otra.codigo === "no_existe", "la otra empresa (Biobío Norte) no ve la obra ni sus hallazgos", String(otra));

    paso("6. El hallazgo en la capa de hallazgos del plano");
    const nivel = propuesto.zona!.nivel;
    const { marcadores, sinUbicar } = hallazgosDelNivel(elPlano, hallazgos, nivel);
    const marcador = marcadores.find((m) => m.hallazgo.id === propuesto.id);
    revisar(marcador, `aparece en el piso ${nivel} del visor`, { sinUbicar: sinUbicar.map((h) => h.codigo) });
    revisar(marcador.recinto.codigo === RECINTO_ESPERADO && dentro(marcador.punto, marcador.recinto.poligono), `su marcador cae dentro de ${marcador.recinto.nombre} (${marcador.recinto.id})`);
    const semaforo = semaforoPorRecinto(marcadores);
    revisar(semaforo.get(marcador.recinto.id) === propuesto.prioridad, `el recinto se pinta con su semáforo (${propuesto.prioridad})`);
    const capas = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };
    const escena = escenaDelNivel(elPlano, nivel, capas, marcadores, semaforo);
    revisar(
      escena.marcadores.some((m) => m.hallazgo.id === propuesto.id) && escena.zonas.find((z) => z.recinto.id === marcador.recinto.id)?.prioridad === propuesto.prioridad,
      "en 3D también: marcador y volumen del recinto con el semáforo",
    );
    const sinHallazgos = escenaDelNivel(elPlano, nivel, { ...capas, hallazgos: false }, marcadores, semaforo);
    revisar(sinHallazgos.marcadores.length === 0, "al apagar la capa de hallazgos, el marcador se va");

    console.log(`\nListo: la foto llegó al plano como ${propuesto.codigo} en ${propuesto.zona!.nombre}.`);
  } finally {
    jwks.servidor.close();
    agente.servidor.close();
    await cerrarBase();
  }
}

// process.exit: la conexión a Postgres (DATABASE_URL) deja el proceso abierto.
main().then(
  () => process.exit(0),
  (e) => {
    if (!fallas) console.error(e);
    console.log(`\nLa prueba falló${fallas ? "" : " antes de terminar"}.`);
    process.exit(1);
  },
);
