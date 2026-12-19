import { FechaHora, Hallazgo } from "@trenoma/contracts";
import { usuarios } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fechaChile, respuestaEjemplo, type EntradaEjemplo } from "../src/lib/chat/ejemplo.ts";
import { MAX_BYTES_FOTO, medidasReducidas, revisarFoto } from "../src/lib/chat/foto-reglas.ts";
import { codigoDeError, mensajeDeError } from "../src/lib/chat/cliente.ts";
import { dataUrl, fotosParaAgente, MAX_BYTES_AGENTE, MAX_FOTOS_AGENTE } from "../src/lib/chat/fotos-agente.ts";
import { fotoAntesDe, fotoDe, textoDe, ultimoDelUsuario } from "../src/lib/chat/mensajes.ts";
import { horaDe, vistaDeHallazgo } from "../src/lib/chat/vista.ts";

const base: EntradaEjemplo = {
  texto: "",
  fotoUrl: "/reportar/foto/abc",
  autor: usuarios.capataz,
  obraId: "obra-aromos",
  ahora: "2026-12-19T09:42:00-03:00",
  numero: 1,
};

test("la respuesta de ejemplo arma un hallazgo propuesto que cumple el contrato", () => {
  const { hallazgo, texto } = respuestaEjemplo({ ...base, texto: "Se está pasando el agua en el baño del D-204-B" });
  Hallazgo.parse(hallazgo);
  assert.equal(hallazgo.estado, "propuesto");
  assert.equal(hallazgo.asignacion, null, "nada se asigna sin aprobación");
  assert.equal(hallazgo.tipo, "Filtración");
  assert.equal(hallazgo.prioridad, "rojo");
  assert.equal(hallazgo.zona?.codigo, "D-204-B");
  assert.equal(hallazgo.foto_url, "/reportar/foto/abc");
  assert.equal(hallazgo.empresa_id, usuarios.capataz.empresa_id);
  assert.equal(hallazgo.reportado_por.nombre, "Pedro Soto");
  assert.match(texto, /Rojo · Hoy/);
  assert.match(texto, /propuesta hasta que la jefa de obra lo apruebe/);
});

test("ubica por depto o pasillo aunque falte la letra del recinto, y avisa si no puede", () => {
  assert.equal(respuestaEjemplo({ ...base, texto: "falta baranda en el p-201" }).hallazgo.zona?.codigo, "P-201");
  assert.match(respuestaEjemplo({ ...base, texto: "enchufe suelto en d-101" }).hallazgo.zona?.codigo ?? "", /^D-101/);
  const sinZona = respuestaEjemplo({ ...base, texto: "hay una mancha", fotoUrl: null });
  assert.equal(sinZona.hallazgo.zona, null);
  assert.equal(sinZona.hallazgo.foto_url, null);
  assert.match(sinZona.texto, /No pude ubicarlo/);
  Hallazgo.parse(sinZona.hallazgo);
});

test("cada palabra clave lleva a su tipo, prioridad y una cuadrilla de la especialidad", () => {
  const casos: [string, string, string][] = [
    ["falta baranda en la losa", "Falta baranda", "rojo"],
    ["chispea el tablero", "Instalación eléctrica", "amarillo"],
    ["la ventana no tiene sello", "Sello de ventana", "amarillo"],
    ["fisura en el muro", "Detalle de terminación", "verde"],
    ["algo raro", "Observación de terreno", "verde"],
  ];
  for (const [texto, tipo, prioridad] of casos) {
    const { hallazgo } = respuestaEjemplo({ ...base, texto });
    assert.equal(hallazgo.tipo, tipo, texto);
    assert.equal(hallazgo.prioridad, prioridad, texto);
    Hallazgo.parse(hallazgo);
  }
  // Terminaciones no tiene a nadie disponible en los datos de ejemplo: propone la cuadrilla sin trabajador.
  const { hallazgo, texto } = respuestaEjemplo({ ...base, texto: "sello de ventana suelto" });
  assert.equal(hallazgo.asignacion_propuesta?.trabajador, null);
  assert.match(texto, /no tiene a nadie disponible/);
});

