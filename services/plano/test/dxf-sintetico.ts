/**
 * DXF de texto escritos a mano para las pruebas y para el ejemplo ficticio (`ejemplos/departamento-ejemplo.dxf`).
 * Formato R12 (AC1009) más $INSUNITS, que abren AutoCAD, LibreCAD, QCAD y dxf-parser.
 */

type Par = [number, string | number];

const fmt = (v: string | number) => (typeof v === "number" ? (Number.isInteger(v) ? `${v}.0` : String(Math.round(v * 1e6) / 1e6)) : v);

export class Dxf {
  private capas: { nombre: string; color: number; apagada: boolean }[] = [];
  private bloques: { nombre: string; base: [number, number]; pares: Par[] }[] = [];
  private entidades: Par[] = [];
  private actual: Par[] = this.entidades;

  private readonly opciones: { insunits?: number; acadver?: string };

  constructor(opciones: { insunits?: number; acadver?: string } = {}) {
    this.opciones = opciones;
  }

  capa(nombre: string, color = 7, apagada = false) {
    this.capas.push({ nombre, color, apagada });
    return this;
  }

  /** Lo que se agregue dentro de `dibujar` va al bloque. */
  bloque(nombre: string, base: [number, number], dibujar: (d: this) => void) {
    const pares: Par[] = [];
    const antes = this.actual;
    this.actual = pares;
    dibujar(this);
    this.actual = antes;
    this.bloques.push({ nombre, base, pares });
    return this;
  }

  private ent(tipo: string, capa: string, pares: Par[]) {
    this.actual.push([0, tipo], [8, capa], ...pares);
    return this;
  }

  linea(capa: string, x1: number, y1: number, x2: number, y2: number) {
    return this.ent("LINE", capa, [[10, x1], [20, y1], [30, 0], [11, x2], [21, y2], [31, 0]]);
  }

  /** Polilínea R12: vértices [x, y] o [x, y, bulge]. */
  polilinea(capa: string, vertices: ([number, number] | [number, number, number])[], cerrada = false) {
    this.ent("POLYLINE", capa, [[66, 1], [10, 0], [20, 0], [30, 0], [70, cerrada ? 1 : 0]]);
    for (const [x, y, b] of vertices) this.actual.push([0, "VERTEX"], [8, capa], [10, x], [20, y], [30, 0], ...(b ? ([[42, b]] as Par[]) : []));
    this.actual.push([0, "SEQEND"], [8, capa]);
    return this;
  }

  /** Polilínea liviana (R13 en adelante), para probar ese camino. */
  lwpolilinea(capa: string, vertices: [number, number][], cerrada = false) {
    return this.ent("LWPOLYLINE", capa, [[90, vertices.length], [70, cerrada ? 1 : 0], ...vertices.flatMap(([x, y]): Par[] => [[10, x], [20, y]])]);
  }

  rectangulo(capa: string, x: number, y: number, ancho: number, largo: number) {
    return this.polilinea(capa, [[x, y], [x + ancho, y], [x + ancho, y + largo], [x, y + largo]], true);
  }

  circulo(capa: string, x: number, y: number, r: number) {
    return this.ent("CIRCLE", capa, [[10, x], [20, y], [30, 0], [40, r]]);
  }

  /** Ángulos en grados, contra el reloj. */
  arco(capa: string, x: number, y: number, r: number, desde: number, hasta: number) {
    return this.ent("ARC", capa, [[10, x], [20, y], [30, 0], [40, r], [50, desde], [51, hasta]]);
  }

  texto(capa: string, x: number, y: number, alto: number, texto: string, angulo = 0) {
    return this.ent("TEXT", capa, [[10, x], [20, y], [30, 0], [40, alto], [1, texto], ...(angulo ? ([[50, angulo]] as Par[]) : [])]);
  }

  /** MTEXT (R13 en adelante): `\P` es salto de línea. */
  mtexto(capa: string, x: number, y: number, alto: number, texto: string) {
    return this.ent("MTEXT", capa, [[10, x], [20, y], [30, 0], [40, alto], [1, texto]]);
  }

