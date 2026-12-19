/** 3.25 · Instalaciones eléctricas, sanitarias y de clima desde un CAD: tipo y recinto de cada una. */
import { readFileSync } from "node:fs";
import { instalacionesPorRecinto, Plano } from "@trenoma/contracts";
import { describe, expect, it } from "vitest";
import type { Rol, Token } from "@trenoma/contracts";
import { crearApp, type Autorizar } from "../src/app.ts";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { departamentoInstalaciones, Dxf } from "./dxf-sintetico.ts";

const datos = { empresa_id: "emp-andes", obra_id: "obra-1", nombre: "p.dxf", subido_por: { id: "u", nombre: "U" } };
const leer = (d: Dxf) => leerArchivoCad(new TextEncoder().encode(d.toString()), datos);

describe("símbolos del CAD", () => {
  it("el lector guarda cada bloque insertado con su caja", async () => {
    const dibujo = await leer(departamentoInstalaciones());
    const enchufes = dibujo.capas.find((c) => c.nombre === "E-ENCHUFES")!.simbolos!;
    expect(enchufes).toHaveLength(8);
    expect(enchufes[0]).toMatchObject({ bloque: "ENCHUFE", anidado: 0 });
    expect(enchufes[0]!.ancho).toBeCloseTo(0.2, 3);
    // La capa de artefactos (que va a «No usar») igual trae sus símbolos.
    expect(dibujo.capas.find((c) => c.nombre === "A-ARTEFACTOS")!.simbolos!.map((s) => s.bloque).sort()).toEqual(["DUCHA", "LAVADORA", "LAVAMANOS", "LAVAPLATOS", "WC"]);
  });
});

describe("departamento de ejemplo con instalaciones", async () => {
  const archivo = readFileSync(new URL("../ejemplos/depto-instalaciones.dxf", import.meta.url), "utf8");
  const { plano, avisos } = planoDesdeCad(await leer(departamentoInstalaciones()), { obra_id: "obra-1" });
  const nombre = (id: string) => plano.recintos.find((r) => r.id === id)!.nombre;
  const de = (capa: string) => plano.capas.find((c) => c.id === capa)?.elementos ?? [];
  const equipos = (capa: string, tipo: string) => de(capa).filter((e) => e.forma === "poligono" && e.tipo === tipo);

  it("el archivo de ejemplo está al día con el generador", () => {
    expect(archivo).toBe(departamentoInstalaciones().toString());
  });

  it("reconoce equipos por el nombre del bloque, también en la capa de artefactos", () => {
    expect(equipos("electrica", "Luminaria")).toHaveLength(6);
    expect(equipos("electrica", "Enchufe")).toHaveLength(8);
    expect(equipos("electrica", "Interruptor")).toHaveLength(3);
    expect(equipos("electrica", "Tablero eléctrico")).toHaveLength(1);
    for (const t of ["WC", "Lavamanos", "Ducha", "Lavaplatos", "Lavadero", "Calefont o termo"]) expect(equipos("sanitaria", t), t).toHaveLength(1);
    expect(equipos("clima", "Equipo de aire acondicionado")).toHaveLength(1);
    expect(equipos("clima", "Rejilla o difusor")).toHaveLength(1);
    // La cama es un mueble: no es instalación.
    expect(plano.capas.flatMap((c) => c.elementos).some((e) => /cama/i.test(e.tipo ?? ""))).toBe(false);
    expect(avisos[0]).toMatch(/^Instalaciones reconocidas, cada una en su recinto: Enchufe \(8\), Luminaria \(6\)/);
  });

  it("los dibujos de los símbolos no quedan también como líneas sueltas", () => {
    expect(de("electrica").filter((e) => e.forma === "linea")).toHaveLength(5);
  });

  it("da tipo a las redes por su capa y, si la capa no dice, por el texto que va al lado", () => {
    const redes = (tipo: string) => de("sanitaria").filter((e) => e.forma === "linea" && e.tipo === tipo).length;
    expect(redes("Agua fría")).toBe(3);
    expect(redes("Agua caliente")).toBe(2);
    // 2 de la capa IS-ALC y 1 de «INST SANITARIA», que solo dice «ALC Ø110 PVC» en su texto.
    expect(redes("Alcantarillado")).toBe(3);
    expect(de("clima").find((e) => e.forma === "linea")?.tipo).toBe("Ducto de extracción");
    expect(de("electrica").filter((e) => e.tipo === "Circuito de alumbrado")).toHaveLength(3);
  });

  it("ubica cada instalación en su recinto", () => {
    expect(nombre(equipos("sanitaria", "WC")[0]!.recintos![0]!)).toBe("Baño");
    expect(nombre(equipos("sanitaria", "Lavaplatos")[0]!.recintos![0]!)).toBe("Cocina");
    expect(nombre(equipos("sanitaria", "Lavadero")[0]!.recintos![0]!)).toBe("Logia");
    expect(nombre(equipos("clima", "Equipo de aire acondicionado")[0]!.recintos![0]!)).toBe("Estar comedor");
    expect(nombre(equipos("clima", "Rejilla o difusor")[0]!.recintos![0]!)).toBe("Baño");
    // Todas quedaron en algún recinto.
    const todas = plano.capas.filter((c) => ["electrica", "sanitaria", "clima", "gas"].includes(c.id)).flatMap((c) => c.elementos);
    expect(todas.every((e) => e.recintos && e.recintos.length > 0)).toBe(true);
    // Una cañería que cruza un muro está en los dos recintos.
    expect(de("sanitaria").some((e) => e.forma === "linea" && (e.recintos?.length ?? 0) >= 2)).toBe(true);
  });

  it("reconoce la red de gas como especialidad propia, con medidor, llave y cocina", () => {
    expect(de("gas").map((e) => e.tipo).sort()).toEqual(["Cocina a gas", "Gas natural", "Llave de gas", "Medidor de gas"]);
    expect(nombre(equipos("gas", "Medidor de gas")[0]!.recintos![0]!)).toBe("Logia");
    expect(nombre(equipos("gas", "Cocina a gas")[0]!.recintos![0]!)).toBe("Cocina");
    // La red solo dice «GN Ø20 Cu» en su texto; recorre la logia y la cocina.
    expect(de("gas").find((e) => e.forma === "linea")!.recintos!.map(nombre).sort()).toEqual(["Cocina", "Logia"]);
  });

  it("resume por recinto qué hay de cada especialidad", () => {
    const bano = plano.recintos.find((r) => r.nombre === "Baño")!;
    const resumen = instalacionesPorRecinto(plano).get(bano.id)!;
    expect(resumen.map((s) => s.especialidad)).toEqual(["electrica", "sanitaria", "clima"]);
    const sanitaria = resumen.find((s) => s.especialidad === "sanitaria")!;
    expect(sanitaria.equipos.map((e) => e.tipo).sort()).toEqual(["Ducha", "Lavamanos", "WC"]);
    expect(sanitaria.redes.map((r) => r.tipo)).toEqual(expect.arrayContaining(["Agua fría", "Agua caliente", "Alcantarillado"]));
  });

  it("el plano cumple el contrato y los equipos tienen su altura", () => {
    expect(Plano.safeParse(plano).success).toBe(true);
    const lum = equipos("electrica", "Luminaria")[0]!;
    expect(lum.base).toBeGreaterThan(2);
    const enchufe = equipos("electrica", "Enchufe")[0]!;
    expect(enchufe.base).toBeCloseTo(0.3, 3);
  });
});

