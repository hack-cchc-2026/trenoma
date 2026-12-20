import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { crearKapso, leerNumerosKapso } from "../src/kapso.ts";
import type { Entrante } from "../src/puente.ts";

// Número compartido (`*`): un solo número de Kapso para varias empresas, sin cruzar nada entre ellas.
const SECRETO = "secreto-de-prueba";
const ID = "333333333333333";
const EMPRESA_A = "aaaaaaaa-0000-4000-8000-000000000001";
const EMPRESA_B = "bbbbbbbb-0000-4000-8000-000000000002";
const DE_A = "56911110001";
const DE_B = "56922220002";
const EN_LAS_DOS = "56933330003";
const NADIE = "56944440004";
const inscritos: Record<string, string[]> = { [DE_A]: [EMPRESA_A], [DE_B]: [EMPRESA_B], [EN_LAS_DOS]: [EMPRESA_A, EMPRESA_B] };

function armar(empresasDe: ((t: string) => Promise<string[]>) | undefined = async (t) => inscritos[t] ?? []) {
  const llegaron: { empresa_id: string; entrante: Entrante }[] = [];
  const creados: string[] = [];
  const salidas: { url: string; cuerpo: Record<string, unknown> }[] = [];
  const kapso = crearKapso({
    apiKey: "llave",
    secreto: SECRETO,
    numeros: leerNumerosKapso(`${ID}=*/56900000009`),
    empresasDe,
    log: () => {},
    pedir: async (url, init) => {
      salidas.push({ url, cuerpo: init.body ? JSON.parse(String(init.body)) : {} });
      if (url.includes("/conversations?")) return Response.json({ data: [{ kapso: { last_inbound_at: new Date().toISOString() } }] });
      return Response.json({ messages: [{ id: "wamid.salida" }] });
    },
    crearReceptor: (empresa_id, salida) => {
      creados.push(empresa_id);
      return {
        async recibir(entrante) {
          llegaron.push({ empresa_id, entrante });
          await salida.enviar(entrante.telefono, `respuesta de ${empresa_id}`);
        },
        async terminar() {},
      };
    },
  });
  const escribe = async (telefono: string, texto: string) => {
    const cuerpo = JSON.stringify({
      message: { id: `wamid.${crypto.randomUUID()}`, from: telefono, type: "text", text: { body: texto }, kapso: { direction: "inbound" } },
      conversation: { phone_number: telefono },
      phone_number_id: ID,
    });
    assert.equal(await kapso.webhook(cuerpo, { firma: createHmac("sha256", SECRETO).update(cuerpo).digest("hex") }), 200);
  };
  const textos = () => salidas.filter((s) => s.cuerpo.type === "text").map((s) => ({ to: s.cuerpo.to, body: (s.cuerpo.text as { body: string }).body }));
  return { kapso, llegaron, creados, textos, escribe };
}

test("KAPSO_NUMEROS acepta * como número compartido", () => {
  assert.deepEqual(leerNumerosKapso(`${ID}=*/+56 9 0000 0009`), [{ id: ID, empresa_id: "*", numero: "56900000009" }]);
});

test("número compartido: cada mensaje va al puente de la empresa donde está inscrito ese teléfono", async () => {
  const { kapso, llegaron, creados, textos, escribe } = armar();
  await escribe(DE_A, "hola desde A");
  await escribe(DE_B, "hola desde B");
  await escribe(DE_A, "otra vez A");
  await kapso.terminar();

  assert.deepEqual(
    llegaron.map((l) => [l.empresa_id, l.entrante.telefono, l.entrante.texto]),
    [
      [EMPRESA_A, DE_A, "hola desde A"],
      [EMPRESA_B, DE_B, "hola desde B"],
      [EMPRESA_A, DE_A, "otra vez A"],
    ],
  );
  // Un puente por empresa, creado la primera vez: la conversación de A nunca pasa por el de B.
  assert.deepEqual(creados, [EMPRESA_A, EMPRESA_B]);
  // Las respuestas salen por el mismo número compartido.
  assert.deepEqual(textos(), [
    { to: DE_A, body: `respuesta de ${EMPRESA_A}` },
    { to: DE_B, body: `respuesta de ${EMPRESA_B}` },
    { to: DE_A, body: `respuesta de ${EMPRESA_A}` },
  ]);
});

test("número compartido: sin empresa o en dos empresas no pasa a ningún puente, y se avisa una vez", async () => {
  const { kapso, llegaron, creados, textos, escribe } = armar();
  await escribe(NADIE, "hola");
  await escribe(NADIE, "hola de nuevo");
  await escribe(EN_LAS_DOS, "hola");
  await kapso.terminar();

  assert.equal(llegaron.length, 0);
  assert.equal(creados.length, 0);
  const avisos = textos();
  assert.equal(avisos.length, 2);
  assert.equal(avisos[0]!.to, NADIE);
  assert.match(avisos[0]!.body, /no está en MODUAR/);
  assert.equal(avisos[1]!.to, EN_LAS_DOS);
  assert.match(avisos[1]!.body, /más de una empresa/);
});

test("número compartido: si falla saber la empresa, no se adivina ni se responde", async () => {
  const { kapso, llegaron, textos, escribe } = armar(async () => {
    throw new Error("sin base");
  });
  await escribe(DE_A, "hola");
  await kapso.terminar();
  assert.equal(llegaron.length, 0);
  assert.equal(textos().length, 0);
});

test("número compartido: los avisos del agente de cualquier empresa salen por ese número", async () => {
  const { kapso, textos } = armar();
  assert.equal(await kapso.enviar(EMPRESA_B, DE_B, "Te toca el H-003"), "enviado");
  assert.deepEqual(kapso.vinculo(EMPRESA_A), { estado: "conectado", numero: "56900000009", qr: null, aviso: null });
  assert.deepEqual(textos(), [{ to: DE_B, body: "Te toca el H-003" }]);
});