test("revisar la foto: tipo y peso", () => {
  assert.equal(revisarFoto({ type: "image/jpeg", size: 200_000 }), null);
  assert.equal(revisarFoto({ type: "image/heic", size: 3_000_000 }), null);
  assert.equal(revisarFoto(null), "sin_foto");
  assert.equal(revisarFoto({ type: "image/jpeg", size: 0 }), "sin_foto");
  assert.equal(revisarFoto({ type: "application/pdf", size: 1000 }), "tipo");
  assert.equal(revisarFoto({ type: "image/jpeg", size: MAX_BYTES_FOTO + 1 }), "pesada");
});

test("achicar la foto mantiene la proporción y no agranda", () => {
  assert.deepEqual(medidasReducidas(4000, 3000), { ancho: 1600, alto: 1200 });
  assert.deepEqual(medidasReducidas(3024, 4032), { ancho: 1200, alto: 1600 });
  assert.deepEqual(medidasReducidas(800, 600), { ancho: 800, alto: 600 });
});

test("texto, foto y último mensaje del capataz", () => {
  const usuario = {
    role: "user" as const,
    parts: [
      { type: "file" as const, mediaType: "image/jpeg", url: "/reportar/foto/1" },
      { type: "text" as const, text: "Falta baranda " },
      { type: "text" as const, text: "en P-201" },
    ],
  };
  const agente = { role: "assistant" as const, parts: [{ type: "text" as const, text: "Lo ubiqué" }] };
  assert.equal(textoDe(usuario), "Falta baranda en P-201");
  assert.equal(fotoDe(usuario)?.url, "/reportar/foto/1");
  assert.equal(fotoDe(agente), null);
  assert.equal(ultimoDelUsuario([usuario, agente]), usuario);
  assert.equal(ultimoDelUsuario([agente]), null);
});

test("la vista del hallazgo muestra zona corta, hora local y a quién se propone", () => {
  const { hallazgo } = respuestaEjemplo({ ...base, texto: "Se pasa el agua en el D-204-B" });
  const vista = vistaDeHallazgo(hallazgo);
  assert.equal(vista.zona, "D-204-B · Baño");
  assert.equal(vista.hora, "09:42");
  assert.equal(vista.trabajador, "M. Rojas · Cuadrilla Sanitaria 1");
  assert.equal(vista.partida, "3.2.1 Impermeabilización");
  assert.equal(horaDe("2026-12-19T18:05:00Z"), "18:05");
});

test("la fecha del hallazgo de ejemplo va con la zona de Chile y cumple el contrato", () => {
  assert.equal(fechaChile(new Date("2026-12-19T12:42:05Z")), "2026-12-19T09:42:05-03:00");
  assert.equal(fechaChile(new Date("2026-06-19T12:00:00Z")), "2026-06-19T08:00:00-04:00");
  FechaHora.parse(fechaChile(new Date()));
});

test("si la frase nombra el recinto, elige ese dentro del depto", () => {
  assert.equal(respuestaEjemplo({ ...base, texto: "se pasa el agua en el baño del D-204" }).hallazgo.zona?.codigo, "D-204-B");
  assert.equal(respuestaEjemplo({ ...base, texto: "mancha en el dormitorio del d-202" }).hallazgo.zona?.codigo, "D-202-D1");
  assert.equal(respuestaEjemplo({ ...base, texto: "fisura en el D-204" }).hallazgo.zona?.codigo, "D-204-E");
});

test("el error del chat se muestra con el mensaje del servicio, o uno genérico", () => {
  const cuerpo = JSON.stringify({ error: { codigo: "agente_en_pausa", mensaje: "El agente está en pausa." } });
  assert.equal(mensajeDeError(new Error(cuerpo)), "El agente está en pausa.");
  assert.equal(mensajeDeError(new Error("fetch failed")), "No pude responder. Revisa la señal y vuelve a intentar.");
  // Con el agente en pausa no se ofrece Reintentar: fallaría igual.
  assert.equal(codigoDeError(new Error(cuerpo)), "agente_en_pausa");
  assert.equal(codigoDeError(new Error("fetch failed")), null);
});