describe("figuras sueltas y nombres de capa", () => {
  it("un círculo chico en la capa de alumbrado es una luminaria; uno grande no", async () => {
    const d = new Dxf({ insunits: 6 }).capa("MUROS").capa("RECINTOS").capa("ILUMINACION");
    d.rectangulo("MUROS", 0, 0, 5, 4).rectangulo("RECINTOS", 0, 0, 5, 4);
    d.circulo("ILUMINACION", 2.5, 2, 0.15).circulo("ILUMINACION", 2.5, 2, 0.1).circulo("ILUMINACION", 1, 1, 1.5);
    const { plano } = planoDesdeCad(await leer(d), { obra_id: "obra-1" });
    const ele = plano.capas.find((c) => c.id === "electrica")!.elementos;
    // Los dos círculos concéntricos son la misma luminaria; el de 3 m es un trazo del circuito.
    expect(ele.filter((e) => e.forma === "poligono").map((e) => e.tipo)).toEqual(["Luminaria"]);
    expect(ele.filter((e) => e.forma === "linea").map((e) => e.tipo)).toEqual(["Circuito de alumbrado"]);
  });

  it("bloques de un plano metido entero en otro bloque: se toman los de adentro, no la planta", async () => {
    const d = new Dxf({ insunits: 6 }).capa("A-MUROS").capa("RECINTOS").capa("E-ENCHUFES");
    d.bloque("ENCHUFE", [0, 0], (b) => b.rectangulo("0", -0.1, -0.05, 0.2, 0.1));
    d.bloque("PLANTA", [0, 0], (b) => b.rectangulo("A-MUROS", 0, 0, 6, 4).rectangulo("RECINTOS", 0, 0, 6, 4).insertar("E-ENCHUFES", "ENCHUFE", 1, 1).insertar("E-ENCHUFES", "ENCHUFE", 5, 3));
    d.insertar("A-MUROS", "PLANTA", 0, 0);
    const { plano } = planoDesdeCad(await leer(d), { obra_id: "obra-1" });
    const ele = plano.capas.find((c) => c.id === "electrica")!.elementos;
    expect(ele.map((e) => e.tipo)).toEqual(["Enchufe", "Enchufe"]);
  });
});

