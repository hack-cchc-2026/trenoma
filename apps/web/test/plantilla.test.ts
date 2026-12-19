import assert from "node:assert/strict";
import { test } from "node:test";
import { estadoCredencial, pedirAnular, pedirCredencial, qrActivacion } from "../src/lib/plantilla/credencial.ts";
import { armarPlantilla, asistenciaDeHoy, asistenciaLegible, cuantosEnObra, EntradaCuadrilla, EntradaTrabajador, explicarErrorPlantilla, filtrarEquipo, filtrarPlantilla, formatearRut, formatearTelefono } from "../src/lib/plantilla/reglas.ts";

const cuadrillas = [
  { id: "c2", nombre: "Cuadrilla Sanitaria 1", especialidad: "sanitaria" as const },
  { id: "c1", nombre: "Cuadrilla Eléctrica", especialidad: "electrica" as const },
  { id: "c3", nombre: "Cuadrilla Clima", especialidad: "clima" as const },
];
const ficha = { rut: null, cargo: null, telefono: null, fecha_ingreso: null };
const trabajadores = [
  { id: "t1", nombre: "M. Rojas", cuadrilla_id: "c2", disponible: true, ...ficha },
  { id: "t2", nombre: "L. Vega", cuadrilla_id: "c1", disponible: true, ...ficha, cargo: "Maestro eléctrico" },
  { id: "t3", nombre: "C. Núñez", cuadrilla_id: "c1", disponible: false, ...ficha },
  { id: "t4", nombre: "Otro", cuadrilla_id: "c-de-otra-obra", disponible: true, ...ficha },
];

test("cada cuadrilla trae a su gente por nombre, y no entra quien es de otra cuadrilla", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(
    p.cuadrillas.map((c) => [c.nombre, c.trabajadores.map((t) => t.nombre)]),
    [
      ["Cuadrilla Clima", []],
      ["Cuadrilla Eléctrica", ["C. Núñez", "L. Vega"]],
      ["Cuadrilla Sanitaria 1", ["M. Rojas"]],
    ],
  );
  assert.equal(p.total, 3);
  assert.equal(p.disponibles, 2);
});

test("la búsqueda ignora tildes y mayúsculas, y busca por trabajador, cuadrilla o especialidad", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(filtrarPlantilla(p, "nunez", false).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t3"]]]);
  assert.deepEqual(filtrarPlantilla(p, "ELECTRICA", false).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t3", "t2"]]]);
  // Una cuadrilla vacía aparece si se la busca por nombre, para poder editarla.
  assert.deepEqual(filtrarPlantilla(p, "clima", false).map((c) => c.id), ["c3"]);
  assert.equal(filtrarPlantilla(p, "", false).length, 3);
});

test("solo disponibles esconde a quien no está y a las cuadrillas que quedan sin nadie", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(filtrarPlantilla(p, "", true).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t2"]], ["c2", ["t1"]]]);
  assert.deepEqual(filtrarPlantilla(p, "núñez", true), []);
});

test("el equipo se busca por nombre o rol, y no sale al filtrar por disponibles", () => {
  const rol = {
    jefa_obra: "Jefa de obra",
    capataz: "Capataz",
    prevencionista: "Prevencionista",
    oficina_tecnica: "Oficina técnica",
    administrador_contrato: "Administrador de contrato",
    bodeguero: "Bodeguero",
  };
  const personas = [
    { id: "u2", nombre: "Tomás Leiva", rol: "oficina_tecnica" as const },
    { id: "u1", nombre: "Carla Muñoz", rol: "jefa_obra" as const },
  ];
  const ids = (texto: string, solo = false) => filtrarEquipo(personas, texto, solo, rol).map((p) => p.id);
  assert.deepEqual(ids(""), ["u1", "u2"]);
  assert.deepEqual(ids("munoz"), ["u1"]);
  assert.deepEqual(ids("TECNICA"), ["u2"]);
  assert.deepEqual(ids("gasfiter"), []);
  assert.deepEqual(ids("", true), []);
});

test("las entradas piden nombre y no aceptan campos de más (como empresa_id)", () => {
  assert.equal(EntradaTrabajador.safeParse({ nombre: "  J. Reyes ", cuadrilla_id: "c1", disponible: true }).data?.nombre, "J. Reyes");
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J", cuadrilla_id: "c1", disponible: true }).success, false);
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J. Reyes", cuadrilla_id: "", disponible: true }).success, false);
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J. Reyes", cuadrilla_id: "c1", disponible: true, empresa_id: "otra" }).success, false);
  assert.equal(EntradaCuadrilla.safeParse({ nombre: "Cuadrilla Gas", especialidad: "gas" }).success, false);
  assert.equal(EntradaCuadrilla.safeParse({ nombre: "Cuadrilla Clima 2", especialidad: "clima" }).success, true);
});

test("los errores de la base se explican en palabras de obra", () => {
  assert.match(explicarErrorPlantilla("23503", "trabajador")!, /no disponible/);
  assert.match(explicarErrorPlantilla("42501", "cuadrilla")!, /jefa de obra/);
  assert.equal(explicarErrorPlantilla("XX000", "cuadrilla"), null);
});

test("la búsqueda también mira el cargo", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(filtrarPlantilla(p, "maestro", false).map((c) => c.trabajadores.map((t) => t.id)), [["t2"]]);
});

