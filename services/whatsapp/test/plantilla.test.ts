import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crearKapso } from "../src/kapso.ts";
import { PLANTILLA, resumir } from "../src/plantilla.ts";
import type { Entrante } from "../src/puente.ts";

const ID = "111111111111111";
const EMPRESA = "emp-a";
const ANA = "56911110002";
const HORA = 60 * 60_000;
const PEDIDO = "Ana Díaz, te toca *H-012 · Filtración en R-201 Baño*.\n⚠️ Amarillo · Esta semana\n\nCambiar el sifón\n\nResponde *1* Voy · *2* No puedo";

interface Enviado { type: string; to: string; text?: { body: string }; image?: { id: string; caption?: string }; template?: { name: string; components: { parameters: { text?: string }[] }[] } }

/** Kapso simulado: guarda la plantilla y cuándo escribió cada uno. Como Meta, rechaza texto libre fuera de plazo. */
function armar({ estado = "APPROVED" as string | null, archivo = null as string | null } = {}) {
  const k = {
    ahora: Date.parse("2026-12-20T12:00:00Z"),
    estado,
    creadas: [] as unknown[],
    ultimo: {} as Record<string, number>,
    enviados: [] as Enviado[],
    recibidos: [] as Entrante[],
    log: [] as string[],
    caidas: [] as string[],
    subidas: [] as { tipo: string; bytes: number; producto: string }[],
  };
  const pedir = async (url: string, init: RequestInit) => {
    const u = new URL(url);
    if (init.body instanceof FormData) {
      assert.equal((init.headers as Record<string, string>)["X-API-Key"], "llave");
      assert.ok(u.pathname.endsWith(`/${ID}/media`));
      if (k.caidas.includes("/media")) return new Response("caído", { status: 500 });
      const archivo = init.body.get("file") as Blob;
      k.subidas.push({ tipo: archivo.type, bytes: archivo.size, producto: String(init.body.get("messaging_product")) });
      return Response.json({ id: `media-${k.subidas.length}` });
    }
    const cuerpo = init.body ? JSON.parse(String(init.body)) : null;
    assert.equal((init.headers as Record<string, string>)["X-API-Key"], "llave");
    if (k.caidas.some((c) => u.pathname.includes(c) && (c !== "/messages" || cuerpo?.type))) return new Response("caído", { status: 500 });
    if (u.pathname.endsWith("/conversations")) {
      const t = u.searchParams.get("phone_number")!;
      assert.equal(u.searchParams.get("phone_number_id"), ID);
      return Response.json({ data: k.ultimo[t] ? [{ kapso: { last_inbound_at: null } }, { kapso: { last_inbound_at: new Date(k.ultimo[t]).toISOString() } }] : [] });
    }
    if (u.pathname.endsWith(`/phone_numbers/${ID}`)) return Response.json({ data: { business_account_id: "999" } });
    if (u.pathname.endsWith("/999/message_templates")) {
      if (init.method === "POST") {
        k.creadas.push(cuerpo);
        k.estado = "PENDING";
        return Response.json({ id: "1", status: "PENDING" });
      }
      return Response.json({ data: k.estado ? [{ name: PLANTILLA.name, language: "es", status: k.estado }] : [] });
    }
    if (cuerpo?.type) {
      if (cuerpo.type === "text") assert.ok((k.ultimo[cuerpo.to] ?? 0) > k.ahora - 24 * HORA, "texto libre fuera de las 24 horas");
      k.enviados.push(cuerpo);
    }
    return Response.json({ messages: [{ id: "wamid.x" }] });
  };
  const nuevo = () =>
    crearKapso({
      apiKey: "llave",
      secreto: "s",
      numeros: [{ id: ID, empresa_id: EMPRESA, numero: null }],
      pedir,
      archivo,
      ahora: () => k.ahora,
      log: (t) => k.log.push(t),
      crearReceptor: () => ({ recibir: async (e) => void k.recibidos.push(e), terminar: async () => {} }),
    });
  let kapso = nuevo();
  return {
    k,
    reiniciar: () => void (kapso = nuevo()),
    iniciar: () => kapso.iniciar(),
    enviar: (texto = PEDIDO, imagen?: { tipo: "image/png"; datos: string }) => kapso.enviar(EMPRESA, ANA, texto, imagen),
    async escribe(mensaje: object) {
      k.ultimo[ANA] = k.ahora;
      const cuerpo = JSON.stringify({ message: { id: crypto.randomUUID(), from: ANA, ...mensaje }, phone_number_id: ID });
      assert.equal(await kapso.webhook(cuerpo, { firma: createHmac("sha256", "s").update(cuerpo).digest("hex") }), 200);
      await kapso.terminar();
    },
    textos: () =>
      k.enviados.map((e) =>
        e.type === "text" ? e.text!.body : e.type === "image" ? `[imagen ${e.image!.id}] ${e.image!.caption ?? ""}`.trim() : `[plantilla] ${e.template!.components[0]!.parameters[0]!.text}`,
      ),
  };
}
const texto = (body: string) => ({ type: "text", text: { body } });
const toque = { type: "button", button: { text: "Ver mensaje", payload: "ver_mensaje" } };
const RESUMEN = "[plantilla] Ana Díaz, te toca H-012 · Filtración en R-201 Baño";