describe("instalaciones desde un modelo IFC", async () => {
  const { ifcSintetico } = await import("./ifc-sintetico.ts");
  const { leerIfc } = await import("../src/ifc.ts");
  const { planoDesdeModelo } = await import("../src/modelo.ts");
  // Living (0-5 m) y baño (5-8 m): un WC y un lavamanos en el baño, una luminaria y una rejilla en el living,
  // una tubería de agua fría (por su sistema) que va del living al baño y una sin sistema.
  const ifc = ifcSintetico([
    {
      nombre: "Planta baja",
      cota: 0,
      espacios: [
        { nombre: "101", nombreLargo: "Living", x: 2.5, y: 2.5, ancho: 4.8, largo: 4.8, h: 2.5 },
        { nombre: "102", nombreLargo: "Baño", x: 6.5, y: 2.5, ancho: 2.8, largo: 4.8, h: 2.5 },
      ],
      tuberias: [
        { x: 4.5, y: 4, ancho: 6, largo: 0.05, h: 0.05, z: 0.3, sistema: "DOMESTICCOLDWATER" },
        { x: 3, y: 0.5, ancho: 4, largo: 0.04, h: 0.04, z: 0.3, sistema: "GAS" },
        { x: 6.5, y: 1, ancho: 2, largo: 0.1, h: 0.1, z: 0 },
      ],
      equipos: [
        { clase: "IFCSANITARYTERMINAL", nombre: "Artefacto 1", predef: "TOILETPAN", x: 7.4, y: 1, ancho: 0.4, largo: 0.6, h: 0.4 },
        { clase: "IFCSANITARYTERMINAL", nombre: "Lavamanos 50 cm", x: 6, y: 1, ancho: 0.5, largo: 0.4, h: 0.2, z: 0.6 },
        { clase: "IFCLIGHTFIXTURE", nombre: "Plafón", x: 2.5, y: 2.5, ancho: 0.3, largo: 0.3, h: 0.08, z: 2.4 },
        { clase: "IFCAIRTERMINAL", nombre: "Difusor", x: 1, y: 1, ancho: 0.3, largo: 0.3, h: 0.05, z: 2.45 },
        { clase: "IFCBURNER", nombre: "Encimera", x: 4.5, y: 1, ancho: 0.6, largo: 0.6, h: 0.1, z: 0.9 },
      ],
    },
  ]);
  const { plano } = planoDesdeModelo(await leerIfc(new TextEncoder().encode(ifc)), { empresa_id: "emp-andes", obra_id: "obra-casa" });
  const nombre = (id: string | undefined) => plano.recintos.find((r) => r.id === id)?.nombre;
  const de = (capa: string) => plano.capas.find((c) => c.id === capa)?.elementos ?? [];

  it("da tipo por la clase, el PredefinedType, el nombre y el sistema", () => {
    expect(de("sanitaria").map((e) => e.tipo).sort()).toEqual(["Agua fría", "Cañería", "Lavamanos", "WC"]);
    expect(de("electrica").map((e) => e.tipo)).toEqual(["Luminaria"]);
    expect(de("clima").map((e) => e.tipo)).toEqual(["Rejilla o difusor"]);
    // La tubería del sistema de gas va a la capa gas, no a sanitaria.
    expect(de("gas").map((e) => e.tipo).sort()).toEqual(["Artefacto a gas", "Red de gas"]);
  });

  it("ubica cada una en su recinto", () => {
    const sanit = de("sanitaria");
    expect(nombre(sanit.find((e) => e.tipo === "WC")!.recintos![0])).toBe("Baño");
    expect(nombre(sanit.find((e) => e.tipo === "Lavamanos")!.recintos![0])).toBe("Baño");
    expect(sanit.find((e) => e.tipo === "Agua fría")!.recintos!.map(nombre)).toEqual(["Living", "Baño"]);
    expect(nombre(de("electrica")[0]!.recintos![0])).toBe("Living");
  });
});