test("el RUT se valida con su dígito verificador y queda con puntos y guion", () => {
  assert.equal(formatearRut("12345678-5"), "12.345.678-5");
  assert.equal(formatearRut("12.345.678-5"), "12.345.678-5");
  assert.equal(formatearRut("123456785"), "12.345.678-5");
  assert.equal(formatearRut("9.876.543-k"), formatearRut("9876543K"));
  assert.equal(formatearRut("12345678-4"), null);
  assert.equal(formatearRut("123"), null);
});

test("el teléfono queda como +56 9 1234 5678", () => {
  assert.equal(formatearTelefono("912345678"), "+56 9 1234 5678");
  assert.equal(formatearTelefono("+56 9 1234 5678"), "+56 9 1234 5678");
  assert.equal(formatearTelefono("12345678"), "+56 9 1234 5678");
  assert.equal(formatearTelefono("22345678 9"), null);
});

test("la ficha es opcional: lo vacío queda en null y lo malo se rechaza", () => {
  const base = { nombre: "J. Reyes", cuadrilla_id: "c1", disponible: true };
  assert.deepEqual(EntradaTrabajador.parse({ ...base, rut: "", cargo: " ", telefono: "", fecha_ingreso: "" }), {
    ...base,
    rut: null,
    cargo: null,
    telefono: null,
    fecha_ingreso: null,
  });
  assert.deepEqual(EntradaTrabajador.parse(base), { ...base, rut: null, cargo: null, telefono: null, fecha_ingreso: null });
  const lleno = EntradaTrabajador.parse({ ...base, rut: "123456785", cargo: "Jornal", telefono: "912345678", fecha_ingreso: "2026-03-02" });
  assert.equal(lleno.rut, "12.345.678-5");
  assert.equal(lleno.telefono, "+56 9 1234 5678");
  assert.equal(EntradaTrabajador.safeParse({ ...base, rut: "12345678-4" }).success, false);
  assert.equal(EntradaTrabajador.safeParse({ ...base, fecha_ingreso: "02-03-2026" }).success, false);
});

test("el estado de la credencial sale de la fila, y un código vencido no se muestra como pendiente", () => {
  const ahora = Date.parse("2026-12-19T12:00:00-03:00");
  assert.equal(estadoCredencial(null, ahora), "sin_credencial");
  assert.equal(estadoCredencial({ activada_en: null, codigo_vence: "2026-12-20T12:00:00-03:00" }, ahora), "por_activar");
  assert.equal(estadoCredencial({ activada_en: null, codigo_vence: "2026-12-19T11:59:00-03:00" }, ahora), "vencida");
  assert.equal(estadoCredencial({ activada_en: "2026-12-18T08:00:00-03:00", codigo_vence: null }, ahora), "activa");
});

test("el QR de activación es cuadrado y cambia con el código", () => {
  const a = qrActivacion("ABCDE-12345");
  assert.ok(a.length >= 21 && a.every((f) => f.length === a.length && /^[01]+$/.test(f)));
  assert.notDeepEqual(qrActivacion("ABCDE-12346"), a);
});

test("crea y anula la credencial en el agente sin mandar la empresa", async () => {
  const original = globalThis.fetch;
  const pedidos: [string, string, unknown][] = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push([init!.method!, String(url), init!.body]);
    return Response.json(init!.method === "POST" ? { codigo: "ABCDE-12345", vence_en: "2026-12-21T12:00:00-03:00" } : { ok: true });
  };
  try {
    const s = { base: "http://agente.test/", token: "t" };
    assert.equal((await pedirCredencial(s, "t 1")).codigo, "ABCDE-12345");
    await pedirAnular(s, "t 1");
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(pedidos, [
    ["POST", "http://agente.test/api/credencial", '{"trabajador_id":"t 1"}'],
    ["DELETE", "http://agente.test/api/credencial/t%201", undefined],
  ]);
});

test("la asistencia de hoy es la última llegada del día en Chile", () => {
  // En la base vienen en UTC: las 02:30 del 20 son las 23:30 del 19 en Chile.
  const ahora = new Date("2026-12-20T02:30:00Z");
  const hoy = asistenciaDeHoy(
    [
      { trabajador_id: "t1", entrada: "2026-12-19T11:02:00Z", salida: "2026-12-19T15:00:00Z" },
      { trabajador_id: "t1", entrada: "2026-12-19T16:05:00Z", salida: null },
      { trabajador_id: "t2", entrada: "2026-12-19T11:10:00Z", salida: "2026-12-19T20:30:00Z" },
      { trabajador_id: "t3", entrada: "2026-12-19T02:00:00Z", salida: null },
    ],
    ahora,
  );
  assert.deepEqual([...hoy.keys()], ["t1", "t2"], "t3 llegó ayer");
  assert.equal(asistenciaLegible(hoy.get("t1")!), "En la obra desde las 13:05");
  assert.equal(asistenciaLegible(hoy.get("t2")!), "Se fue a las 17:30");
  assert.equal(cuantosEnObra(armarPlantilla(cuadrillas, trabajadores.map((t) => ({ ...t, hoy: hoy.get(t.id) ?? null })))), 1);
});