test("el resumen cabe en una variable de plantilla: una línea, sin formato y corto", () => {
  assert.equal(resumir(PEDIDO), "Ana Díaz, te toca H-012 · Filtración en R-201 Baño");
  assert.equal(resumir("\n\n  *Hola*\t  a   todos \nmás"), "Hola a todos");
  assert.ok(resumir("a".repeat(400)).length <= 160);
  assert.equal(resumir("***"), "Tienes algo nuevo");
});

test("al partir crea la plantilla si no existe, y no la repite", async () => {
  const { k, iniciar, reiniciar } = armar({ estado: null });
  await iniciar();
  assert.deepEqual(k.creadas, [JSON.parse(JSON.stringify(PLANTILLA))]);
  reiniciar();
  await iniciar();
  assert.equal(k.creadas.length, 1);
});

test("dentro de las 24 horas sale el mensaje tal cual", async () => {
  const { k, enviar, textos } = armar();
  k.ultimo[ANA] = k.ahora - 23 * HORA;
  assert.equal(await enviar(), "enviado");
  assert.deepEqual(textos(), [PEDIDO]);
});

test("fuera de las 24 horas sale la plantilla, y al tocar el botón llega el mensaje completo", async () => {
  const { k, enviar, escribe, textos } = armar();
  k.ultimo[ANA] = k.ahora - 25 * HORA;
  assert.equal(await enviar(), "enviado");
  assert.deepEqual(textos(), [RESUMEN]);
  assert.equal(k.enviados[0]!.template!.name, PLANTILLA.name);

  await escribe(toque);
  assert.deepEqual(textos(), [RESUMEN, PEDIDO]);
  assert.equal(k.recibidos.length, 0, "el toque no es un mensaje para el agente");
  // Ya se abrió el plazo: lo que sigue sale directo. Un segundo toque no repite nada.
  assert.equal(await enviar("¿Viste H-012?"), "enviado");
  await escribe(toque);
  assert.deepEqual(textos().slice(2), ["¿Viste H-012?", "Ya te mandé todo lo que tenías pendiente."]);
});

test("quien nunca ha escrito también recibe la plantilla, y si contesta otra cosa sale lo pendiente y lo lee el agente", async () => {
  const { k, enviar, escribe, textos } = armar();
  await enviar();
  await escribe(texto("llegué"));
  assert.deepEqual(textos(), [RESUMEN, PEDIDO]);
  assert.deepEqual(k.recibidos.map((r) => r.texto), ["llegué"]);
});

test("con una plantilla sin responder se juntan los avisos, y salen en orden", async () => {
  const { k, enviar, escribe, textos } = armar();
  await enviar();
  k.ahora += 10 * 60_000;
  assert.equal(await enviar("¿Viste H-012?"), "enviado");
  assert.equal(k.enviados.length, 1);
  k.ahora += HORA;
  await enviar("H-012 ya no va contigo.");
  assert.equal(k.enviados.length, 2, "pasada una hora se puede avisar otra vez");
  await escribe(toque);
  assert.deepEqual(textos().slice(2), [PEDIDO, "¿Viste H-012?", "H-012 ya no va contigo."]);
});