describe("guardar un plano editado", () => {
  const autorizar: Autorizar = async () => ({ sub: "u1", nombre: "Carla (ficticia)", empresa_id: "emp-andes", rol: "jefa_obra" as Rol, exp: 9999999999 }) satisfies Token;
  it("PUT /api/plano vuelve a ubicar las instalaciones en sus recintos", async () => {
    const app = crearApp({ autorizar });
    const { plano } = planoDesdeCad(await leer(departamentoInstalaciones()), { obra_id: "obra-1" });
    const json = { "content-type": "application/json", authorization: "Bearer x" };
    expect((await app.request("/api/plano", { method: "PUT", headers: json, body: JSON.stringify(plano) })).status).toBe(404);
    // Primero un plano en la obra; después se edita: el WC pierde su recinto y el lavaplatos se mueve al baño.
    await app.request("/api/plano", { method: "POST", headers: json, body: JSON.stringify({ obra_id: "obra-1", recintos: [{ codigo: "A", nombre: "A", nivel: 1, m2: 10 }] }) });
    const bano = plano.recintos.find((r) => r.nombre === "Baño")!;
    const editado = {
      ...plano,
      capas: plano.capas.map((c) => ({
        ...c,
        elementos: c.elementos.map((e) =>
          e.tipo === "WC" ? { ...e, recintos: [] } : e.tipo === "Lavaplatos" && e.forma === "poligono" ? { ...e, puntos: e.puntos.map((p) => ({ x: p.x - 1.5, y: p.y - 5 })) } : e,
        ),
      })),
    };
    const r = await app.request("/api/plano", { method: "PUT", headers: json, body: JSON.stringify(editado) });
    expect(r.status).toBe(200);
    const guardado = Plano.parse(await r.json());
    const sanit = guardado.capas.find((c) => c.id === "sanitaria")!.elementos;
    expect(sanit.find((e) => e.tipo === "WC")!.recintos).toEqual([bano.id]);
    expect(sanit.find((e) => e.tipo === "Lavaplatos")!.recintos).toEqual([bano.id]);
  });
});

describe("plano de arquitectura sin planos de especialidades (cocina de un restorán)", () => {
  it("toma equipos por su rótulo y por su bloque, y no duplica el que tiene los dos", async () => {
    const d = new Dxf({ insunits: 6 }).capa("A-MUROS").capa("A-TEXTOS").capa("A-EQUIPOS").capa("CR-A-CANCELERÍA");
    d.bloque("tarja 3", [0, 0], (b) => b.rectangulo("0", -0.5, -0.3, 1, 0.6));
    d.rectangulo("A-MUROS", 0, 0, 8, 5).linea("A-MUROS", 4, 0, 4, 5);
    // Fachada de vidrio en vez de muro: igual cierra el comedor.
    d.linea("A-MUROS", 8, 0, 12, 0).linea("A-MUROS", 12, 0, 12, 5).linea("CR-A-CANCELERÍA", 8, 5, 12, 5);
    d.texto("A-TEXTOS", 1.5, 4, 0.2, "cocina").texto("A-TEXTOS", 9.5, 2.5, 0.2, "comedor");
    // Freidora y refri dibujadas en A-EQUIPOS, con su rótulo encima; la tarja es bloque y además tiene rótulo.
    d.rectangulo("A-EQUIPOS", 0.5, 0.5, 0.8, 0.7).texto("A-TEXTOS", 0.6, 0.8, 0.1, "freidora");
    d.rectangulo("A-EQUIPOS", 2.5, 0.5, 0.8, 0.8).texto("A-TEXTOS", 2.6, 0.9, 0.1, "refri");
    d.insertar("A-EQUIPOS", "tarja 3", 6, 1).texto("A-TEXTOS", 5.8, 1, 0.1, "tarja");
    // Un texto largo con números no es un rótulo de equipo.
    d.texto("A-TEXTOS", 6, 3, 0.1, "plancha yeso 15 mm");
    const { plano, avisos } = planoDesdeCad(await leer(d), { obra_id: "obra-1" });
    const tipos = plano.capas.flatMap((c) => c.elementos.filter((e) => e.tipo).map((e) => `${c.id}:${e.tipo}`)).sort();
    expect(tipos).toEqual(["electrica:Equipo de refrigeración", "gas:Equipo de cocción", "sanitaria:Lavaplatos"]);
    // La freidora tomó la forma de su dibujo (80 × 70 cm), no el cuadrado por defecto.
    const freidora = plano.capas.find((c) => c.id === "gas")!.elementos[0]!;
    const xs = freidora.puntos.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.8, 2);
    expect(avisos.some((a) => /2 equipos salieron de su rótulo/.test(a))).toBe(true);
    expect(avisos.some((a) => /no dice si son a gas o eléctricos/.test(a))).toBe(true);
    // A-EQUIPOS no se usa como muros: el comedor y la cocina quedan como recintos enteros.
    expect(plano.recintos.length).toBe(3);
    expect(plano.recintos.find((r) => r.nombre === "comedor")?.m2).toBeCloseTo(20, 0);
  });
});
