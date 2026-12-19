import assert from "node:assert/strict";
import { test } from "node:test";
import { API, ConfigIA, DibujoCad, ResumenDibujoCad, EntradaConfigIA, EntradaConstruccion, EntradaDecision, EntradaProyecto, EntradaWhatsApp, gestionanProyectos, Hallazgo, normalizarCelular, Plano, Token } from "./index.ts";

const jefa = { id: "u-1", nombre: "Carla Muñoz" };
const asignacion = { cuadrilla: { id: "c-1", nombre: "Cuadrilla Sanitaria 1" }, trabajador: null };
const propuesto = {
  id: "h-1",
  empresa_id: "e-1",
  obra_id: "o-1",
  codigo: "H-029",
  texto: "Se está pasando el agua",
  foto_url: null,
  zona: { recinto_id: "r-1", codigo: "D-204-B", nombre: "D-204 · Baño", nivel: 2, punto: null },
  tipo: "Filtración",
  partida: null,
  prioridad: "rojo",
  solucion_propuesta: "Rehacer impermeabilización",
  asignacion_propuesta: asignacion,
  asignacion: null,
  estado: "propuesto",
  reportado_por: { id: "u-2", nombre: "Pedro Soto" },
  creado_en: "2026-12-19T09:42:00-03:00",
  aprobado_por: null,
  aprobado_en: null,
  cerrado_en: null,
};
const aprobado = { ...propuesto, estado: "aprobado", asignacion, aprobado_por: jefa, aprobado_en: "2026-12-19T13:00:00Z" };
const ok = (esquema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => esquema.safeParse(v).success;

test("hallazgo: nada se asigna ni se cierra sin aprobación", () => {
  assert.ok(ok(Hallazgo, propuesto));
  assert.ok(ok(Hallazgo, aprobado));
  assert.ok(ok(Hallazgo, { ...aprobado, estado: "cerrado", cerrado_en: "2026-12-19T18:00:00Z" }));
  assert.ok(!ok(Hallazgo, { ...propuesto, asignacion }));
  assert.ok(!ok(Hallazgo, { ...propuesto, estado: "aprobado" }));
  assert.ok(!ok(Hallazgo, { ...propuesto, estado: "cerrado", cerrado_en: "2026-12-19T18:00:00Z" }));
  assert.ok(!ok(Hallazgo, { ...aprobado, estado: "cerrado" }));
  assert.ok(!ok(Hallazgo, { ...aprobado, estado: "rechazado" }));
});

test("API: ninguna entrada acepta empresa_id", () => {
  const validas = {
    proponer: { obra_id: "o-1", texto: "Falta baranda", foto_id: null },
    listarHallazgos: { obra_id: "o-1" },
    decidir: { accion: "aprobar" },
    listarRegistro: { obra_id: "o-1" },
    verAgente: { obra_id: "o-1" },
    pausarAgente: { obra_id: "o-1", activo: false },
    verPlano: { obra_id: "o-1" },
    generarPlano: { obra_id: "o-1", recintos: [{ codigo: "A", nombre: "Baño", nivel: 1, m2: 4.2 }] },
    listarDibujosCad: { obra_id: "o-1" },
    verDibujoCad: { obra_id: "o-1" },
    borrarDibujoCad: { obra_id: "o-1" },
  };
  for (const [nombre, entrada] of Object.entries(validas)) {
    const esquema = API[nombre as keyof typeof validas].entrada;
    assert.ok(ok(esquema, entrada), nombre);
    assert.ok(!ok(esquema, { ...entrada, empresa_id: "e-2" }), nombre);
  }
  const chat = API.chat.entrada.parse({ obra_id: "o-1", messages: [{}], empresa_id: "e-2" });
  assert.ok(!("empresa_id" in chat));
});

test("decisión: cambiar y rechazar piden motivo", () => {
  assert.ok(ok(EntradaDecision, { accion: "cambiar", prioridad: "amarillo", motivo: "No hay riesgo" }));
  assert.ok(!ok(EntradaDecision, { accion: "cambiar", prioridad: "amarillo" }));
  assert.ok(!ok(EntradaDecision, { accion: "cambiar", motivo: "Sin cambios" }));
  assert.ok(!ok(EntradaDecision, { accion: "rechazar", motivo: "  " }));
});

test("plano: polígonos con altura y líneas", () => {
  const cuadrado = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
  const plano = {
    id: "p-1", empresa_id: "e-1", obra_id: "o-1", ancho: 2, largo: 2, validado: false, creado_en: "2026-12-19T12:00:00Z",
    niveles: [{ numero: 1, nombre: "Piso 1", cota: 0, altura: 2.4 }],
    recintos: [{ id: "r-1", codigo: "A", nombre: "Baño", nivel: 1, m2: 4, poligono: cuadrado }],
    capas: [
      { id: "arquitectura", elementos: [{ id: "m-1", nivel: 1, base: 0, forma: "poligono", puntos: cuadrado, altura: 2.4 }] },
      { id: "sanitaria", elementos: [{ id: "s-1", nivel: 1, base: 0.3, forma: "linea", puntos: cuadrado.slice(0, 2) }] },
    ],
  };
  assert.ok(ok(Plano, plano));
  assert.ok(!ok(Plano, { ...plano, capas: [{ id: "agua", elementos: [] }] }));
});

test("token: exige empresa y un rol conocido", () => {
  const token = { sub: "u-1", nombre: "Carla Muñoz", empresa_id: "e-1", rol: "jefa_obra", exp: 1797700000 };
  assert.ok(ok(Token, token));
  assert.ok(!ok(Token, { ...token, empresa_id: "" }));
  assert.ok(!ok(Token, { ...token, rol: "admin" }));
});

test("configuración de IA: la URL es obligatoria fuera de gateway y no se aceptan campos de más", () => {
  assert.ok(EntradaConfigIA.safeParse({ proveedor: "gateway", modelo: "openai/gpt-4.1-mini" }).success);
  assert.ok(EntradaConfigIA.safeParse({ proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m" }).success);
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "openai", modelo: "m" }).success, false);
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "ollama", url: "http://192.168.1.20:11434", modelo: "m" }).success, false, "el modelo local ya no es una opción");
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "openai", url: "file:///etc/passwd", modelo: "x" }).success, false);
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "openai", url: "javascript:alert(1)", modelo: "x" }).success, false);
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "gateway", modelo: "x", empresa_id: "e-2" }).success, false);
  assert.equal(EntradaConfigIA.safeParse({ proveedor: "gateway", modelo: "  " }).success, false);
  // La salida no tiene dónde llevar la llave.
  const config = ConfigIA.parse({ proveedor: "openai", url: "https://api.groq.com/openai/v1", modelo: "m", tiene_llave: true, origen: "pantalla", actualizado_por: null, actualizado_en: null, llave: "sk-secreta" });
  assert.equal("llave" in config, false);
});

