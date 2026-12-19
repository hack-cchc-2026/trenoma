# PLANO · @trenoma/plano

Lee la planilla de recintos o el modelo IFC del proyecto y genera el plano multicapa: el `Plano` de `@trenoma/contracts`, con recintos, muros extruibles en 3D y las cinco capas que se prenden y apagan.

> Datos de ejemplo ficticios. El plano es esquemático y sale con `validado: false`: **es una propuesta que debe validar un profesional**.

## Correrlo

```sh
pnpm install                                   # desde la raíz
pnpm --filter @trenoma/plano check             # tipos y 44 pruebas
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

## Qué sale en el Plano

- `recintos`: id `rec-<código>`, polígono y m².
- Muros desde los bordes de los recintos, como polígonos con `altura` = altura del piso: exteriores (20 cm) en la capa `estructura` e interiores (12 cm) en `arquitectura`. Un muro compartido sale una sola vez.
- Desde la planilla, `electrica`, `sanitaria` y `clima` van vacías: la planilla de recintos no las trae. Desde un IFC salen las del modelo.
- `niveles`: el piso 1 queda en cota 0, los de arriba se apilan y los subterráneos van hacia abajo.
- Todo desplazado para partir en (0, 0); `ancho` y `largo` sirven de viewBox.

## Pendiente

- Comprobar que `obra_id` sea de la empresa del token (falta la consulta a la tabla `obra` de DATOS).
- Al partir carga los planos de las obras ficticias de `datos/` (`src/semilla.ts`, se apaga con `PLANO_SEMILLA=0`), porque el almacén es en memoria.
- Guardar el plano en Supabase en vez de en memoria (`AlmacenPlanos` en `src/app.ts`); la tabla `recinto` ya tiene `geometria jsonb`. Los ids de recinto en la base son uuid; hoy el plano usa `rec-<código>`.
- `xlsx` 0.18.5 es la última versión de SheetJS en npm y tiene avisos de seguridad conocidos con archivos manipulados. SheetJS publica versiones nuevas en su CDN; cambiarla si el equipo lo aprueba.
- Probar con un token real de Supabase.

## Archivos

`src/planilla.ts` lectura · `src/disposicion.ts` ubicación · `src/muros.ts` muros · `src/generador.ts` arma el Plano y la Zona · `src/app.ts` API Hono · `src/servidor.ts` arranque · `src/cli.ts` línea de comandos · `src/ifc.ts` lectura del IFC · `src/modelo.ts` del modelo al Plano · `src/recintos-muros.ts` recintos desde muros · `test/ifc-sintetico.ts` IFC mínimos escritos a mano para las pruebas · `scripts/casa-dos-pisos.ts` arma la casa ficticia de 2 pisos (`ejemplos/casa-dos-pisos.ifc` y su plano) para probar la subida de modelos · `ejemplos/` planillas ficticias (`planilla-ejemplo.xlsx` y `.csv` con medidas, `planilla-solo-m2.csv` solo con m²) y los planos que generan (se rehacen con `pnpm --filter @trenoma/plano ejemplos`).