  insertar(capa: string, bloque: string, x: number, y: number, opciones: { giro?: number; escala?: [number, number] } = {}) {
    const [sx, sy] = opciones.escala ?? [1, 1];
    return this.ent("INSERT", capa, [[2, bloque], [10, x], [20, y], [30, 0], [41, sx], [42, sy], [43, 1], [50, opciones.giro ?? 0]]);
  }

  /** INSERT en matriz: `columnas` × `filas` copias del bloque, separadas `dx` y `dy`. */
  matriz(capa: string, bloque: string, x: number, y: number, columnas: number, filas: number, dx: number, dy: number) {
    return this.ent("INSERT", capa, [[2, bloque], [10, x], [20, y], [30, 0], [70, columnas], [71, filas], [44, dx], [45, dy]]);
  }

  /** Para probar que el paper space se salta. */
  enPapel(capa: string, x1: number, y1: number, x2: number, y2: number) {
    this.actual.push([0, "LINE"], [67, 1], [8, capa], [10, x1], [20, y1], [30, 0], [11, x2], [21, y2], [31, 0]);
    return this;
  }

  toString(): string {
    const p: Par[] = [[0, "SECTION"], [2, "HEADER"], [9, "$ACADVER"], [1, this.opciones.acadver ?? "AC1009"]];
    if (this.opciones.insunits !== undefined) p.push([9, "$INSUNITS"], [70, this.opciones.insunits]);
    p.push([0, "ENDSEC"]);
    p.push([0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LAYER"], [70, this.capas.length]);
    for (const c of this.capas) p.push([0, "LAYER"], [2, c.nombre], [70, 0], [62, c.apagada ? -c.color : c.color], [6, "CONTINUOUS"]);
    p.push([0, "ENDTAB"], [0, "ENDSEC"]);
    p.push([0, "SECTION"], [2, "BLOCKS"]);
    for (const b of this.bloques) {
      p.push([0, "BLOCK"], [8, "0"], [2, b.nombre], [70, 0], [10, b.base[0]], [20, b.base[1]], [30, 0], [3, b.nombre], ...b.pares, [0, "ENDBLK"], [8, "0"]);
    }
    p.push([0, "ENDSEC"]);
    p.push([0, "SECTION"], [2, "ENTITIES"], ...this.entidades, [0, "ENDSEC"], [0, "EOF"]);
    return p.map(([c, v]) => `${String(c).padStart(3)}\r\n${fmt(v)}`).join("\r\n") + "\r\n";
  }
}

/**
 * Departamento ficticio de 9 × 7 m, en metros: muros, puertas (un bloque insertado girado), ventanas,
 * muebles, enchufes, textos de recintos, cotas y una capa de ejes apagada.
 */
export function departamentoEjemplo(): Dxf {
  const d = new Dxf({ insunits: 6 })
    .capa("MUROS", 7)
    .capa("PUERTAS", 3)
    .capa("VENTANAS", 4)
    .capa("MOBILIARIO", 8)
    .capa("ELECTRICO", 1)
    .capa("TEXTOS", 7)
    .capa("COTAS", 2)
    .capa("EJES", 9, true);

  // Puerta de 0,8 m: hoja y barrido, con la base en la bisagra.
  d.bloque("PUERTA-80", [0, 0], (b) => b.linea("0", 0, 0, 0, 0.8).arco("0", 0, 0, 0.8, 0, 90));

  // Muros: contorno exterior (20 cm) y tabiques.
  d.rectangulo("MUROS", 0, 0, 9, 7).rectangulo("MUROS", 0.2, 0.2, 8.6, 6.6);
  d.linea("MUROS", 4, 0.2, 4, 3.4).linea("MUROS", 4.12, 0.2, 4.12, 3.4);
  d.linea("MUROS", 0.2, 3.4, 3.1, 3.4).linea("MUROS", 0.2, 3.52, 3.1, 3.52);
  d.linea("MUROS", 4.12, 3.4, 8.8, 3.4).linea("MUROS", 4.12, 3.52, 5.4, 3.52);
  d.linea("MUROS", 6.2, 3.52, 8.8, 3.52);
  d.linea("MUROS", 6.6, 3.52, 6.6, 6.8).linea("MUROS", 6.72, 3.52, 6.72, 6.8);

  // Puertas: acceso, dormitorios y baño.
  d.insertar("PUERTAS", "PUERTA-80", 3.1, 3.46, { giro: 0 });
  d.insertar("PUERTAS", "PUERTA-80", 5.4, 3.46, { giro: 0 });
  d.insertar("PUERTAS", "PUERTA-80", 6.66, 4.2, { giro: 90 });

  // Ventanas: dos líneas en el vano.
  for (const [x1, x2] of [[1, 2.8], [5, 7.4]] as const) d.linea("VENTANAS", x1, 0.07, x2, 0.07).linea("VENTANAS", x1, 0.13, x2, 0.13);
  d.linea("VENTANAS", 1, 6.87, 3.4, 6.87).linea("VENTANAS", 1, 6.93, 3.4, 6.93);

  // Muebles: camas, mesa con sillas y artefactos del baño (lavamanos con bulge).
  d.rectangulo("MOBILIARIO", 1, 0.6, 1.5, 2).rectangulo("MOBILIARIO", 5.2, 0.6, 1.4, 1.9);
  d.circulo("MOBILIARIO", 2, 5.2, 0.6);
  for (const [x, y] of [[2, 4.3], [2, 6.1], [1.1, 5.2], [2.9, 5.2]] as const) d.circulo("MOBILIARIO", x, y, 0.2);
  d.rectangulo("MOBILIARIO", 7.6, 6.1, 0.7, 0.45);
  d.polilinea("MOBILIARIO", [[7.2, 4], [8.2, 4, 1], [7.2, 4]], false);

  // Enchufes.
  for (const [x, y] of [[0.35, 1.6], [3.85, 2.2], [4.3, 1.2], [8.65, 2], [0.35, 4.6], [6.45, 6.4]] as const) d.circulo("ELECTRICO", x, y, 0.08);

  // Recintos.
  d.texto("TEXTOS", 1.2, 2.9, 0.22, "DORMITORIO 1").texto("TEXTOS", 1.2, 2.6, 0.16, "10,8 m²");
  d.texto("TEXTOS", 4.8, 2.9, 0.22, "DORMITORIO 2").texto("TEXTOS", 4.8, 2.6, 0.16, "13,9 m²");
  d.texto("TEXTOS", 3.6, 5.6, 0.22, "ESTAR COMEDOR").texto("TEXTOS", 3.6, 5.3, 0.16, "20,3 m²");
  d.texto("TEXTOS", 7.1, 5, 0.22, "BAÑO").texto("TEXTOS", 7.1, 4.7, 0.16, "6,4 m²");

  // Cotas generales.
  d.linea("COTAS", 0, -0.6, 9, -0.6).linea("COTAS", 0, -0.45, 0, -0.75).linea("COTAS", 9, -0.45, 9, -0.75).texto("COTAS", 4.2, -0.5, 0.18, "9,00");
  d.linea("COTAS", -0.6, 0, -0.6, 7).linea("COTAS", -0.45, 0, -0.75, 0).linea("COTAS", -0.45, 7, -0.75, 7).texto("COTAS", -0.7, 3.2, 0.18, "7,00", 90);

  // Ejes, en una capa apagada.
  d.linea("EJES", 4.06, -1, 4.06, 8).linea("EJES", -1, 3.46, 10, 3.46);
  return d;
}

/**
 * 3.23 · Casa ficticia de 10 × 8 m con todas las capas que el paso de CAD a plano reconoce: muros, recintos
 * con nombre (y un código), agua potable, alcantarillado, iluminación, ductos, pilares, y capas que se omiten.
 * Es `ejemplos/casa-instalaciones.dxf` (scripts/crear-dxf-instalaciones.ts) y la usa la guía de pruebas.
 */
export function casaInstalaciones(): Dxf {
  const d = new Dxf({ insunits: 6 })
    .capa("A-MUROS", 7)
    .capa("RECINTOS", 8)
    .capa("AGUA POTABLE", 5)
    .capa("ALCANTARILLADO", 3)
    .capa("E-ILUMINACION", 1)
    .capa("M-DUCTOS", 6)
    .capa("S-PILARES", 7)
    .capa("TEXTOS", 7)
    .capa("COTAS", 2)
    .capa("MOBILIARIO", 8);

  // Muros: contorno y tabiques (una línea por muro).
  d.rectangulo("A-MUROS", 0, 0, 10, 8);
  d.linea("A-MUROS", 6, 0, 6, 8).linea("A-MUROS", 0, 5, 6, 5).linea("A-MUROS", 6, 5, 10, 5);

  // Recintos: 4 piezas cerradas.
  const pieza = (x: number, y: number, w: number, h: number) => d.polilinea("RECINTOS", [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
  pieza(0, 0, 6, 5);
  pieza(6, 0, 4, 5);
  pieza(0, 5, 6, 3);
  pieza(6, 5, 4, 3);
  d.texto("TEXTOS", 2.5, 2.5, 0.3, "Estar comedor").texto("TEXTOS", 2.5, 2, 0.18, "30,0 m2");
  d.texto("TEXTOS", 7.5, 2.5, 0.3, "Cocina");
  d.texto("TEXTOS", 2.5, 6.5, 0.3, "Dormitorio");
  d.texto("TEXTOS", 7.5, 6.8, 0.3, "Baño").texto("TEXTOS", 7.5, 6.2, 0.2, "B-01");

  // Instalaciones.
  d.polilinea("AGUA POTABLE", [[9.8, 0.3], [9.8, 4.6], [7, 4.6], [7, 7.5]]);
  d.polilinea("ALCANTARILLADO", [[8.5, 7.5], [8.5, 5.4], [9.7, 5.4], [9.7, -0.5]]);
  d.polilinea("E-ILUMINACION", [[0.3, 0.3], [3, 2.5], [8, 2.5]]).linea("E-ILUMINACION", 3, 2.5, 3, 6.5);
  for (const [x, y] of [[3, 2.5], [8, 2.5], [3, 6.5]] as const) d.circulo("E-ILUMINACION", x, y, 0.15);
  d.polilinea("M-DUCTOS", [[8, 6.5], [8, 7.9]]).polilinea("M-DUCTOS", [[8.5, 3], [9.9, 3]]);

  // Pilares de 30 × 30 cm en las esquinas.
  for (const [x, y] of [[0, 0], [9.7, 0], [0, 7.7], [9.7, 7.7]] as const) d.rectangulo("S-PILARES", x, y, 0.3, 0.3);

  // Lo que no se usa: cotas y muebles.
  d.linea("COTAS", 0, -0.8, 10, -0.8).texto("COTAS", 5, -1, 0.2, "10,00");
  d.rectangulo("MOBILIARIO", 1, 5.5, 1.6, 2);
  return d;
}

/**
 * 3.25 · Departamento ficticio de 12 × 8 m con instalaciones como las dibuja una oficina: símbolos (bloques)
 * de luminarias, interruptores, enchufes y tablero; artefactos sanitarios en la capa de arquitectura; redes
 * de agua fría, agua caliente y alcantarillado por capa; una cañería de una capa genérica que solo se
 * reconoce por su texto («ALC Ø110»); split, rejilla y ducto de extracción; red de gas natural con medidor,
 * llave y cocina. Hay una cama (mueble) que no es instalación. En metros, y hacia arriba como en CAD.
 */
export function departamentoInstalaciones(): Dxf {
  const d = new Dxf({ insunits: 6 })
    .capa("A-MUROS", 7)
    .capa("RECINTOS", 8)
    .capa("TEXTOS", 7)
    .capa("COTAS", 2)
    .capa("MOBILIARIO", 8)
    .capa("A-ARTEFACTOS", 8)
    .capa("E-ALUMBRADO", 1)
    .capa("E-ENCHUFES", 1)
    .capa("E-TABLERO", 1)
    .capa("IS-AF", 5)
    .capa("IS-AC", 1)
    .capa("IS-ALC", 3)
    .capa("INST SANITARIA", 3)
    .capa("CLIMA", 6)
    .capa("M-EXTRACCION", 6)
    .capa("IG-GAS", 30);

  // Símbolos, con la base al centro. Lo dibujado en la capa "0" toma la capa del bloque.
  d.bloque("LUMINARIA", [0, 0], (b) => b.circulo("0", 0, 0, 0.15).linea("0", -0.1, -0.1, 0.1, 0.1).linea("0", -0.1, 0.1, 0.1, -0.1));
  d.bloque("INTERRUPTOR", [0, 0], (b) => b.circulo("0", 0, 0, 0.06).linea("0", 0.04, 0.04, 0.14, 0.14));
  d.bloque("ENCHUFE", [0, 0], (b) => b.rectangulo("0", -0.1, -0.05, 0.2, 0.1).linea("0", 0, -0.05, 0, 0.05));
  d.bloque("TDA", [0, 0], (b) => b.rectangulo("0", -0.2, -0.1, 0.4, 0.2).linea("0", -0.2, -0.1, 0.2, 0.1));
  d.bloque("WC", [0, 0], (b) => b.rectangulo("0", -0.2, 0.15, 0.4, 0.2).polilinea("0", [[-0.18, 0.15], [-0.18, -0.15, 1], [0.18, -0.15], [0.18, 0.15]]));
  d.bloque("LAVAMANOS", [0, 0], (b) => b.rectangulo("0", -0.25, -0.2, 0.5, 0.4).circulo("0", 0, 0, 0.12));
  d.bloque("DUCHA", [0, 0], (b) => b.rectangulo("0", -0.4, -0.4, 0.8, 0.8).circulo("0", 0, 0, 0.05));
  d.bloque("LAVAPLATOS", [0, 0], (b) => b.rectangulo("0", -0.5, -0.25, 1, 0.5).rectangulo("0", -0.45, -0.2, 0.4, 0.4).rectangulo("0", 0.05, -0.2, 0.4, 0.4));
  d.bloque("LAVADORA", [0, 0], (b) => b.rectangulo("0", -0.3, -0.3, 0.6, 0.6).circulo("0", 0, 0, 0.2));
  d.bloque("CALEFONT", [0, 0], (b) => b.rectangulo("0", -0.2, -0.15, 0.4, 0.3));
  d.bloque("SPLIT 12000", [0, 0], (b) => b.rectangulo("0", -0.45, -0.12, 0.9, 0.24));
  d.bloque("REJILLA", [0, 0], (b) => b.rectangulo("0", -0.15, -0.15, 0.3, 0.3).linea("0", -0.15, 0, 0.15, 0));
  d.bloque("MEDIDOR GAS", [0, 0], (b) => b.rectangulo("0", -0.15, -0.1, 0.3, 0.2).linea("0", -0.15, -0.1, 0.15, 0.1));
  d.bloque("LLAVE", [0, 0], (b) => b.polilinea("0", [[-0.06, -0.05], [0.06, 0.05], [0.06, -0.05], [-0.06, 0.05]], true));
  d.bloque("COCINA 4 PLATOS", [0, 0], (b) => b.rectangulo("0", -0.3, -0.3, 0.6, 0.6).circulo("0", -0.13, -0.13, 0.08).circulo("0", 0.13, 0.13, 0.08));
  d.bloque("CAMA 2P", [0, 0], (b) => b.rectangulo("0", -0.7, -1, 1.4, 2).rectangulo("0", -0.6, 0.6, 1.2, 0.3));

  // Muros y recintos: Estar comedor y Dormitorio a la izquierda, Cocina, Baño y Logia a la derecha.
  d.rectangulo("A-MUROS", 0, 0, 12, 8);
  d.linea("A-MUROS", 7, 0, 7, 8).linea("A-MUROS", 0, 5, 7, 5).linea("A-MUROS", 7, 4, 12, 4).linea("A-MUROS", 10, 4, 10, 8);
  const pieza = (x: number, y: number, w: number, h: number, nombre: string) =>
    d.polilinea("RECINTOS", [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true).texto("TEXTOS", x + w / 2 - 0.6, y + h / 2, 0.25, nombre);
  pieza(0, 0, 7, 5, "Estar comedor");
  pieza(7, 0, 5, 4, "Cocina");
  pieza(0, 5, 7, 3, "Dormitorio");
  pieza(7, 4, 3, 4, "Baño");
  pieza(10, 4, 2, 4, "Logia");
  d.linea("COTAS", 0, -0.8, 12, -0.8).texto("COTAS", 6, -1, 0.2, "12,00");
  d.insertar("MOBILIARIO", "CAMA 2P", 3.5, 6.5, { giro: 90 });

  // Eléctrica: luminarias con su interruptor, enchufes y el tablero en la cocina.
  for (const [x, y] of [[2, 2.5], [5, 2.5], [3.5, 6.5], [9.5, 2], [8.5, 6], [11, 6]] as const) d.insertar("E-ALUMBRADO", "LUMINARIA", x, y);
  for (const [x, y] of [[6.7, 0.4], [6.7, 5.4], [7.4, 3.6]] as const) d.insertar("E-ALUMBRADO", "INTERRUPTOR", x, y);
  d.polilinea("E-ALUMBRADO", [[11.6, 0.4], [9.5, 2], [5, 2.5], [2, 2.5]]).polilinea("E-ALUMBRADO", [[5, 2.5], [3.5, 6.5]]).polilinea("E-ALUMBRADO", [[9.5, 2], [8.5, 6], [11, 6]]);
  for (const [x, y] of [[0.3, 1], [0.3, 4], [3, 0.2], [0.3, 6.5], [6.7, 7.6], [9, 0.2], [11.7, 2.5], [11.7, 5]] as const) d.insertar("E-ENCHUFES", "ENCHUFE", x, y);
  d.polilinea("E-ENCHUFES", [[11.6, 0.4], [11.7, 2.5], [11.7, 5]]).polilinea("E-ENCHUFES", [[11.6, 0.4], [9, 0.2], [3, 0.2], [0.3, 1], [0.3, 4], [0.3, 6.5], [6.7, 7.6]]);
  d.insertar("E-TABLERO", "TDA", 11.6, 0.4);

  // Sanitaria: artefactos (en la capa de arquitectura) y redes.
  d.insertar("A-ARTEFACTOS", "WC", 9.4, 7.5).insertar("A-ARTEFACTOS", "LAVAMANOS", 7.5, 7.5).insertar("A-ARTEFACTOS", "DUCHA", 7.5, 4.5);
  d.insertar("A-ARTEFACTOS", "LAVAPLATOS", 9.5, 0.4).insertar("A-ARTEFACTOS", "LAVADORA", 11.4, 7.4);
  d.insertar("IS-AC", "CALEFONT", 11.6, 4.4);
  d.polilinea("IS-AF", [[11.9, 4.2], [11.9, 0.6], [9.5, 0.6]]).polilinea("IS-AF", [[11.9, 4.2], [10.2, 4.2], [10.2, 7.5], [7.5, 7.5]]).polilinea("IS-AF", [[10.2, 6.2], [7.2, 6.2], [7.2, 4.5]]);
  d.polilinea("IS-AC", [[11.6, 4.4], [11.6, 0.8], [9.7, 0.8]]).polilinea("IS-AC", [[11.6, 4.4], [10.4, 4.4], [10.4, 7.3], [7.7, 7.3]]);
  d.polilinea("IS-ALC", [[9.4, 7.5], [9.4, 5], [7.5, 5], [7.5, 4.5]]).polilinea("IS-ALC", [[9.4, 5], [10, 5]]);
  d.polilinea("INST SANITARIA", [[11.4, 7.4], [11.4, 5.5], [10, 5.5]]).texto("INST SANITARIA", 10.7, 5.7, 0.12, "ALC Ø110 PVC");

  // Clima: split en el estar, rejilla y ducto de extracción en el baño.
  d.insertar("CLIMA", "SPLIT 12000", 3.5, 4.75);
  d.insertar("M-EXTRACCION", "REJILLA", 8.5, 5).polilinea("M-EXTRACCION", [[8.5, 5], [8.5, 4.1]]);
  // Gas: medidor en la logia, red de gas natural (solo dice «GN» en su texto) hasta la cocina, con su llave.
  d.insertar("IG-GAS", "MEDIDOR GAS", 11.8, 7.7).insertar("IG-GAS", "COCINA 4 PLATOS", 8, 0.4).insertar("IG-GAS", "LLAVE", 8.6, 0.9);
  d.polilinea("IG-GAS", [[11.8, 7.6], [10.7, 7.6], [10.7, 0.9], [8.3, 0.9]]).texto("IG-GAS", 10.8, 6, 0.12, "GN Ø20 Cu");
  return d;
}