test("proyecto y construcción: nombre obligatorio, opcionales vacíos quedan en null", () => {
  assert.deepEqual(EntradaProyecto.parse({ nombre: "  Plaza Maipú ", ubicacion: " ", descripcion: "Dos torres" }), {
    nombre: "Plaza Maipú",
    ubicacion: null,
    descripcion: "Dos torres",
  });
  assert.ok(!EntradaProyecto.safeParse({ nombre: "   " }).success);
  assert.ok(!EntradaProyecto.safeParse({ nombre: "X", empresa_id: "otra" }).success);
  assert.ok(EntradaConstruccion.safeParse({ proyecto_id: "pro-1", nombre: "Torre A" }).success);
  assert.ok(!EntradaConstruccion.safeParse({ proyecto_id: "pro-1", nombre: "" }).success);
  assert.deepEqual([...gestionanProyectos].sort(), ["administrador_contrato", "jefa_obra"]);
});

test("whatsapp: celular de Chile en cualquier forma queda 569 y 8 dígitos", () => {
  for (const escrito of ["+56 9 1234 5678", "56912345678", "9 1234 5678", "(+56) 9-1234-5678", "12345678"]) {
    assert.equal(EntradaWhatsApp.parse({ telefono: escrito }).telefono, normalizarCelular(escrito));
    assert.match(normalizarCelular(escrito), /^569\d{8}$/);
  }
  for (const malo of ["+56 2 2345 6789", "+54 9 11 1234 5678", "123", "abc"]) {
    assert.equal(EntradaWhatsApp.safeParse({ telefono: malo }).success, false, malo);
  }
  assert.deepEqual(EntradaWhatsApp.parse({ telefono: null }), { telefono: null });
  assert.equal(EntradaWhatsApp.safeParse({ telefono: "56912345678", empresa_id: "otra" }).success, false);
});

test("cad: capas con trazos de al menos dos puntos y textos con alto", () => {
  const base = {
    id: "cad-1",
    empresa_id: "e-1",
    obra_id: "o-1",
    nombre: "planta.dwg",
    formato: "dwg",
    version: "AutoCAD 2018 (AC1032)",
    unidades: "m",
    en_metros: true,
    ancho: 10,
    largo: 8,
    entidades: 1,
    avisos: [],
    subido_por: { id: "u-1", nombre: "Ana" },
    subido_en: "2026-12-19T09:42:00-03:00",
  };
  const capa = { nombre: "MUROS", visible: true, trazos: [[0, 0, 10, 0]], textos: [{ x: 1, y: 1, alto: 0.2, angulo: 0, texto: "Baño" }] };
  assert.ok(ok(DibujoCad, { ...base, capas: [capa] }));
  assert.ok(ok(ResumenDibujoCad, { ...base, capas: ["MUROS"] }));
  assert.ok(!ok(DibujoCad, { ...base, capas: [{ ...capa, trazos: [[0, 0]] }] }));
  assert.ok(!ok(DibujoCad, { ...base, formato: "pdf", capas: [capa] }));
});
