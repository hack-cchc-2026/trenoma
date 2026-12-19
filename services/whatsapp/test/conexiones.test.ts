import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { crearConexiones, SinEspacio } from "../src/conexiones.ts";
import type { Entrante } from "../src/puente.ts";
import { matrizQR } from "../src/qr.ts";
import type { Conexion, OpcionesConexion } from "../src/whatsapp.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000001";
const carpetas: string[] = [];
after(() => carpetas.forEach((c) => rmSync(c, { recursive: true, force: true })));

/** WhatsApp simulado: cada conexión se maneja a mano desde la prueba. */
function armar(maximo?: number) {
  const carpeta = mkdtempSync(join(tmpdir(), "sesiones-"));
  carpetas.push(carpeta);
  const abiertas: { opciones: OpcionesConexion; conectar: (numero: string) => void; enviados: string[]; pasos: string[] }[] = [];
  const recibidos: string[] = [];
  const conexiones = crearConexiones({
    carpeta,
    maximo,
    log: () => {},
    conectar: (opciones) => {
      let numero: string | null = null;
      const enviados: string[] = [];
      const pasos: string[] = [];
      abiertas.push({
        opciones,
        enviados,
        pasos,
        conectar: (n) => {
          numero = n;
          opciones.alConectar(n);
        },
      });
      return {
        estado: () => ({ estado: numero ? "conectado" : "vinculando", numero, qr: numero ? null : ["11", "10"] }),
        enviar: async (telefono, texto) => void enviados.push(`${telefono}: ${texto}`),
        escribiendo: async () => {},
        existe: async (telefono) => telefono !== "56900000000",
        cerrar: async () => void pasos.push("cerrar"),
        desvincular: async () => void pasos.push("desvincular"),
      } satisfies Conexion;
    },
    crearReceptor: (empresa_id, conexion) => ({
      recibir: async (e) => {
        recibidos.push(`${empresa_id} ${e.texto}`);
        await conexion.enviar(e.telefono, `desde ${empresa_id}`);
      },
      terminar: async () => {},
    }),
  });
  return { carpeta, conexiones, abiertas, recibidos };
}
const mensaje = (texto: string): Entrante => ({ telefono: "56911111111", texto, foto: null, otro: null });

test("cada empresa tiene su conexión: su QR, su número y sus mensajes", async () => {
  const { conexiones, abiertas, recibidos, carpeta } = armar();
  assert.deepEqual(conexiones.estado(A), { estado: "sin_vincular", numero: null, qr: null, aviso: null });

  assert.deepEqual(conexiones.vincular(A).qr, ["11", "10"]);
  conexiones.vincular(A);
  assert.equal(abiertas.length, 1, "tocar dos veces no abre dos conexiones");
  assert.equal(conexiones.estado(B).estado, "sin_vincular", "el QR de una no lo ve la otra");

  conexiones.vincular(B);
  abiertas[0]!.conectar("56900000001");
  abiertas[1]!.conectar("56900000002");
  assert.equal(conexiones.estado(A).numero, "56900000001");
  assert.equal(conexiones.estado(B).numero, "56900000002");
  assert.equal(abiertas[0]!.opciones.carpeta, join(carpeta, A));

  await abiertas[1]!.opciones.alRecibir(mensaje("hola"));
  assert.deepEqual(recibidos, [`${B} hola`]);
  assert.deepEqual(abiertas[1]!.enviados, [`56911111111: desde ${B}`], "responde por el número que recibió");
  assert.deepEqual(abiertas[0]!.enviados, []);
});

test("un QR vencido o un número desvinculado desde el celular dicen qué pasó, y se puede vincular de nuevo", () => {
  const { conexiones, abiertas } = armar();
  conexiones.vincular(A);
  abiertas[0]!.opciones.alTerminar("vencido");
  assert.equal(conexiones.estado(A).estado, "sin_vincular");
  assert.match(conexiones.estado(A).aviso!, /venció/);

  assert.equal(conexiones.vincular(A).aviso, null);
  // Un aviso atrasado de la conexión anterior no bota la nueva.
  abiertas[0]!.opciones.alTerminar("vencido");
  assert.equal(conexiones.estado(A).estado, "vinculando");
  abiertas[1]!.conectar("56900000001");
  abiertas[1]!.opciones.alTerminar("desvinculado");
  assert.match(conexiones.estado(A).aviso!, /desde el celular/);
});

test("el mismo número no queda en dos empresas, y no se dice de quién es", async () => {
  const { conexiones, abiertas } = armar();
  conexiones.vincular(A);
  abiertas[0]!.conectar("56900000001");
  conexiones.vincular(B);
  abiertas[1]!.conectar("56900000001");
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(abiertas[1]!.pasos, ["desvincular"]);
  assert.equal(conexiones.estado(B).estado, "sin_vincular");
  assert.match(conexiones.estado(B).aviso!, /otra empresa/);
  assert.equal(conexiones.estado(A).estado, "conectado", "la primera sigue igual");
});

test("desvincular libera el espacio, y hay un máximo de empresas", async () => {
  const { conexiones, abiertas } = armar(1);
  conexiones.vincular(A);
  assert.throws(() => conexiones.vincular(B), SinEspacio);
  assert.equal((await conexiones.desvincular(A)).estado, "sin_vincular");
  assert.deepEqual(abiertas[0]!.pasos, ["desvincular"]);
  assert.equal(conexiones.vincular(B).estado, "vinculando");
});

test("al partir reabre solo las empresas vinculadas, y el nombre de la carpeta no se puede salir", async () => {
  const { conexiones, abiertas, carpeta } = armar();
  mkdirSync(join(carpeta, A));
  writeFileSync(join(carpeta, A, "creds.json"), "{}");
  mkdirSync(join(carpeta, B));
  assert.equal(conexiones.iniciar(), 1);
  assert.equal(abiertas[0]!.opciones.carpeta, join(carpeta, A));
  await conexiones.cerrar();
  assert.deepEqual(abiertas[0]!.pasos, ["cerrar"], "al apagar no se desvincula");
  assert.ok(existsSync(join(carpeta, A, "creds.json")));
  assert.throws(() => conexiones.vincular("../otra"), /carpeta/);
});

test("el QR sale cuadrado, con las tres esquinas de un QR", () => {
  const qr = matrizQR("2@" + "a1B2".repeat(55));
  assert.ok(qr.length >= 21 && qr.every((f) => f.length === qr.length && /^[01]+$/.test(f)));
  for (const fila of [qr[0]!.slice(0, 7), qr[0]!.slice(-7), qr.at(-1)!.slice(0, 7)]) assert.equal(fila, "1111111");
});

test("el agente manda por el número de su empresa, y dice cuándo no se puede", async () => {
  const { conexiones, abiertas } = armar();
  assert.equal(await conexiones.enviar(A, "56911110001", "hola"), "sin_whatsapp", "sin vincular");
  conexiones.vincular(A);
  conexiones.vincular(B);
  assert.equal(await conexiones.enviar(A, "56911110001", "hola"), "sin_whatsapp", "todavía con el QR");
  abiertas[0]!.conectar("56922222222");
  abiertas[1]!.conectar("56933333333");
  assert.equal(await conexiones.enviar(A, "56911110001", "hola"), "enviado");
  assert.equal(await conexiones.enviar(A, "56900000000", "hola"), "sin_whatsapp", "ese número no usa WhatsApp");
  assert.deepEqual([abiertas[0]!.enviados, abiertas[1]!.enviados], [["56911110001: hola"], []]);
});
