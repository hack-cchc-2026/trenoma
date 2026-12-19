import { ErrorApi, FilaRecinto, Plano, type Rol, type Token } from "@trenoma/contracts";
import { describe, expect, it } from "vitest";
import { crearApp, type Autorizar } from "../src/app.ts";
import { ErrorModelo, esModeloIfc, leerIfc } from "../src/ifc.ts";
import { planoDesdeModelo } from "../src/modelo.ts";
import { anguloDominante, deducirRecintos } from "../src/recintos-muros.ts";
import { ifcSintetico, murosDeCaja, zipDeUno, type PisoSintetico } from "./ifc-sintetico.ts";

const bytes = (s: string) => new TextEncoder().encode(s);
const opciones = { empresa_id: "emp-andes", obra_id: "obra-casa" };

// Casa de 8 × 5 m en dos pisos: abajo living y baño separados por un muro, arriba un dormitorio.
const casa: PisoSintetico[] = [
  {
    nombre: "Planta baja",
    cota: 0,
    espacios: [
      { nombre: "101", nombreLargo: "Living", x: 2.5, y: 2.5, ancho: 4.8, largo: 4.8, h: 2.5 },
      { nombre: "102", nombreLargo: "Baño", x: 6.5, y: 2.5, ancho: 2.8, largo: 4.8, h: 2.5 },
    ],
    muros: murosDeCaja(0, 0, 8, 5, 2.6, [5]).map((m, i) => ({ ...m, externo: i < 4 })),
    tuberias: [{ x: 6.5, y: 1, ancho: 2, largo: 0.05, h: 0.05 }],
  },
  {
    nombre: "Segundo piso",
    cota: 2.8,
    espacios: [{ nombre: "Dormitorio principal con baño", nombreLargo: "Dormitorio", x: 4, y: 2.5, ancho: 7.8, largo: 4.8, h: 2.4 }],
    muros: murosDeCaja(0, 0, 8, 5, 2.4),
  },
];

const cuadrado = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

describe("lectura de modelos IFC", () => {
  it("reconoce un IFC en texto y en .ifczip, y no confunde una planilla", () => {
    expect(esModeloIfc(bytes(ifcSintetico(casa)))).toBe(true);
    expect(esModeloIfc(zipDeUno("casa.ifc", ifcSintetico(casa)))).toBe(true);
    expect(esModeloIfc(bytes("recinto,m2\nLiving,24\n"))).toBe(false);
  });

  it("lee pisos, recintos con su piso y sus m², muros por capa e instalaciones", async () => {
    const modelo = await leerIfc(bytes(ifcSintetico(casa)));
    expect(modelo.esquema).toBe("IFC4");
    const { plano, recintos, avisos, resumen } = planoDesdeModelo(modelo, opciones);
    Plano.parse(plano);
    recintos.forEach((r) => FilaRecinto.parse(r));
    expect(avisos).toEqual([]);
    expect(resumen).toMatch(/3 recintos en 2 pisos/);

    expect(plano.niveles.map((n) => [n.numero, n.cota])).toEqual([
      [1, 0],
      [2, 2.8],
    ]);
    const porCodigo = Object.fromEntries(plano.recintos.map((r) => [r.codigo, r]));
    expect(porCodigo["P1-101"]).toMatchObject({ nombre: "Living", nivel: 1 });
    expect(porCodigo["P1-101"]!.m2).toBeCloseTo(23, 0);
    expect(porCodigo["P1-102"]).toMatchObject({ nombre: "Baño", nivel: 1 });
    // Un Name solo numérico lleva el piso adelante; uno largo no sirve de código y se numera.
    expect(porCodigo["P2-01"]).toMatchObject({ nombre: "Dormitorio", nivel: 2 });

    // El plano queda con el origen arriba a la izquierda y cubre la casa.
    expect(plano.ancho).toBeGreaterThan(7.9);
    expect(plano.largo).toBeGreaterThan(4.9);
    const capa = (id: string) => plano.capas.find((c) => c.id === id)!.elementos;
    expect(capa("estructura").filter((e) => "nivel" in e && e.nivel === 1)).toHaveLength(4);
    expect(capa("arquitectura").filter((e) => "nivel" in e && e.nivel === 1)).toHaveLength(1);
    expect(capa("sanitaria")).toHaveLength(1);
    expect(capa("sanitaria")[0]).toMatchObject({ forma: "linea" });
  });

  it("lee un .ifczip igual que el IFC", async () => {
    const { plano } = planoDesdeModelo(await leerIfc(zipDeUno("casa.ifc", ifcSintetico(casa))), opciones);
    expect(plano.recintos).toHaveLength(3);
  });

  it("sin IfcSpace, deduce los recintos desde los muros y lo avisa", async () => {
    const sinEspacios = casa.map(({ espacios: _, ...p }) => p);
    const { plano, avisos } = planoDesdeModelo(await leerIfc(bytes(ifcSintetico(sinEspacios))), opciones);
    expect(avisos.join(" ")).toMatch(/deduje 3/);
    const piso1 = plano.recintos.filter((r) => r.nivel === 1).sort((a, b) => b.m2 - a.m2);
    expect(piso1).toHaveLength(2);
    expect(piso1[0]!.m2).toBeCloseTo(4.8 * 4.8, 0);
    expect(piso1[1]!.m2).toBeCloseTo(2.8 * 4.8, 0);
  });

  it("explica qué hacer si el modelo no trae ni recintos ni muros", async () => {
    const vacio = ifcSintetico([{ nombre: "Piso", cota: 0, tuberias: [{ x: 0, y: 0, ancho: 2, largo: 0.1, h: 0.1 }] }]);
    const error = await leerIfc(bytes(vacio)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorModelo);
    expect((error as ErrorModelo).detalles.join(" ")).toMatch(/Revit/);
  });

  it("rechaza lo que no es IFC", async () => {
    await expect(leerIfc(bytes("hola"))).rejects.toBeInstanceOf(ErrorModelo);
  });
});

