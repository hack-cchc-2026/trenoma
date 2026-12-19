import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DibujoCad, ErrorApi, LIMITE_CAD_BYTES, ResumenDibujoCad, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { afterAll, describe, expect, it } from "vitest";
import { crearApp, type Autorizar } from "../src/app.ts";
import { dibujosEnCarpeta, MAX_DIBUJOS_POR_OBRA } from "../src/cad/almacen.ts";
import { dwgADxf, versionDwg } from "../src/cad/dwg.ts";
import { decodificarDxf, ErrorCad, leerDxf, limpiarTexto } from "../src/cad/dxf.ts";
import { formatoCad, leerArchivoCad } from "../src/cad/leer.ts";
import { departamentoEjemplo, Dxf } from "./dxf-sintetico.ts";

const autorizar: Autorizar = async (authorization, roles) => {
  const m = /^Bearer ([^:]+):(\S+)$/.exec(authorization ?? "");
  if (!m) throw new ErrorSesion("sin_sesion", "Inicia sesión para continuar");
  const token: Token = { sub: "u1", nombre: "Carla (ficticia)", empresa_id: m[1]!, rol: m[2] as Rol, exp: 9999999999 };
  if (!roles.includes(token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
  return token;
};
const auth = (empresa = "emp-andes", rol = "jefa_obra") => ({ authorization: `Bearer ${empresa}:${rol}` });
const bytes = (s: string) => new TextEncoder().encode(s);
const ejemplo = () => readFileSync(new URL("../ejemplos/departamento-ejemplo.dxf", import.meta.url));
const subir = (archivo: Uint8Array, nombre: string, obra = "obra-aromos", headers = auth()) => {
  const f = new FormData();
  f.set("archivo", new File([new Uint8Array(archivo)], nombre));
  f.set("obra_id", obra);
  return { method: "POST", headers, body: f };
};
const error = async (r: Response) => ErrorApi.parse(await r.json()).error;
const datos = { empresa_id: "e", obra_id: "o", nombre: "p.dxf", subido_por: { id: "u", nombre: "U" } };

describe("lector DXF", () => {
  const leido = leerDxf(departamentoEjemplo().toString());
  const capa = (n: string) => leido.capas.find((c) => c.nombre === n)!;
  const texto = (t: string) => leido.capas.flatMap((c) => c.textos).find((x) => x.texto === t)!;

  it("lee capas, unidades y medidas del departamento de ejemplo", () => {
    expect(leido.capas.map((c) => c.nombre)).toEqual(["MUROS", "PUERTAS", "VENTANAS", "MOBILIARIO", "ELECTRICO", "TEXTOS", "COTAS", "EJES"]);
    expect(leido).toMatchObject({ unidades: "m", en_metros: true, ancho: 11, largo: 9, avisos: [] });
    expect(capa("EJES").visible).toBe(false);
    expect(capa("MUROS").visible).toBe(true);
  });

  it("expande los bloques con su giro: la puerta girada 90° barre hacia el lado correcto", () => {
    // 3 puertas × (hoja + arco). Lo de la capa 0 del bloque toma la capa del INSERT.
    expect(capa("PUERTAS").trazos).toHaveLength(6);
    // Puerta en (6,66; 4,2) girada 90°: la hoja va de la bisagra hacia x negativo en el dibujo.
    // En el plano (x desde -1, y hacia abajo desde 8): bisagra en (7,66; 3,8), punta en (6,86; 3,8).
    const hojas = capa("PUERTAS").trazos.filter((t) => t.length === 4);
    expect(hojas).toContainEqual([7.66, 3.8, 6.86, 3.8]);
  });

  it("da vuelta el eje y: lo de abajo en el dibujo queda abajo en pantalla", () => {
    expect(texto("DORMITORIO 1").y).toBeGreaterThan(texto("ESTAR COMEDOR").y);
    expect(texto("BAÑO")).toBeDefined();
    expect(texto("10,8 m²")).toBeDefined();
    // Texto a 90° contra el reloj en CAD → -90 en SVG.
    expect(texto("7,00").angulo).toBe(-90);
  });

  it("arcos, círculos y polilíneas con bulge salen en tramos", () => {
    const circulos = capa("ELECTRICO").trazos;
    expect(circulos).toHaveLength(6);
    expect(circulos[0]!.length).toBeGreaterThan(40);
    // El lavamanos (polilínea con bulge 1) es medio círculo: más de 2 vértices.
    expect(capa("MOBILIARIO").trazos.some((t) => t.length > 20 && t.length < 200)).toBe(true);
  });

  it("LWPOLYLINE cerrada, MTEXT en varias líneas y sin códigos de formato, y salta el paper space", () => {
    const d = new Dxf({ insunits: 4, acadver: "AC1015" })
      .capa("A")
      .lwpolilinea("A", [[0, 0], [1000, 0], [1000, 500]], true)
      .mtexto("A", 100, 400, 100, "{\\fArial|b1;LIVING}\\PSup. 12,5 m\\U+00B2")
      .enPapel("A", 0, 0, 99999, 99999);
    const r = leerDxf(d.toString());
    expect(r).toMatchObject({ unidades: "mm", en_metros: true, ancho: 1, largo: 0.5, acadver: "AC1015" });
    expect(r.capas[0]!.trazos[0]).toEqual([0, 0.5, 1, 0.5, 1, 0, 0, 0.5]);
    expect(r.capas[0]!.textos.map((t) => t.texto)).toEqual(["LIVING", "Sup. 12,5 m²"]);
    expect(r.avisos.join(" ")).toMatch(/paper space/);
  });

  it("deja fuera lo suelto muy lejos y lo avisa", () => {
    const d = new Dxf({ insunits: 6 }).capa("A");
    for (let i = 0; i < 30; i++) d.linea("A", i, 0, i, 1);
    d.linea("A", 50000, 50000, 50001, 50001);
    const r = leerDxf(d.toString());
    expect(r.ancho).toBe(29);
    expect(r.avisos).toContain("1 elemento muy lejos del resto del dibujo quedó fuera.");
  });

  it("avisa si el archivo no dice sus unidades", () => {
    const r = leerDxf(new Dxf().capa("A").linea("A", 0, 0, 10, 0).toString());
    expect(r).toMatchObject({ unidades: "sin unidades", en_metros: false });
    expect(r.avisos.join(" ")).toMatch(/no dice sus unidades/);
  });

  it("rechaza un DXF sin nada que dibujar", () => {
    expect(() => leerDxf(new Dxf().capa("A").toString())).toThrow(ErrorCad);
  });

  it("lee DXF antiguos en la página de códigos de Windows", () => {
    const latin1 = Uint8Array.from(new Dxf().capa("A").texto("A", 0, 0, 1, "BAÑO").toString(), (c) => c.charCodeAt(0));
    expect(leerDxf(decodificarDxf(latin1)).capas[0]!.textos[0]!.texto).toBe("BAÑO");
  });

  it("limpia los códigos especiales de AutoCAD", () => {
    expect(limpiarTexto("%%c50 a %%d90 %%p5")).toEqual(["⌀50 a °90 ±5"]);
    expect(limpiarTexto("\\A1;{\\H0.7x;\\C1;Muro} H.A.\\Pe=20")).toEqual(["Muro H.A.", "e=20"]);
  });
});

describe("formato y DWG", () => {
  it("reconoce el formato por el contenido, no por el nombre", () => {
    expect(formatoCad(bytes("AC1032\0\0\0"))).toBe("dwg");
    expect(formatoCad(ejemplo())).toBe("dxf");
    expect(formatoCad(bytes("AutoCAD Binary DXF\r\n\x1a\0"))).toBe("dxf_binario");
    expect(formatoCad(bytes("%PDF-1.7"))).toBeNull();
    expect(versionDwg(bytes("AC1015 resto"))).toBe("AC1015");
  });

  it("rechaza DWG de R12 o anteriores y versiones que no conoce, con qué hacer", async () => {
    await expect(dwgADxf(bytes("AC1009" + "\0".repeat(100)))).rejects.toThrow(/R12 o anterior.*DWG 2000/);
    await expect(dwgADxf(bytes("AC1099" + "\0".repeat(100)))).rejects.toThrow(/No se reconoce esta versión/);
  });

  it("un DWG dañado da un error claro y el conversor sigue funcionando después", async () => {
    await expect(dwgADxf(bytes("AC1032" + "\0".repeat(300)))).rejects.toThrow(/parece dañado/);
    await expect(leerArchivoCad(bytes("AC1018" + "x".repeat(300)), datos)).rejects.toThrow(ErrorCad);
  });

  it("rechaza lo que no es plano, el DXF binario y lo vacío", async () => {
    await expect(leerArchivoCad(bytes("%PDF-1.7"), datos)).rejects.toThrow(/no es un plano DWG ni DXF/);
    await expect(leerArchivoCad(bytes("AutoCAD Binary DXF\r\n\x1a\0"), datos)).rejects.toThrow(/DXF binario/);
    await expect(leerArchivoCad(new Uint8Array(), datos)).rejects.toThrow(/vacío/);
  });

  // DWG reales (por ejemplo, los de test/test-data de LibreDWG): CAD_MUESTRAS_DWG=/carpeta pnpm test.
  // No se suben al repo: son de terceros.
  const muestras = process.env.CAD_MUESTRAS_DWG;
  it.skipIf(!muestras)("lee DWG reales de la carpeta CAD_MUESTRAS_DWG", async () => {
    const archivos = readdirSync(muestras!).filter((n) => n.toLowerCase().endsWith(".dwg"));
    expect(archivos.length).toBeGreaterThan(0);
    for (const n of archivos) {
      const d = await leerArchivoCad(new Uint8Array(readFileSync(join(muestras!, n))), { ...datos, nombre: n });
      expect(d.formato, n).toBe("dwg");
      expect(d.version, n).toMatch(/^AutoCAD /);
      expect(d.capas.length, n).toBeGreaterThan(0);
    }
  }, 60_000);
});

describe("API de planos CAD", () => {
  it("la jefa sube un DXF y cualquiera de la empresa lo lista y lo ve", async () => {
    const app = crearApp({ autorizar });
    const r = await app.request("/api/plano/cad", subir(ejemplo(), "C:\\planos\\depto.dxf"));
    expect(r.status).toBe(200);
    const resumen = ResumenDibujoCad.parse(await r.json());
    expect(resumen).toMatchObject({ empresa_id: "emp-andes", obra_id: "obra-aromos", nombre: "depto.dxf", formato: "dxf", subido_por: { id: "u1" } });
    expect(resumen.capas).toContain("MUROS");

    const lista = await app.request("/api/plano/cad?obra_id=obra-aromos", { headers: auth("emp-andes", "capataz") });
    expect(ResumenDibujoCad.array().parse(await lista.json()).map((d) => d.id)).toEqual([resumen.id]);
    const visto = await app.request(`/api/plano/cad/${resumen.id}?obra_id=obra-aromos`, { headers: auth("emp-andes", "capataz") });
    expect(DibujoCad.parse(await visto.json()).capas.find((c) => c.nombre === "MUROS")!.trazos.length).toBeGreaterThan(0);
  });

  it("otra empresa no lo ve, no lo abre ni lo borra, aunque tenga el id y la obra", async () => {
    const app = crearApp({ autorizar });
    const { id } = ResumenDibujoCad.parse(await (await app.request("/api/plano/cad", subir(ejemplo(), "d.dxf"))).json());
    const otra = auth("emp-otra", "jefa_obra");
    expect(await (await app.request("/api/plano/cad?obra_id=obra-aromos", { headers: otra })).json()).toEqual([]);
    const ver = await app.request(`/api/plano/cad/${id}?obra_id=obra-aromos`, { headers: otra });
    expect(ver.status).toBe(404);
    expect((await error(ver)).codigo).toBe("no_existe");
    expect((await app.request(`/api/plano/cad/${id}?obra_id=obra-aromos`, { method: "DELETE", headers: otra })).status).toBe(404);
    // Sigue ahí para su empresa, y la jefa lo puede borrar.
    const borrar = await app.request(`/api/plano/cad/${id}?obra_id=obra-aromos`, { method: "DELETE", headers: auth() });
    expect(borrar.status).toBe(200);
    expect(await (await app.request("/api/plano/cad?obra_id=obra-aromos", { headers: auth() })).json()).toEqual([]);
  });

  it("solo jefa de obra y oficina técnica suben; sin token no hay nada", async () => {
    const app = crearApp({ autorizar });
    expect((await app.request("/api/plano/cad", subir(ejemplo(), "d.dxf", "o", auth("emp-andes", "capataz")))).status).toBe(403);
    expect((await app.request("/api/plano/cad", subir(ejemplo(), "d.dxf", "o", auth("emp-andes", "oficina_tecnica")))).status).toBe(200);
    expect((await app.request("/api/plano/cad?obra_id=o")).status).toBe(401);
  });

  it("valida el archivo, la obra y el tamaño", async () => {
    const app = crearApp({ autorizar });
    const pdf = await app.request("/api/plano/cad", subir(bytes("%PDF-1.7 ..."), "plano.dwg"));
    expect(pdf.status).toBe(400);
    expect((await error(pdf)).mensaje).toMatch(/no es un plano DWG ni DXF/);
    expect((await app.request("/api/plano/cad", subir(ejemplo(), "d.dxf", "../otra"))).status).toBe(400);
    expect((await app.request("/api/plano/cad?obra_id=..%2Fotra", { headers: auth() })).status).toBe(400);
    const grande = await app.request("/api/plano/cad", subir(new Uint8Array(LIMITE_CAD_BYTES + 512 * 1024), "grande.dwg"));
    expect(grande.status).toBe(413);
    expect((await error(grande)).mensaje).toMatch(/15 MB/);
  });

  it(`no deja más de ${MAX_DIBUJOS_POR_OBRA} planos por obra`, async () => {
    const app = crearApp({ autorizar });
    const chico = bytes(new Dxf().capa("A").linea("A", 0, 0, 1, 1).toString());
    for (let i = 0; i < MAX_DIBUJOS_POR_OBRA; i++) expect((await app.request("/api/plano/cad", subir(chico, `p${i}.dxf`))).status).toBe(200);
    const r = await app.request("/api/plano/cad", subir(chico, "uno-mas.dxf"));
    expect(r.status).toBe(409);
    expect((await error(r)).codigo).toBe("estado_invalido");
  });
});

describe("almacén en carpeta", () => {
  const raiz = mkdtempSync(join(tmpdir(), "cad-"));
  afterAll(() => rmSync(raiz, { recursive: true, force: true }));

  it("guarda, lista, abre y borra por empresa y obra, y no sale de la carpeta", async () => {
    const almacen = dibujosEnCarpeta(raiz);
    const d = await leerArchivoCad(ejemplo(), { ...datos, empresa_id: "emp-1", obra_id: "obra-1" });
    await almacen.guardar(d);
    expect((await almacen.listar("emp-1", "obra-1")).map((x) => x.id)).toEqual([d.id]);
    expect(await almacen.listar("emp-2", "obra-1")).toEqual([]);
    expect((await almacen.buscar("emp-1", "obra-1", d.id))?.capas.length).toBe(d.capas.length);
    expect(await almacen.buscar("emp-2", "obra-1", d.id)).toBeNull();
    expect(await almacen.buscar("emp-1", "obra-1", "../../x")).toBeNull();
    await expect(almacen.listar("emp-1", "../obra-1")).resolves.toEqual([]);
    expect((await almacen.borrar("emp-1", "obra-1", d.id))?.id).toBe(d.id);
    expect(await almacen.listar("emp-1", "obra-1")).toEqual([]);
  });
});