test("antes de ir al agente, las fotos de la app pasan a data: y las demás se quitan", async () => {
  const png = new Uint8Array([137, 80, 78, 71]).buffer;
  const leer = async (url: string) =>
    url === "/reportar/foto/a" ? { tipo: "image/png", datos: png } : url === "/reportar/foto/heic" ? { tipo: "image/heic", datos: png } : null;
  const mensajes = [
    { id: "1", role: "user", parts: [{ type: "file", mediaType: "image/jpeg", url: "/reportar/foto/a" }, { type: "text", text: "Falta baranda" }] },
    { id: "2", role: "assistant", parts: [{ type: "text", text: "Lo ubiqué" }] },
    { id: "3", role: "user", parts: [{ type: "file", mediaType: "image/heic", url: "/reportar/foto/heic" }, { type: "file", mediaType: "image/png", url: "https://otro.sitio/x.png" }, { type: "text", text: "y aquí" }] },
    { id: "4", role: "user", parts: [{ type: "file", mediaType: "image/png", url: "data:image/png;base64,AAAA" }] },
  ];
  const [m1, m2, m3, m4] = (await fotosParaAgente(mensajes, leer)) as typeof mensajes;
  assert.deepEqual(m1!.parts[0], { type: "file", mediaType: "image/png", url: "data:image/png;base64,iVBORw==" });
  assert.equal(m1!.parts[1]!.type, "text");
  assert.deepEqual(m2, mensajes[1]);
  assert.deepEqual(m3!.parts, [{ type: "text", text: "y aquí" }]);
  assert.deepEqual(m4, mensajes[3]);
  assert.equal(dataUrl({ tipo: "image/jpeg", datos: new ArrayBuffer(MAX_BYTES_AGENTE + 1) }), null);
});

test("en un chat largo van solo las últimas fotos, y siempre caben en lo que acepta el agente", async () => {
  const chat = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ role: "user", parts: [{ type: "file", url: `/f/${i}` }, { type: "text", text: `reporte ${i}` }] }));
  const conFotos = async (n: number, mb: number) => {
    const datos = new ArrayBuffer(mb * 1024 * 1024);
    const salida = (await fotosParaAgente(chat(n), async () => ({ tipo: "image/jpeg", datos }))) as ReturnType<typeof chat>;
    assert.ok(salida.every((m, i) => m.parts.at(-1)!.text === `reporte ${i}`), "las frases siguen todas");
    assert.ok(Buffer.byteLength(JSON.stringify(salida)) < 10 * 1024 * 1024, "cabe en los 10 MB del agente");
    return salida.flatMap((m, i) => (m.parts[0]!.type === "file" ? [i] : []));
  };
  assert.deepEqual(await conFotos(12, 0.5), [8, 9, 10, 11]);
  assert.equal((await conFotos(12, 0.1)).length, MAX_FOTOS_AGENTE);
  assert.deepEqual(await conFotos(3, 4), [2], "dos de 4 MB no caben juntas: va la última");
  assert.deepEqual(await conFotos(1, 7), [0], "una sola en el tope sí cabe");
});

test("la tarjeta del chat usa la foto que el capataz acaba de mandar", () => {
  const foto = { type: "file" as const, mediaType: "image/jpeg", url: "https://ejemplo.invalid/foto.jpg" };
  const mensajes = [
    { role: "user" as const, parts: [foto, { type: "text" as const, text: "Falta baranda en P-201" }] },
    { role: "assistant" as const, parts: [] },
    { role: "user" as const, parts: [{ type: "text" as const, text: "¿Y la del 204?" }] },
    { role: "assistant" as const, parts: [] },
  ];
  assert.equal(fotoAntesDe(mensajes, 1), foto.url);
  // Solo la del mensaje que se responde: una pregunta sin foto no hereda la anterior.
  assert.equal(fotoAntesDe(mensajes, 3), undefined);
  assert.equal(fotoAntesDe(mensajes, 0), undefined);
});

test("modo de ejemplo: «depto 204» se ubica como el D-204", () => {
  assert.equal(respuestaEjemplo({ ...base, texto: "se pasa el agua en el baño del depto 204" }).hallazgo.zona?.codigo, "D-204-B");
  assert.equal(respuestaEjemplo({ ...base, texto: "fisura en el dpto. 204" }).hallazgo.zona?.codigo, "D-204-E");
});
