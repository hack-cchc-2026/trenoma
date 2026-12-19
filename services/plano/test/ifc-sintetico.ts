/**
 * Modelos IFC4 mínimos escritos a mano para las pruebas (no usamos archivos de terceros).
 * Cada pieza es una caja: un rectángulo extruido con centro (x, y) en metros, cota z y alto h.
 */
import { deflateRawSync } from "node:zlib";

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  largo: number;
  h: number;
  /** Altura sobre el piso donde parte (0 si se omite). */
  z?: number;
}

export interface PisoSintetico {
  nombre: string;
  cota: number;
  espacios?: (Caja & { nombre: string; nombreLargo: string })[];
  muros?: (Caja & { externo?: boolean })[];
  puertas?: Caja[];
  /** Con `sistema` (3.25), la tubería va a un IfcDistributionSystem con ese PredefinedType. */
  tuberias?: (Caja & { sistema?: string })[];
  cables?: Caja[];
  /** 3.25 · Equipos de instalaciones: clase IFC4 («IFCSANITARYTERMINAL»), nombre y PredefinedType. */
  equipos?: (Caja & { clase: string; nombre: string; predef?: string })[];
}

export function ifcSintetico(pisos: PisoSintetico[]): string {
  const lineas: string[] = [];
  let n = 0;
  const e = (texto: string) => {
    lineas.push(`#${++n}=${texto};`);
    return `#${n}`;
  };
  let g = 0;
  const guid = () => `'${(++g).toString(36).padStart(22, "0")}'`;
  const f = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));

  const origen = e("IFCCARTESIANPOINT((0.,0.,0.))");
  const ejes = e(`IFCAXIS2PLACEMENT3D(${origen},$,$)`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ejes},$)`);
  const metro = e("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
  const m2 = e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)");
  const unidades = e(`IFCUNITASSIGNMENT((${metro},${m2}))`);
  const proyecto = e(`IFCPROJECT(${guid()},$,'Casa de prueba',$,$,$,$,(${ctx}),${unidades})`);
  const lugarEdificio = e(`IFCLOCALPLACEMENT($,${ejes})`);
  const edificio = e(`IFCBUILDING(${guid()},$,'Edificio',$,$,${lugarEdificio},$,$,.ELEMENT.,$,$,$)`);
  e(`IFCRELAGGREGATES(${guid()},$,$,$,${proyecto},(${edificio}))`);
  const arriba = e("IFCDIRECTION((0.,0.,1.))");
  const centro2d = e("IFCCARTESIANPOINT((0.,0.))");
  const ejes2d = e(`IFCAXIS2PLACEMENT2D(${centro2d},$)`);

  const caja = (c: Caja, cota: number) => {
    const p = e(`IFCCARTESIANPOINT((${f(c.x)},${f(c.y)},${f(cota + (c.z ?? 0))}))`);
    const lugar = e(`IFCLOCALPLACEMENT(${lugarEdificio},${e(`IFCAXIS2PLACEMENT3D(${p},$,$)`)})`);
    const perfil = e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ejes2d},${f(c.ancho)},${f(c.largo)})`);
    const solido = e(`IFCEXTRUDEDAREASOLID(${perfil},${ejes},${arriba},${f(c.h)})`);
    const rep = e(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solido}))`);
    return { lugar, forma: e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`) };
  };

  const idsPisos: string[] = [];
  for (const piso of pisos) {
    const lugar = e(`IFCLOCALPLACEMENT(${lugarEdificio},${ejes})`);
    const id = e(`IFCBUILDINGSTOREY(${guid()},$,'${piso.nombre}',$,$,${lugar},$,$,.ELEMENT.,${f(piso.cota)})`);
    idsPisos.push(id);
    const espacios = (piso.espacios ?? []).map((s) => {
      const { lugar, forma } = caja(s, piso.cota);
      return e(`IFCSPACE(${guid()},$,'${s.nombre}',$,$,${lugar},${forma},'${s.nombreLargo}',.ELEMENT.,.SPACE.,$)`);
    });
    if (espacios.length) e(`IFCRELAGGREGATES(${guid()},$,$,$,${id},(${espacios.join(",")}))`);
    const contenidos: string[] = [];
    for (const m of piso.muros ?? []) {
      const { lugar, forma } = caja(m, piso.cota);
      const muro = e(`IFCWALL(${guid()},$,'Muro',$,$,${lugar},${forma},$,.STANDARD.)`);
      contenidos.push(muro);
      if (m.externo !== undefined) {
        const prop = e(`IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.${m.externo ? "T" : "F"}.),$)`);
        const pset = e(`IFCPROPERTYSET(${guid()},$,'Pset_WallCommon',$,(${prop}))`);
        e(`IFCRELDEFINESBYPROPERTIES(${guid()},$,$,$,(${muro}),${pset})`);
      }
    }
    for (const p of piso.puertas ?? []) {
      const { lugar, forma } = caja(p, piso.cota);
      contenidos.push(e(`IFCDOOR(${guid()},$,'Puerta',$,$,${lugar},${forma},$,${f(p.h)},${f(p.ancho)},.DOOR.,.SINGLE_SWING_LEFT.,$)`));
    }
    for (const t of piso.tuberias ?? []) {
      const { lugar, forma } = caja(t, piso.cota);
      const tubo = e(`IFCPIPESEGMENT(${guid()},$,'Tubo',$,$,${lugar},${forma},$,.RIGIDSEGMENT.)`);
      contenidos.push(tubo);
      if (t.sistema) {
        const sistema = e(`IFCDISTRIBUTIONSYSTEM(${guid()},$,'Sistema 1',$,$,$,.${t.sistema}.)`);
        e(`IFCRELASSIGNSTOGROUP(${guid()},$,$,$,(${tubo}),$,${sistema})`);
      }
    }
    for (const q of piso.equipos ?? []) {
      const { lugar, forma } = caja(q, piso.cota);
      contenidos.push(e(`${q.clase}(${guid()},$,'${q.nombre}',$,$,${lugar},${forma},$,${q.predef ? `.${q.predef}.` : "$"})`));
    }
    for (const t of piso.cables ?? []) {
      const { lugar, forma } = caja(t, piso.cota);
      contenidos.push(e(`IFCCABLESEGMENT(${guid()},$,'Cable',$,$,${lugar},${forma},$,.CABLESEGMENT.)`));
    }
    if (contenidos.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},$,$,$,(${contenidos.join(",")}),${id})`);
  }
  e(`IFCRELAGGREGATES(${guid()},$,$,$,${edificio},(${idsPisos.join(",")}))`);

  return [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('prueba.ifc','2026-12-19T00:00:00',(''),(''),'','','');",
    "FILE_SCHEMA(('IFC4'));",
    "ENDSEC;",
    "DATA;",
    ...lineas,
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
}

/** Muros perimetrales de un rectángulo [x0,x1]×[y0,y1] de espesor 0.2 m, más muros interiores en x dados. */
export function murosDeCaja(x0: number, y0: number, x1: number, y1: number, h: number, interiores: number[] = []): Caja[] {
  const e = 0.2;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return [
    { x: cx, y: y0, ancho: x1 - x0 + e, largo: e, h },
    { x: cx, y: y1, ancho: x1 - x0 + e, largo: e, h },
    { x: x0, y: cy, ancho: e, largo: y1 - y0 + e, h },
    { x: x1, y: cy, ancho: e, largo: y1 - y0 + e, h },
    ...interiores.map((x) => ({ x, y: cy, ancho: e, largo: y1 - y0, h })),
  ];
}

/** Un .zip con un solo archivo comprimido con deflate (lo que trae un .ifczip). */
export function zipDeUno(nombre: string, contenido: string): Uint8Array {
  const datos = Buffer.from(contenido, "latin1");
  const comprimido = deflateRawSync(datos);
  const nom = Buffer.from(nombre);
  const crc = crc32(datos);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comprimido.length, 18);
  local.writeUInt32LE(datos.length, 22);
  local.writeUInt16LE(nom.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(comprimido.length, 20);
  central.writeUInt32LE(datos.length, 24);
  central.writeUInt16LE(nom.length, 28);
  const inicioCentral = local.length + nom.length + comprimido.length;
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(1, 8);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(central.length + nom.length, 12);
  fin.writeUInt32LE(inicioCentral, 16);
  return new Uint8Array(Buffer.concat([local, nom, comprimido, central, nom, fin]));
}

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