test("sin plantilla aprobada dice que no le llega, y la usa apenas Meta la aprueba", async () => {
  const { k, iniciar, enviar, escribe, textos } = armar({ estado: null });
  await iniciar();
  assert.equal(await enviar(), "sin_whatsapp");
  assert.equal(k.enviados.length, 0);
  k.estado = "APPROVED";
  k.ahora += 2 * 60_000;
  assert.equal(await enviar("Segundo aviso"), "enviado");
  await escribe(toque);
  assert.deepEqual(textos(), ["[plantilla] Segundo aviso", "Segundo aviso"], "lo que no salió no queda esperando");
});

test("lo pendiente sobrevive a un reinicio, y lo viejo no se manda", async () => {
  const archivo = join(mkdtempSync(join(tmpdir(), "kapso-")), "pendientes.json");
  const a = armar({ archivo });
  await a.enviar();
  a.reiniciar();
  await a.escribe(toque);
  assert.deepEqual(a.textos(), [RESUMEN, PEDIDO]);

  a.k.ahora += 30 * HORA;
  await a.enviar("Aviso de ayer");
  a.k.ahora += 13 * HORA;
  await a.escribe(texto("hola"));
  assert.ok(!a.textos().includes("Aviso de ayer"));
});

test("si Kapso falla, no se pierde ni se repite nada", async () => {
  const { k, enviar, escribe, textos } = armar();
  // No se sabe el plazo: no se da por enviado (fuera de plazo Meta rechaza después, sin avisar al agente).
  k.ultimo[ANA] = k.ahora - HORA;
  k.caidas = ["/conversations"];
  assert.equal(await enviar("directo"), "fallido");

  k.ultimo[ANA] = 0;
  k.caidas = ["/messages"];
  assert.equal(await enviar(), "fallido");
  k.caidas = [];
  assert.equal(await enviar(), "enviado");
  k.caidas = ["/messages"];
  await escribe(toque);
  k.caidas = [];
  await escribe(toque);
  assert.deepEqual(textos(), [RESUMEN, PEDIDO], "el reintento del agente no deja el mensaje dos veces");
});

const PLANO = { tipo: "image/png" as const, datos: Buffer.from("png-de-prueba").toString("base64") };

test("una imagen se sube a Kapso y sale por su id con el texto de pie", async () => {
  const { k, enviar, textos } = armar();
  k.ultimo[ANA] = k.ahora - HORA;
  assert.equal(await enviar("Plano de D-101-B1 · Baño 1", PLANO), "enviado");
  assert.deepEqual(k.subidas, [{ tipo: "image/png", bytes: 13, producto: "whatsapp" }]);
  assert.deepEqual(textos(), ["[imagen media-1] Plano de D-101-B1 · Baño 1"]);
  // Un texto que no cabe de pie sale antes, aparte.
  const largo = "a".repeat(1100);
  assert.equal(await enviar(largo, PLANO), "enviado");
  assert.deepEqual(textos().slice(1), [largo, "[imagen media-2]"]);
});

test("fuera de las 24 horas la imagen espera junto con su texto y sale al tocar el botón", async () => {
  const { k, enviar, escribe, textos } = armar();
  k.ultimo[ANA] = k.ahora - 25 * HORA;
  assert.equal(await enviar("Plano de D-101-B1 · Baño 1", PLANO), "enviado");
  assert.deepEqual(textos(), ["[plantilla] Plano de D-101-B1 · Baño 1"]);
  await escribe(toque);
  assert.deepEqual(textos(), ["[plantilla] Plano de D-101-B1 · Baño 1", "[imagen media-1] Plano de D-101-B1 · Baño 1"]);
});

test("si Kapso no recibe la imagen, no sale nada y queda fallido para reintentar", async () => {
  const { k, enviar, textos } = armar();
  k.ultimo[ANA] = k.ahora - HORA;
  k.caidas.push("/media");
  assert.equal(await enviar("Plano de D-101-B1", PLANO), "fallido");
  assert.deepEqual(textos(), []);
});
