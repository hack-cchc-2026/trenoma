# PLANO · @trenoma/plano

Lee la planilla de recintos o el modelo IFC del proyecto y genera el plano multicapa: el `Plano` de `@trenoma/contracts`, con recintos, muros extruibles en 3D y las cinco capas que se prenden y apagan.

> Datos de ejemplo ficticios. El plano es esquemático y sale con `validado: false`: **es una propuesta que debe validar un profesional**.

## Correrlo

```sh
pnpm install                                   # desde la raíz
pnpm --filter @trenoma/plano check             # tipos y 65 pruebas
pnpm --filter @trenoma/plano dev               # http://localhost:4003, necesita SUPABASE_URL en el .env de la raíz
pnpm --filter @trenoma/plano generar services/plano/ejemplos/planilla-ejemplo.xlsx plano.json   # sin servidor ni token
pnpm --filter @trenoma/plano generar modelo.ifc plano.json          # también lee .ifc y .ifczip
pnpm --filter @trenoma/plano vista plano.json  # SVG por nivel, para revisar a ojo
```

Docker, desde la raíz del repo:

```sh
docker build -f services/plano/Dockerfile -t trenoma-plano .
docker run -p 4003:4003 -e SUPABASE_URL=https://<proyecto>.supabase.co trenoma-plano
```

## API

Todas las rutas `/api` piden `Authorization: Bearer <token>` y se protegen con `crearAutorizador` de `@trenoma/login`. `empresa_id` sale solo del token. Los errores responden `ErrorApi`.

| Ruta | Contrato | Qué hace |
|---|---|---|
| `POST /api/plano` | `API.generarPlano` | `{ obra_id, recintos: FilaRecinto[] }` → `Plano`. Jefa de obra u oficina técnica. |
| `GET /api/plano?obra_id=` | `API.verPlano` | El último plano generado de esa obra y empresa. `no_existe` si no hay. |
| `POST /api/plano/planilla` | extra | `multipart/form-data` con `planilla` (xlsx, xls, ods o csv) y `obra_id`; opcionales `hoja` y `altura_piso`. Responde `{ plano, recintos, avisos }`: `recintos` son las `FilaRecinto` leídas (para que DATOS las guarde) y `avisos` lo que conviene mostrar. Si el archivo es un IFC, lo lee como `/modelo`. |
| `POST /api/plano/modelo` | extra | `multipart/form-data` con `modelo` (.ifc o .ifczip, hasta 100 MB) y `obra_id`. Responde `{ plano, recintos, avisos, resumen }`. |
| `GET /salud` | | `{ ok: true }`, sin token. |

Para el agente: `zonaDeRecinto(plano, codigo)` (exportada desde `@trenoma/plano`) arma la `Zona` del hallazgo a partir del código del recinto.

## Planilla

Encabezados flexibles (sin importar mayúsculas, tildes ni espacios), en cualquiera de las primeras 15 filas y en cualquier hoja. Basta con recinto y m².

| Columna | También acepta | |
|---|---|---|
| recinto | nombre, espacio, ambiente, local | obligatoria → `nombre` |
| m2 | superficie, superficie (m²), área, sup | obligatoria si no hay ancho y largo |
| código | zona, id | si falta: `P1-NOMBRE-DEL-RECINTO`; si se repite, `-2` |
| piso | nivel, planta ("Piso 2", "-1", "Sótano 1") | por defecto 1 |
| ancho, largo, x, y | frente, fondo | metros, opcionales |
| altura | alto, h | altura del piso, por defecto 2,5 m |

Acepta coma decimal ("12,5") y CSV con `;`, como lo exporta Excel en Chile. Los errores dicen la fila de Excel: "Fila 7 (Baño 2): falta la superficie en m²".

**Cómo ubica los recintos**, por nivel:
1. Con `x`, `y`, `ancho` y `largo`: donde dice la planilla (avisa si se superponen).
2. Con `ancho` y `largo` sin posición: en filas, respetando las medidas.
3. **Solo m²** (lo que trae `FilaRecinto`): treemap "squarified". Un rectángulo de proporción 1,6:1 con la suma de los m² del nivel, repartido en recintos lo más cuadrados posible. Cada recinto conserva sus m² exactos, pero no hay pasillos, puertas ni lógica de arquitectura: es un esquema para ubicar hallazgos por zona.