describe("recintos deducidos desde muros", () => {
  const muros = (ang = 0) => {
    const girar = (p: { x: number; y: number }) => ({ x: p.x * Math.cos(ang) - p.y * Math.sin(ang), y: p.x * Math.sin(ang) + p.y * Math.cos(ang) });
    return [
      cuadrado(-0.1, -0.1, 8.1, 0.1),
      cuadrado(-0.1, 4.9, 8.1, 5.1),
      cuadrado(-0.1, -0.1, 0.1, 5.1),
      cuadrado(7.9, -0.1, 8.1, 5.1),
      cuadrado(4.9, 0.1, 5.1, 4.9),
    ].map((p) => p.map(girar));
  };

  it("encuentra las piezas cerradas con sus m²", () => {
    const r = deducirRecintos(muros(), []);
    expect(r.map((x) => Math.round(x.m2))).toEqual([23, 13]);
    for (const x of r) expect(x.poligono).toHaveLength(4);
  });

  it("con el edificio girado, los bordes siguen rectos", () => {
    const ang = (32 * Math.PI) / 180;
    expect(anguloDominante(muros(ang))).toBeCloseTo(ang, 3);
    const r = deducirRecintos(muros(ang), []);
    expect(r.map((x) => Math.round(x.m2))).toEqual([23, 13]);
    for (const x of r) expect(x.poligono.length).toBeLessThanOrEqual(6);
  });

  it("una puerta cierra la pieza; un vano abierto no", () => {
    const conVano = muros().slice(0, 4).concat([cuadrado(4.9, 0.1, 5.1, 3.9)]);
    expect(deducirRecintos(conVano, [])).toHaveLength(1);
    expect(deducirRecintos(conVano, [cuadrado(4.9, 3.9, 5.1, 4.9)])).toHaveLength(2);
  });
});

// Autorizador falso, como en api.test.ts.
const autorizar: Autorizar = async (authorization, roles) => {
  const m = /^Bearer ([^:]+):(\S+)$/.exec(authorization ?? "");
  const token: Token = { sub: "u1", nombre: "Carla (ficticia)", empresa_id: m![1]!, rol: m![2] as Rol, exp: 9999999999 };
  if (!roles.includes(token.rol)) throw new Error("sin permiso");
  return token;
};
const pedir = (campo: string, archivo: Uint8Array, nombre: string, campos: Record<string, string> = { obra_id: "obra-casa" }) => {
  const f = new FormData();
  f.set(campo, new File([archivo], nombre));
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return { method: "POST", headers: { authorization: "Bearer emp-andes:jefa_obra" }, body: f };
};

describe("API: subir el modelo", () => {
  it("POST /api/plano/modelo devuelve plano, filas, avisos y resumen, y queda guardado", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/modelo", pedir("modelo", bytes(ifcSintetico(casa)), "casa.ifc"));
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { plano: Plano; recintos: FilaRecinto[]; resumen: string };
    expect(Plano.parse(cuerpo.plano)).toMatchObject({ empresa_id: "emp-andes", obra_id: "obra-casa" });
    expect(cuerpo.recintos).toHaveLength(3);
    const visto = await app.request("/api/plano?obra_id=obra-casa", { headers: { authorization: "Bearer emp-andes:capataz" } });
    expect(((await visto.json()) as Plano).id).toBe(cuerpo.plano.id);
  });

  it("la ruta de la planilla también acepta un IFC", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/planilla", pedir("planilla", zipDeUno("casa.ifc", ifcSintetico(casa)), "casa.ifczip"));
    expect(r.status).toBe(200);
    expect(((await r.json()) as { recintos: FilaRecinto[] }).recintos).toHaveLength(3);
  });

  it("explica los errores: no es IFC, falta la obra, modelo sin recintos", async () => {
    const app = crearApp({ autorizar });
    const noIfc = await app.request("/api/plano/modelo", pedir("modelo", bytes("recinto,m2\n"), "p.csv"));
    expect(noIfc.status).toBe(400);
    expect(ErrorApi.parse(await noIfc.json()).error.mensaje).toMatch(/no es un modelo IFC/);

    const sinObra = await app.request("/api/plano/modelo", pedir("modelo", bytes(ifcSintetico(casa)), "casa.ifc", {}));
    expect(sinObra.status).toBe(400);

    const vacio = ifcSintetico([{ nombre: "Piso", cota: 0 }]);
    const sinRecintos = await app.request("/api/plano/modelo", pedir("modelo", bytes(vacio), "v.ifc"));
    expect(sinRecintos.status).toBe(400);
    expect(ErrorApi.parse(await sinRecintos.json()).error.mensaje).toMatch(/IfcSpace/);
  });
});
