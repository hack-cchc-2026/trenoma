import { readFileSync } from "node:fs";
import { destinoCapaCad, destinosCapasCad, ErrorApi, Plano, ResultadoPlanoCad, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { describe, expect, it } from "vitest";
import { crearApp, type Autorizar } from "../src/app.ts";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { detectarEscaleras } from "../src/cad/escaleras.ts";
import { murosDobles } from "../src/cad/muros.ts";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { Dxf } from "./dxf-sintetico.ts";

const autorizar: Autorizar = async (authorization, roles) => {
  const m = /^Bearer ([^:]+):(\S+)$/.exec(authorization ?? "");
  if (!m) throw new ErrorSesion("sin_sesion", "Inicia sesión para continuar");
  const token: Token = { sub: "u1", nombre: "Carla (ficticia)", empresa_id: m[1]!, rol: m[2] as Rol, exp: 9999999999 };
  if (!roles.includes(token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
  return token;
};
const auth = (empresa = "emp-andes", rol = "jefa_obra") => ({ authorization: `Bearer ${empresa}:${rol}` });
const datos = { empresa_id: "emp-andes", obra_id: "obra-1", nombre: "p.dxf", subido_por: { id: "u", nombre: "U" } };
const ejemplo = () => new Uint8Array(readFileSync(new URL("../ejemplos/departamento-ejemplo.dxf", import.meta.url)));

/** Casa de 6 × 4 m con dos piezas dibujadas en una capa de recintos, cañería y canal eléctrico. */
function casa(insunits?: number, k = 1) {
  const d = new Dxf(insunits ? { insunits } : {}).capa("A-MUROS").capa("RECINTOS").capa("AGUA POTABLE").capa("ELECTRICIDAD").capa("COTAS").capa("TEXTOS");
  d.rectangulo("A-MUROS", 0, 0, 6 * k, 4 * k).linea("A-MUROS", 3 * k, 0, 3 * k, 4 * k);
  d.polilinea("RECINTOS", [[0, 0], [3 * k, 0], [3 * k, 4 * k], [0, 4 * k]], true);
  d.polilinea("RECINTOS", [[3 * k, 0], [6 * k, 0], [6 * k, 4 * k], [3 * k, 4 * k]], true);
  d.linea("AGUA POTABLE", 0.5 * k, 0.5 * k, 2.5 * k, 0.5 * k);
  d.polilinea("ELECTRICIDAD", [[3.5 * k, 3.5 * k], [5.5 * k, 3.5 * k], [5.5 * k, 1 * k]]);
  d.linea("COTAS", 0, -1, 6 * k, -1);
  d.texto("TEXTOS", 1.5 * k, 2 * k, 0.25 * k, "Baño").texto("TEXTOS", 4.5 * k, 2 * k, 0.25 * k, "Cocina").texto("TEXTOS", 4.5 * k, 1.5 * k, 0.15 * k, "9,0 m2");
  return new TextEncoder().encode(d.toString());
}

describe("destino de capas por nombre", () => {
  it("reconoce instalaciones, muros, recintos y lo que se omite", () => {
    expect(destinoCapaCad("ELECTRICO")).toBe("electrica");
    expect(destinoCapaCad("E-ILUMINACION")).toBe("electrica");
    expect(destinoCapaCad("Agua Potable")).toBe("sanitaria");
    expect(destinoCapaCad("ALCANTARILLADO")).toBe("sanitaria");
    expect(destinoCapaCad("M-DUCTOS")).toBe("clima");
    expect(destinoCapaCad("S-PILARES")).toBe("estructura");
    expect(destinoCapaCad("MUROS")).toBe("arquitectura");
    expect(destinoCapaCad("RECINTOS")).toBe("recintos");
    expect(destinoCapaCad("COTAS")).toBe("omitir");
    expect(destinoCapaCad("MOBILIARIO")).toBe("omitir");
    expect(destinoCapaCad("ARAPPLIANCE")).toBe("omitir");
    expect(destinoCapaCad("STAIR")).toBe("arquitectura");
  });

  it("las capas sin nombre claro se omiten si ya hay una capa de muros", () => {
    expect(destinosCapasCad(["Muro1", "Z", "CC1", "Puertas"])).toEqual({ Muro1: "arquitectura", Z: "omitir", CC1: "omitir", Puertas: "arquitectura" });
    expect(destinosCapasCad(["0", "Z"])).toEqual({ "0": "arquitectura", Z: "omitir" });
    expect(destinosCapasCad(["Puertas", "Z"])).toEqual({ Puertas: "arquitectura", Z: "arquitectura" });
  });
});

describe("CAD a plano", () => {
  it("arma recintos con nombre, muros e instalaciones a su altura", async () => {
    const dibujo = await leerArchivoCad(casa(6), datos);
    const { plano, capas, avisos } = planoDesdeCad(dibujo, { obra_id: "obra-1" });
    expect(Plano.parse(plano)).toBeTruthy();
    expect(plano.recintos.map((r) => r.nombre).sort()).toEqual(["Baño", "Cocina"]);
    expect(plano.recintos.every((r) => Math.abs(r.m2 - 12) < 0.01)).toBe(true);
    const capa = (id: string) => plano.capas.find((c) => c.id === id);
    expect(capa("sanitaria")!.elementos[0]).toMatchObject({ forma: "linea", base: 0.3 });
    expect(capa("electrica")!.elementos[0]).toMatchObject({ forma: "linea", base: 2.3 });
    expect(capa("arquitectura")!.elementos.every((e) => e.forma === "poligono")).toBe(true);
    expect(capas.find((c) => c.nombre === "COTAS")!.destino).toBe("omitir");
    expect(plano.validado).toBe(false);
    expect(avisos).toEqual([]);
  });

  it("deduce los recintos del departamento de ejemplo desde los muros", async () => {
    const { plano, avisos } = planoDesdeCad(await leerArchivoCad(ejemplo(), datos), { obra_id: "obra-1" });
    expect(plano.recintos.length).toBeGreaterThanOrEqual(3);
    expect(avisos.some((a) => a.includes("se dedujeron"))).toBe(true);
    expect(plano.capas.find((c) => c.id === "electrica")!.elementos.length).toBeGreaterThan(0);
  });

  it("adivina milímetros si el archivo no dice unidades, y respeta el destino elegido", async () => {
    const dibujo = await leerArchivoCad(casa(undefined, 1000), datos);
    const { plano, avisos } = planoDesdeCad(dibujo, { obra_id: "obra-1", capas: { "AGUA POTABLE": "clima" } });
    expect(plano.ancho).toBeCloseTo(6, 1);
    expect(avisos[0]).toContain("milímetros");
    expect(plano.capas.find((c) => c.id === "clima")!.elementos).toHaveLength(1);
    expect(plano.capas.find((c) => c.id === "sanitaria")).toBeUndefined();
  });

  it("corrige un archivo que dice mm pero está dibujado en metros, y respeta la unidad elegida", async () => {
    // Casa de 6 × 4 en metros, marcada como milímetros (INSUNITS 4): pasa en DWG reales.
    const dibujo = await leerArchivoCad(casa(4), datos);
    expect(dibujo.ancho).toBeLessThan(0.01);
    const { plano, avisos } = planoDesdeCad(dibujo, { obra_id: "obra-1" });
    expect(plano.ancho).toBeCloseTo(6, 1);
    expect(plano.recintos.map((r) => r.nombre).sort()).toEqual(["Baño", "Cocina"]);
    expect(avisos[0]).toContain("dice que está en milímetros");
    // Elegir metros a mano da lo mismo; elegir centímetros, una casa de 6 cm × 100.
    expect(planoDesdeCad(dibujo, { obra_id: "obra-1", escala: 1 }).plano.ancho).toBeCloseTo(6, 1);
    expect(planoDesdeCad(dibujo, { obra_id: "obra-1", escala: 0.01 }).plano.ancho).toBeLessThanOrEqual(1);
  });

  it("agrega un segundo piso al plano que ya hay", async () => {
    const dibujo = await leerArchivoCad(casa(6), datos);
    const piso1 = planoDesdeCad(dibujo, { obra_id: "obra-1" }).plano;
    const { plano } = planoDesdeCad(dibujo, { obra_id: "obra-1", nivel: 2 }, { existente: piso1 });
    expect(plano.niveles.map((n) => n.numero)).toEqual([1, 2]);
    expect(plano.niveles[1]!.cota).toBeCloseTo(2.4);
    expect(plano.recintos).toHaveLength(4);
    const reemplazo = planoDesdeCad(dibujo, { obra_id: "obra-1", nivel: 2, reemplazar: true }, { existente: plano });
    expect(reemplazo.plano.niveles.map((n) => n.numero)).toEqual([2]);
    // Los códigos del piso 1 dejan de existir: se avisa que esos hallazgos quedarán sin ubicar.
    const perdidos = piso1.recintos.map((r) => r.codigo);
    const aviso = reemplazo.avisos.find((a) => a.includes("del plano anterior"));
    expect(aviso).toContain(perdidos[0]);
    expect(aviso).toContain("sin ubicar");
    // Pasar el mismo piso otra vez conserva los códigos: no hay aviso.
    expect(planoDesdeCad(dibujo, { obra_id: "obra-1" }, { existente: piso1 }).avisos.some((a) => a.includes("del plano anterior"))).toBe(false);
  });
});

describe("rutas", () => {
  const subir = async (app: ReturnType<typeof crearApp>, empresa = "emp-andes") => {
    const f = new FormData();
    f.set("archivo", new File([casa(6)], "casa.dxf"));
    f.set("obra_id", "obra-1");
    const r = await app.request("/api/plano/cad", { method: "POST", headers: auth(empresa), body: f });
    return ((await r.json()) as { id: string }).id;
  };
  const pasar = (app: ReturnType<typeof crearApp>, id: string, cuerpo: object, headers = auth()) =>
    app.request(`/api/plano/cad/${id}/plano`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

  it("pasa el CAD al plano de la obra, que luego se ve con GET /api/plano", async () => {
    const app = crearApp({ autorizar });
    const id = await subir(app);
    const r = await pasar(app, id, { obra_id: "obra-1" });
    expect(r.status).toBe(200);
    const res = ResultadoPlanoCad.parse(await r.json());
    const visto = Plano.parse(await (await app.request("/api/plano?obra_id=obra-1", { headers: auth() })).json());
    expect(visto.id).toBe(res.plano.id);
  });

  it("no deja pasar el CAD de otra empresa ni a quien no edita planos", async () => {
    const app = crearApp({ autorizar });
    const id = await subir(app);
    expect((await pasar(app, id, { obra_id: "obra-1" }, auth("emp-biobio"))).status).toBe(404);
    expect((await pasar(app, id, { obra_id: "obra-1" }, auth("emp-andes", "capataz"))).status).toBe(403);
  });

  it("guarda el plano editado con la empresa del token y revisa niveles y códigos", async () => {
    const app = crearApp({ autorizar });
    const put = (p: object, headers = auth()) =>
      app.request("/api/plano", { method: "PUT", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(p) });
    const id = await subir(app);
    const { plano } = ResultadoPlanoCad.parse(await (await pasar(app, id, { obra_id: "obra-1" })).json());
    const editado = { ...plano, empresa_id: "emp-biobio", recintos: plano.recintos.map((r, i) => (i === 0 ? { ...r, nombre: "Baño principal" } : r)) };
    const r = await put(editado);
    expect(r.status).toBe(200);
    const guardado = Plano.parse(await r.json());
    expect(guardado.empresa_id).toBe("emp-andes");
    expect(guardado.recintos[0]!.nombre).toBe("Baño principal");
    // Otra empresa no tiene plano en esa obra: no puede escribirle uno.
    expect((await put(editado, auth("emp-biobio"))).status).toBe(404);
    const repetido = { ...plano, recintos: plano.recintos.map((r) => ({ ...r, codigo: "X-1" })) };
    expect(ErrorApi.parse(await (await put(repetido)).json()).error.mensaje).toContain("repetido");
    const fuera = { ...plano, recintos: plano.recintos.map((r) => ({ ...r, nivel: 7 })) };
    expect((await put(fuera)).status).toBe(400);
    expect((await put(plano, auth("emp-andes", "capataz"))).status).toBe(403);
  });
});

describe("planos en carpeta", () => {
  it("guardan y leen por empresa y obra, y no salen de la carpeta", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { planosEnCarpeta } = await import("../src/app.ts");
    const dir = mkdtempSync(join(tmpdir(), "planos-"));
    try {
      const almacen = planosEnCarpeta(dir);
      const { plano } = planoDesdeCad(await leerArchivoCad(casa(6), datos), { obra_id: "obra-1" });
      await almacen.guardar(plano);
      expect((await almacen.buscar("emp-andes", "obra-1"))!.id).toBe(plano.id);
      expect(await almacen.buscar("emp-biobio", "obra-1")).toBeNull();
      expect(await almacen.buscar("../emp-andes", "obra-1")).toBeNull();
      // La semilla no pisa un plano ya guardado.
      const { cargarSemilla } = await import("../src/semilla.ts");
      const n = await cargarSemilla(almacen, new URL("../../../", import.meta.url), [{ empresa_id: "emp-andes", obra_id: "obra-1", planilla: "datos/planilla-los-aromos.csv" }]);
      expect(n).toBe(0);
      expect((await almacen.buscar("emp-andes", "obra-1"))!.id).toBe(plano.id);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("casa de la guía de pruebas", () => {
  it("ejemplos/casa-instalaciones.dxf da los números que dice la guía", async () => {
    const archivo = new Uint8Array(readFileSync(new URL("../ejemplos/casa-instalaciones.dxf", import.meta.url)));
    const { casaInstalaciones } = await import("./dxf-sintetico.ts");
    expect(new TextDecoder().decode(archivo)).toBe(casaInstalaciones().toString());
    const { plano, avisos } = planoDesdeCad(await leerArchivoCad(archivo, datos), { obra_id: "obra-1" });
    // 3.25: los 3 círculos de la capa E-ILUMINACION son luminarias.
    expect(avisos).toEqual(["Instalaciones reconocidas, cada una en su recinto: Luminaria (3)."]);
    expect(plano.recintos.map((r) => `${r.codigo} ${r.nombre} ${r.m2}`).sort()).toEqual(["B-01 Baño 12", "R-101 Dormitorio 18", "R-103 Estar comedor 30", "R-104 Cocina 20"]);
    const n = (id: string) => plano.capas.find((c) => c.id === id)?.elementos.length ?? 0;
    expect([n("arquitectura"), n("estructura"), n("electrica"), n("sanitaria"), n("clima")]).toEqual([7, 4, 5, 2, 2]);
  });
});

describe("recintos deducidos de un CAD sin capa de recintos", () => {
  it("el departamento de ejemplo da sus 4 piezas con nombre", async () => {
    const { plano } = planoDesdeCad(await leerArchivoCad(ejemplo(), datos), { obra_id: "obra-1" });
    expect(plano.recintos.map((r) => r.nombre).sort()).toEqual(["BAÑO", "DORMITORIO 1", "DORMITORIO 2", "ESTAR COMEDOR"]);
  });

  it("separa piezas unidas por un vano sin puerta, recupera un pasillo angosto y omite el achurado", async () => {
    // Dos piezas de 4 × 4 unidas por un vano de 1 m sin puerta; abajo, un pasillo de 1,2 m de ancho con
    // salida por un vano de 0,9 m; arriba a la derecha, una terraza achurada (capa de escalera) de 3 × 2.
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("STAIR").capa("TEXTOS");
    d.rectangulo("MUROS", 0, 0, 8, 5.2);
    d.linea("MUROS", 4, 1.2, 4, 2.6).linea("MUROS", 4, 3.6, 4, 5.2); // tabique con vano de 1 m (2,6 a 3,6)
    d.linea("MUROS", 0, 1.2, 3, 1.2).linea("MUROS", 3.9, 1.2, 8, 1.2); // pasillo abajo, vano de 0,9 m
    d.rectangulo("STAIR", 8, 3.2, 3, 2);
    for (let x = 8.2; x < 11; x += 0.2) d.linea("STAIR", x, 3.2, x, 5.2);
    d.texto("TEXTOS", 2, 3.5, 0.25, "Estar").texto("TEXTOS", 6, 3.5, 0.25, "Comedor").texto("TEXTOS", 6, 0.6, 0.2, "Pasillo").texto("TEXTOS", 9.5, 4.2, 0.2, "Terraza");
    const { plano } = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    const nombres = plano.recintos.map((r) => r.nombre).sort();
    expect(nombres).toEqual(["Comedor", "Estar", "Pasillo", "Terraza"]);
    const m2 = (n: string) => plano.recintos.find((r) => r.nombre === n)!.m2;
    expect(m2("Estar")).toBeGreaterThan(10);
    expect(m2("Comedor")).toBeGreaterThan(10);
    expect(m2("Terraza")).toBeCloseTo(6, 0);
  });
});

describe("escaleras en un CAD", () => {
  it("una escalera queda como recinto propio con su descanso, aunque su caja dé al exterior; un achurado no es escalera", async () => {
    // Pieza de 5 × 4; a su derecha, la caja de la escalera (1,2 m de ancho) abierta abajo, con 10 peldaños
    // de 0,25 y un descanso de 1,2 m arriba. Abajo de la pieza, una terraza achurada con contorno cerrado.
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("STAIR").capa("TEXTOS");
    d.rectangulo("MUROS", 0, 0, 5, 4);
    d.linea("MUROS", 5, 0, 6.4, 0).linea("MUROS", 6.4, 0, 6.4, 4.5);
    for (let i = 0; i <= 10; i++) d.linea("STAIR", 5.1, 1.2 + i * 0.25, 6.3, 1.2 + i * 0.25);
    d.rectangulo("STAIR", 0, 4, 3, 1.5);
    for (let x = 0.2; x < 3; x += 0.2) d.linea("STAIR", x, 4, x, 5.5);
    d.texto("TEXTOS", 2.5, 2, 0.25, "Estar").texto("TEXTOS", 1.5, 4.7, 0.2, "Terraza");
    const { plano, avisos } = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    const nombres = plano.recintos.map((r) => r.nombre).sort();
    expect(nombres).toEqual(["Escalera", "Estar", "Terraza"]);
    const escalera = plano.recintos.find((r) => r.nombre === "Escalera")!;
    // Peldaños (1,2 × 2,5) más el descanso hasta el muro de arriba (1,2 × 1,2), con el redondeo de la grilla.
    expect(escalera.m2).toBeGreaterThan(3.8);
    expect(escalera.m2).toBeLessThan(4.8);
    expect(avisos.some((a) => a.includes("1 es escalera"))).toBe(true);
  });

  it("detectarEscaleras pide peldaños seguidos y parejos", () => {
    const peldaños = (n: number, paso: number) => Array.from({ length: n }, (_, i) => [{ x: 0, y: i * paso }, { x: 1, y: i * paso }]);
    expect(detectarEscaleras([peldaños(10, 0.28)])).toHaveLength(1);
    expect(detectarEscaleras([peldaños(10, 0.28)])[0]!.corre).toBe("y");
    expect(detectarEscaleras([peldaños(5, 0.28)])).toHaveLength(0); // muy pocos
    expect(detectarEscaleras([peldaños(10, 0.8)])).toHaveLength(0); // muy separados
  });
});

describe("plantas lado a lado y nombres por muebles", () => {
  /** Una planta de 8 × 6 con dos piezas y una escalera de 11 peldaños en la de la derecha. */
  const planta = (d: Dxf, x: number, y: number) => {
    d.rectangulo("MUROS", x, y, 8, 6);
    d.linea("MUROS", x + 4, y, x + 4, y + 6);
    for (let i = 0; i <= 10; i++) d.linea("STAIR", x + 6, y + 1 + i * 0.25, x + 7.2, y + 1 + i * 0.25);
  };

  it("dos plantas lado a lado quedan como piso 1 y piso 2, alineadas por la escalera", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("STAIR");
    planta(d, 0, 0);
    planta(d, 12, 0.5); // la segunda, corrida medio metro
    const leido = await leerArchivoCad(new TextEncoder().encode(d.toString()), datos);
    const res = planoDesdeCad(leido, { obra_id: "obra-1" });
    expect(res.pisos).toEqual([1, 2]);
    expect(res.plano.niveles.map((n) => n.numero)).toEqual([1, 2]);
    expect(res.plano.ancho).toBeCloseTo(8, 0);
    expect(res.avisos.some((a) => a.includes("2 plantas") && a.includes("de izquierda a derecha") && a.includes("por la escalera"))).toBe(true);
    const escaleras = res.plano.recintos.filter((r) => r.nombre === "Escalera");
    expect(escaleras.map((r) => r.nivel).sort()).toEqual([1, 2]);
    const caja = (r: (typeof escaleras)[number]) => [Math.min(...r.poligono.map((p) => p.x)), Math.min(...r.poligono.map((p) => p.y))];
    const [a, b] = escaleras.map(caja);
    expect(Math.abs(a![0]! - b![0]!)).toBeLessThan(0.1);
    expect(Math.abs(a![1]! - b![1]!)).toBeLessThan(0.1);
    // Los muros de cada piso quedan en su nivel y uno sobre otro.
    for (const n of [1, 2]) {
      const xs = res.plano.capas.find((c) => c.id === "arquitectura")!.elementos.filter((e) => e.nivel === n).flatMap((e) => e.puntos.map((p) => p.x));
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(8, 0);
    }
    // Sin separar: todo en un piso.
    const junto = planoDesdeCad(leido, { obra_id: "obra-1", separar_plantas: false });
    expect(junto.pisos).toEqual([1]);
    expect(junto.plano.ancho).toBeGreaterThan(19);
  });

  it("una sola planta no se separa", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("STAIR");
    planta(d, 0, 0);
    const res = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    expect(res.pisos).toEqual([1]);
    expect(res.avisos.some((a) => a.includes("plantas"))).toBe(false);
  });

  it("sin textos, los recintos se nombran por sus muebles", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("MUEBLES").capa("ARTEFACTOS");
    d.rectangulo("MUROS", 0, 0, 7, 4);
    d.linea("MUROS", 4, 0, 4, 4).linea("MUROS", 4, 2, 7, 2);
    d.rectangulo("MUEBLES", 1, 1, 1.5, 2); // cama
    // WC: taza (dos círculos) y estanque tocándola.
    d.circulo("ARTEFACTOS", 5, 0.8, 0.2).circulo("ARTEFACTOS", 5, 0.8, 0.15).rectangulo("ARTEFACTOS", 4.8, 1, 0.4, 0.2);
    const res = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    const nombres = res.plano.recintos.map((r) => r.nombre).sort();
    expect(nombres.slice(0, 2)).toEqual(["Baño", "Dormitorio"]);
    expect(nombres[2]).toMatch(/^Recinto \d$/); // la pieza vacía queda sin nombre
    expect(res.avisos.some((a) => a.includes("2 recintos quedaron con el nombre que sugieren sus muebles"))).toBe(true);
  });
});

describe("láminas reales: vistas, títulos, nombres y capas a medias", () => {
  const planta = (d: Dxf, x: number, titulo: string, capa = "MUROS") => {
    d.rectangulo(capa, x, 0, 8, 6);
    d.linea(capa, x + 4, 0, x + 4, 6);
    d.texto("TEXTOS", x, -1.5, 0.4, titulo);
  };

  it("deja fuera la elevación dibujada en la capa de muros y ordena las plantas por su título", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("TEXTOS");
    planta(d, 0, "PLANTA SEGUNDO PISO");
    planta(d, 12, "PLANTA PRIMER PISO");
    // Elevación: fachada con ventanas, en la misma capa de muros.
    d.rectangulo("MUROS", 24, 0, 8, 5).linea("MUROS", 24, 5, 28, 7).linea("MUROS", 28, 7, 32, 5).rectangulo("MUROS", 25, 1, 1, 1.2).rectangulo("MUROS", 29, 1, 1, 1.2);
    d.texto("TEXTOS", 24, -1.5, 0.4, "ELEVACIÓN NORTE");
    d.texto("TEXTOS", 2, 3, 0.25, "Dormitorio").texto("TEXTOS", 14, 3, 0.25, "Estar");
    const res = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    expect(res.pisos).toEqual([1, 2]);
    expect(res.avisos.some((a) => a.includes("1 vista que no es planta") && a.includes("ELEVACIÓN NORTE"))).toBe(true);
    expect(res.avisos.some((a) => a.includes("«PLANTA PRIMER PISO» → piso 1"))).toBe(true);
    // El Estar (de la planta de la derecha, «primer piso») queda en el piso 1.
    expect(res.plano.recintos.find((r) => r.nombre === "Estar")?.nivel).toBe(1);
    expect(res.plano.recintos.find((r) => r.nombre === "Dormitorio")?.nivel).toBe(2);
    expect(res.plano.recintos.some((r) => r.nivel === 3)).toBe(false);
  });

  it("junta nombres en dos líneas, ignora códigos repetidos y textos de instalaciones", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("TEXTOS").capa("ELEC_TEXTOS").capa("COTAS");
    d.rectangulo("MUROS", 0, 0, 8, 5).linea("MUROS", 4, 0, 4, 5);
    // En DXF la y sube: «CUARTO CON» arriba, «CAMA» abajo.
    d.texto("TEXTOS", 1, 3, 0.25, "CUARTO CON").texto("TEXTOS", 1, 2.6, 0.25, "CAMA");
    d.texto("TEXTOS", 5, 3, 0.25, "COCINA");
    for (const x of [1.5, 5.5]) d.texto("ELEC_TEXTOS", x, 1, 0.3, "C4").texto("ELEC_TEXTOS", x, 1.5, 0.3, "servicio");
    d.texto("COTAS", 6, 4, 0.2, "R500");
    const res = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    const porNombre = Object.fromEntries(res.plano.recintos.map((r) => [r.nombre, r.codigo]));
    expect(Object.keys(porNombre).sort()).toEqual(["COCINA", "CUARTO CON CAMA"]);
    expect(Object.values(porNombre).every((c) => /^R-1\d\d$/.test(c))).toBe(true);
  });

  it("si la capa de recintos trae solo algunas piezas, suma las que faltan", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("A-AREA").capa("TEXTOS");
    d.rectangulo("MUROS", 0, 0, 9, 4).linea("MUROS", 3, 0, 3, 4).linea("MUROS", 6, 0, 6, 4);
    d.lwpolilinea("A-AREA", [[0.1, 0.1], [2.9, 0.1], [2.9, 3.9], [0.1, 3.9]], true);
    d.texto("TEXTOS", 1, 2, 0.25, "WC").texto("TEXTOS", 4, 2, 0.25, "Cocina").texto("TEXTOS", 7, 2, 0.25, "Estar");
    const res = planoDesdeCad(await leerArchivoCad(new TextEncoder().encode(d.toString()), datos), { obra_id: "obra-1" });
    expect(res.plano.recintos.map((r) => r.nombre).sort()).toEqual(["Cocina", "Estar", "WC"]);
    expect(res.avisos.some((a) => a.includes("tenía 1; se sumaron 2"))).toBe(true);
  });

  it("propone bien capas de vistas, notas, aberturas y techumbre", () => {
    const p = destinosCapasCad(["MUROS", "A-ELEV", "A-SECT", "ELEC_LEYENDA", "ABERTURA", "NOTAS", "A-ANNO", "Planta inferior", "Cubierta", "TRAMAS"]);
    expect(p).toMatchObject({ MUROS: "arquitectura", "A-ELEV": "omitir", "A-SECT": "omitir", ELEC_LEYENDA: "omitir", ABERTURA: "arquitectura", NOTAS: "omitir", "A-ANNO": "omitir", "Planta inferior": "omitir", Cubierta: "omitir", TRAMAS: "omitir" });
  });
});

describe("muros de línea doble", () => {
  it("junta las dos caras de un muro en un sólido con su grosor y deja suelto lo que no tiene pareja", () => {
    // Muro de 4 m con caras a 0,2 m, más una línea suelta lejos.
    const { solidos, sueltos } = murosDobles([
      [{ x: 0, y: 0 }, { x: 4, y: 0 }],
      [{ x: 0, y: 0.2 }, { x: 4, y: 0.2 }],
      [{ x: 0, y: 3 }, { x: 2, y: 3 }],
    ]);
    expect(solidos).toHaveLength(1);
    const ys = solidos[0]!.map((p) => p.y);
    const xs = solidos[0]!.map((p) => p.x);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.2, 3);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 3);
    expect(sueltos).toHaveLength(1);
    expect(sueltos[0]![0].y).toBeCloseTo(3, 3);
  });

  it("no junta líneas paralelas más separadas que un muro", () => {
    const { solidos, sueltos } = murosDobles([
      [{ x: 0, y: 0 }, { x: 4, y: 0 }],
      [{ x: 0, y: 1 }, { x: 4, y: 1 }],
    ]);
    expect(solidos).toHaveLength(0);
    expect(sueltos).toHaveLength(2);
  });
});