## Modelo IFC

Lo lee [web-ifc](https://github.com/ThatOpen/engine_web-ifc) (MPL-2.0, WASM, sin servicios externos). Probado con IFC2X3 e IFC4 exportados desde Revit, ArchiCAD y otros, en metros o milímetros.

- **Pisos**: los `IfcBuildingStorey` que tienen recintos. La planta baja (cota más cercana a 0) es el Piso 1; los de abajo, subterráneos. La cota sale de la geometría; si no, del atributo `Elevation`.
- **Recintos**: cada `IfcSpace` con su contorno real en planta (formas en L incluidas). Código = `Name` si es corto y sin espacios (`A101`); si es solo un número, con el piso adelante (`P1-101`); si no, `P1-01`, `P1-02`… Nombre = `LongName`. m² del modelo (NetFloorArea) si se parece a la planta; si no, el área del polígono.
- **Sin `IfcSpace`** (Revit no exporta las habitaciones si no se marca): deduce los recintos desde los muros y las puertas (`src/recintos-muros.ts`), en los ejes del edificio aunque esté girado, y lo avisa. Sin recintos ni muros responde `entrada_invalida` con qué marcar al exportar.
- **Capas**: muros exteriores (`IsExternal` o en la fachada) y pilares a `estructura`, muros interiores a `arquitectura`; cañerías, ductos y elementos eléctricos por su clase IFC4, y los genéricos de IFC 2x3 (`IfcFlowSegment`…) por su nombre o tipo. Tubos y cables como líneas.
- Lo que no se puede leer no detiene la carga: queda en `avisos`. Un modelo de especialidad (eléctrico, sanitario) dibuja sus instalaciones sobre los recintos que traiga.

## Planos CAD (.dwg y .dxf)

Aparte del plano que se genera desde la planilla o el IFC, cada obra puede guardar los planos tal como salen de AutoCAD u otro programa de CAD, para verlos en `/plano/cad` con sus capas.

| Ruta | Contrato | Qué hace |
|---|---|---|
| `GET /api/plano/cad?obra_id=` | `API.listarDibujosCad` | Planos CAD de la obra (sin trazos), el más nuevo primero. Todos los roles. |
| `GET /api/plano/cad/:id?obra_id=` | `API.verDibujoCad` | `DibujoCad`: capas con sus trazos y textos. |
| `POST /api/plano/cad` | `API.subirDibujoCad` | `multipart/form-data` con `archivo` (.dwg o .dxf, hasta 15 MB, lo mismo que deja Nginx) y `obra_id`. Jefa de obra u oficina técnica. Responde el resumen. |
| `DELETE /api/plano/cad/:id?obra_id=` | `API.borrarDibujoCad` | Borra uno. Jefa de obra u oficina técnica. |

Cómo funciona (`src/cad/`):

1. **Qué es el archivo** (`leer.ts`): por sus primeros bytes, no por el nombre. DWG empieza con su versión (`AC1032`…); DXF de texto, con `0 / SECTION`. Un DXF binario, un PDF o algo vacío se rechaza con qué hacer.
2. **DWG → DXF** (`dwg.ts`): [LibreDWG](https://www.gnu.org/software/libredwg/) compilado a WebAssembly ([@mlightcad/libredwg-web](https://github.com/mlightcad/libredwg-web) 0.9.14). No necesita nada instalado en el sistema: corre igual en Windows, Linux y Docker. El WASM (~10 MB) se carga con el primer DWG. Un DWG dañado responde un error claro y el conversor sigue funcionando.
3. **DXF → trazos** (`dxf.ts`, con [dxf-parser](https://github.com/gdsestimating/dxf-parser), MIT): líneas, polilíneas (con arcos por bulge), círculos, arcos, elipses, curvas SPLINE, sólidos, 3DFACE, textos y MTEXT (sin códigos de formato, `%%c`, `\U+00F1`…). Bloques (INSERT, también en matriz) y cotas (DIMENSION) se expanden con posición, giro, escala y espejo; lo de la capa "0" de un bloque toma la capa del bloque. Solo el espacio modelo. Unidades desde `$INSUNITS` (m, cm, mm, pulgadas, pies): se pasa a metros; sin unidades, queda en unidades del dibujo y se avisa. Los elementos sueltos muy lejos del resto se dejan fuera (y se avisa), porque si no el plano queda como un punto. Topes: 400.000 puntos y 20.000 textos.
4. **Guardado** (`almacen.ts`): siempre por empresa del token y obra. En memoria por defecto (se pierde al reiniciar); con `CAD_DIRECTORIO=/ruta` queda un JSON por plano en `<ruta>/<empresa>/<obra>/<id>.json`. Hasta 20 planos por obra. Un id de otra empresa responde `no_existe`.

**Versiones probadas:** DWG de AutoCAD R13, R14, 2000, 2004, 2007, 2010, 2013 y 2018 (AC1012 a AC1032; AutoCAD 2018 a 2026 guardan AC1032), con los archivos de prueba de LibreDWG (no se suben al repo; para correrlos: `CAD_MUESTRAS_DWG=/carpeta pnpm --filter @trenoma/plano test`). DXF de texto de cualquier versión. **No:** DWG R12 o anteriores (se pide guardarlo como DWG 2000 o DXF), DXF binario, referencias externas (se avisa qué bloque falta), sombreados (HATCH), imágenes y sólidos 3D.

**Qué no hace:** el plano CAD es una **capa de fondo**. Sus coordenadas son las del dibujo y no calzan con los recintos ni los hallazgos del `Plano`, así que no se superpone al plano generado ni muestra el semáforo. Para cruzarlos habría que ubicar el plano (un punto y un giro conocidos) y asociar textos de recintos con sus códigos.

Ejemplo ficticio: `ejemplos/departamento-ejemplo.dxf` (departamento de 9 × 7 m con muros, puertas como bloque, muebles, enchufes, textos, cotas y una capa apagada). Se rehace con `node scripts/crear-dxf-ejemplo.ts`, que también deja `ejemplos/dibujo-cad-ejemplo.json` (la web usa una copia en modo de ejemplo).

**Licencia, por revisar:** `@mlightcad/libredwg-web` es **GPL-3.0** (como LibreDWG). Se carga como paquete aparte, solo para convertir DWG, y el resto del servicio no lo usa. Si el repo se publica con otra licencia o se entrega la imagen de Docker, la GPL pide entregar también el código fuente de esa parte y puede alcanzar al servicio que la usa. Si eso no sirve, se puede quitar `dwg.ts` y la dependencia: el DXF sigue funcionando (dxf-parser es MIT) y se le pide a la persona exportar a DXF.

## Instalaciones eléctricas, sanitarias, de clima y de gas (3.25)

Al pasar un CAD al plano («Añadir plano CAD», `POST /api/plano/cad/:id/plano`) o al leer un IFC, cada instalación queda con **qué es** (`tipo`) y **en qué recinto está** (`recintos`), dos campos opcionales de `ElementoPlano`. Las reglas viven en `@trenoma/contracts` (`src/instalaciones.ts`), para que PLANO, la web y el agente usen las mismas.

- **Capa del CAD** (`destinoCapaCadConocido`): además de los nombres de antes, reconoce los de oficinas chilenas: `IE-`, `IS-`, `IC-`, `AF`, `AC`/`ACS`, `ALC`, `ALL`, aguas lluvia, red húmeda o seca, corrientes débiles, VRV, split, extracción, inyección.
- **Símbolos** (`src/cad/instalaciones-cad.ts`): el lector DXF guarda cada bloque insertado con su caja (`CapaCad.simbolos`). Un bloque chico en una capa de instalaciones es un equipo con el tipo de su nombre o de su capa (luminaria, enchufe, interruptor, tablero, calefont, split, rejilla…). En otra capa (artefactos, mobiliario) cuenta solo si el nombre del bloque lo dice claro: `WC`, `LAVAMANOS`, `DUCHA`, `LAVAPLATOS`, `LAVADORA`… Un plano metido entero en un bloque no cuenta: se toman los símbolos de adentro. Las figuras cerradas chicas sueltas de una capa de instalaciones (el círculo de una luminaria) también son equipos.
- **Redes**: el tipo sale del nombre de la capa (agua fría, agua caliente, alcantarillado, aguas lluvia, gas, circuito de alumbrado o de enchufes, ducto de extracción…). Si la capa solo dice «sanitaria», del texto que va junto a la línea (`ALC Ø110 PVC` → alcantarillado).
- **Alturas**: cada equipo va a su altura típica (enchufe a 0,3 m, interruptor a 1,1 m, luminaria bajo el cielo, WC en el piso…), y cada red también (alcantarillado en el piso, alumbrado arriba).
- **IFC** (`src/ifc.ts`): por la clase (`IfcLightFixture` → Luminaria, `IfcAirTerminal` → Rejilla o difusor…), el `PredefinedType` de los artefactos (`TOILETPAN` → WC), el sistema al que pertenece (`IfcDistributionSystem` `DOMESTICCOLDWATER` → Agua fría) y su nombre. Lee también válvulas, medidores, dampers, transformadores y más clases de IFC4.
- **Recinto**: `ubicarInstalaciones` pone en cada elemento los recintos de su piso donde está: un equipo por su centro, una red por los recintos que recorre (primero el que tiene más metros). Lo que cae en un muro va al recinto más cercano (hasta 0,6 m). Se recalcula también al guardar un plano editado (`PUT /api/plano`).
- **Gas** es una capa propia del plano (`CapaPlanoId` y `DestinoCapaCad` «gas»): capas `GAS`, `IG-`, `RED GN`, `GLP`; medidor, regulador, llave, cocina, calefont, caldera y cilindro de gas (en una capa de gas, «COCINA» o «LLAVE» son de gas; fuera de ella, no); redes de gas natural o licuado (también por el texto «GN Ø20»). En IFC, `IfcBurner` y las cañerías, válvulas y medidores de un sistema de gas (`IfcDistributionSystem` `GAS`) o con «gas» en el nombre.
- **Aviso**: «Instalaciones reconocidas, cada una en su recinto: Enchufe (8), Luminaria (6)…».

Ejemplo ficticio: `ejemplos/depto-instalaciones.dxf` (departamento de 12 × 8 m con bloques de luminarias, enchufes, tablero y artefactos, redes de agua y alcantarillado, split y extracción) y su plano `ejemplos/plano-depto-instalaciones.json`, que es el ejemplo «Instalaciones» de la web. Se rehacen con `node scripts/crear-depto-instalaciones.ts`. Pruebas en `test/instalaciones.test.ts`.

Ejemplo ficticio para la demo (3.32): `ejemplos/restoran-instalaciones.dxf`, un restorán de 24 × 16 m más patio de servicio con cada especialidad en su capa: muros, puertas, ventanas, pilares y ejes; 15 recintos con nombre y código (comedor, barra, cocina, preparación, lavado, bodega, cámara de frío, baños, camarín, oficina, patio…); eléctrica (empalme, tablero general y dos de distribución, alumbrado, interruptores, enchufes, fuerza y equipos de frío); agua fría, agua caliente, alcantarillado, artefactos, cámaras y desgrasadora; gas natural (medidor, regulador, llaves, red a la línea de cocción y al calefont) y extracción. Está en metros y en R12 (ANSI 1252), así que abre en AutoCAD, BricsCAD, LibreCAD o QCAD. Se sube en «Planos CAD» o «Añadir plano CAD». `node scripts/crear-restoran-cad.ts` lo rehace junto con `ejemplos/plano-restoran-instalaciones.json` y revisa que cada uno de sus 132 equipos caiga en su recinto (falla si alguno no).

Plano del edificio de la demo (3.33): `ejemplos/plano-emergencia.dxf`, calcado a mano de una foto del plano de emergencia del edificio real (salas de clases, hall, núcleo de baños y escalera, galería curva, foyer y auditorio). La foto no trae escala: se tomó 1 px = 4 cm por sillas, mesas y puertas, así que las medidas son aproximadas, y lo que queda fuera de la foto no se dibujó. Trae muros, tabiques, vidrios, puertas, pantallas y pilares, escaleras, 20 recintos con nombre y código y capas de seguridad: 5 extintores, 2 gabinetes de red húmeda, tablero eléctrico (riesgo eléctrico), salidas, vías de evacuación y punto de encuentro. **La esquina donde se toma la foto de la demo es un recinto propio, `ESQ-01` «Esquina foto demo»** (Sala 4, junto a la pantalla de hormigón), para que el hallazgo caiga ahí. El lector deja los extintores y la red húmeda como «Red contra incendio» (no hay tipo extintor) y omite salidas, vías y punto de encuentro, que quedan solo en el DXF. Los nombres de salas y baños son inventados. `node scripts/crear-plano-emergencia.ts` lo rehace con `ejemplos/plano-emergencia.json` y revisa que estén los 20 recintos y que cada equipo de seguridad caiga en el suyo.

## Qué sale en el Plano

- `recintos`: id `rec-<código>`, polígono y m².
- Muros desde los bordes de los recintos, como polígonos con `altura` = altura del piso: exteriores (20 cm) en la capa `estructura` e interiores (12 cm) en `arquitectura`. Un muro compartido sale una sola vez.
- Desde la planilla, `electrica`, `sanitaria` y `clima` van vacías: la planilla de recintos no las trae. Desde un IFC o un CAD salen las del archivo, con `tipo` y `recintos` (ver «Instalaciones»).
- `niveles`: el piso 1 queda en cota 0, los de arriba se apilan y los subterráneos van hacia abajo.
- Todo desplazado para partir en (0, 0); `ancho` y `largo` sirven de viewBox.

## Pendiente

- Comprobar que `obra_id` sea de la empresa del token (falta la consulta a la tabla `obra` de DATOS).
- Al partir carga los planos de las obras ficticias de `datos/` (`src/semilla.ts`, se apaga con `PLANO_SEMILLA=0`), porque el almacén es en memoria.
- Guardar el plano en Supabase en vez de en memoria (`AlmacenPlanos` en `src/app.ts`); la tabla `recinto` ya tiene `geometria jsonb`. Los ids de recinto en la base son uuid; hoy el plano usa `rec-<código>`.
- `xlsx` 0.18.5 es la última versión de SheetJS en npm y tiene avisos de seguridad conocidos con archivos manipulados. SheetJS publica versiones nuevas en su CDN; cambiarla si el equipo lo aprueba.
- Probar con un token real de Supabase.

## Archivos

`src/planilla.ts` lectura · `src/disposicion.ts` ubicación · `src/muros.ts` muros · `src/generador.ts` arma el Plano y la Zona · `src/app.ts` API Hono · `src/servidor.ts` arranque · `src/cli.ts` línea de comandos · `src/ifc.ts` lectura del IFC · `src/modelo.ts` del modelo al Plano · `src/recintos-muros.ts` recintos desde muros · `src/cad/` planos CAD (lectura, DWG, almacén y rutas) · `test/dxf-sintetico.ts` DXF escritos a mano para las pruebas y el ejemplo · `test/ifc-sintetico.ts` IFC mínimos escritos a mano para las pruebas · `scripts/casa-dos-pisos.ts` arma la casa ficticia de 2 pisos (`ejemplos/casa-dos-pisos.ifc` y su plano) para probar la subida de modelos · `ejemplos/` planillas ficticias (`planilla-ejemplo.xlsx` y `.csv` con medidas, `planilla-solo-m2.csv` solo con m²) y los planos que generan (se rehacen con `pnpm --filter @trenoma/plano ejemplos`).
