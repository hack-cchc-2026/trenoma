# CONTRATOS · @trenoma/contracts

Esquemas zod y tipos que comparten todos los bloques. Cada esquema y su tipo tienen el mismo nombre:

```ts
import { API, Hallazgo } from "@trenoma/contracts";

const hallazgo: Hallazgo = Hallazgo.parse(json);
const entrada = API.decidir.entrada.parse(cuerpo);
```

| Archivo | Qué define |
|---|---|
| `src/comun.ts` | Rol, prioridad, especialidad, fechas |
| `src/obra.ts` | Empresa, obra, partida, cuadrilla, fila de la planilla de recintos |
| `src/plano.ts` | Plano por capas, en metros, con altura para 3D |
| `src/hallazgo.ts` | Hallazgo, zona, asignación y estados |
| `src/registro.ts` | Quién, qué, cuándo y por qué |
| `src/archivo.ts` | Archivos en carpetas: dónde va cada uno (`ubicarArchivo`) y el buscador |
| `src/documento.ts` | Documentos del agente: propuesta, informe y reporte diario |
| `src/token.ts` | Datos del JWT: usuario, `empresa_id` y rol |
| `src/api.ts` | Rutas, roles permitidos, entradas, salidas y errores |

## Datos de ejemplo

Para avanzar sin backend. Son ficticios y están validados contra los esquemas:

```ts
import { cuadrillas, hallazgos, plano, registro, usuarios } from "@trenoma/contracts/ejemplos";
```

Incluyen un usuario por rol, un plano de dos pisos con sus 5 capas, `filasRecintos` (la misma planta como planilla) y hallazgos en todos los estados. H-032 viene sin foto, zona ni asignación, para probar el caso incompleto.

## Reglas

- `empresa_id` y `rol` salen solo del token verificado. Además, el servicio comprueba que `obra_id` y cualquier otro id recibido sean de esa empresa; si no, responde `no_existe`.
- `asignacion_propuesta` es lo que sugiere el agente. `asignacion` queda en null hasta que la jefa de obra aprueba.
- Cambiar y rechazar piden motivo, que se guarda en `por_que` del registro.
- Las fechas van en ISO 8601 con zona horaria.

Se cierra en la Etapa 0. Después solo se cambia avisando a todo el equipo. Para revisar: `pnpm --filter @trenoma/contracts check`.
