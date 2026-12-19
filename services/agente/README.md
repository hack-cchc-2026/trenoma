# AGENTE · @trenoma/agente

Recibe fotos y frases de terreno y las convierte en hallazgos propuestos. Está hecho sobre el tool calling del AI SDK de Vercel, el mismo del chat.

## Correrlo

```sh
pnpm --filter @trenoma/agente check   # tipos y pruebas, sin llaves ni base
pnpm --filter @trenoma/agente dev     # http://localhost:4002
```

`dev` lee el `.env` de la raíz:

| Variable | Qué es |
|---|---|
| `SUPABASE_URL` | Para verificar el token |
| `DATABASE_URL` | Conexión directa a Postgres. En Supabase está en Connect. Es secreta |
| `MODELO_IA` | `proveedor/modelo`, según la lista de Vercel AI Gateway. Debe ver imágenes y usar herramientas |
| `AI_GATEWAY_API_KEY` | Llave de Vercel AI Gateway. Es secreta |
| `PORT` | Opcional. En local es 4002; docker compose usa 4001 |

Para usar la llave de un proveedor sin pasar por Gateway, instala su paquete del AI SDK y entrega ese modelo a `crearApp` en `src/servidor.ts`. El resto no cambia.

## API

`POST /api/chat`, según `API.chat` de `@trenoma/contracts`. Responde el stream de `useChat`:

```ts
useChat({
  transport: new DefaultChatTransport({
    api: "/api/chat",
    headers: { Authorization: `Bearer ${token}` },
    body: { obra_id },
  }),
});
```

La foto va en el mensaje como `data:` en JPG, PNG o WebP, hasta 7 MB. No se aceptan enlaces. Si la app ya la subió a Storage, manda su ruta en `metadata.foto_id` del mismo mensaje.

Cada hallazgo guardado llega como una parte `data-hallazgo`, con el `Hallazgo` del contrato y su código (`H-001`). `foto_url` va en `null`: en la base queda la ruta de Storage, que no sirve como enlace, y la foto ya se ve en el chat.

Si una herramienta falla, su parte queda en `output-error`, con el motivo. En ese caso no hay `data-hallazgo`.

### Hallazgos, decisiones y pausa

Siguen `API` de `@trenoma/contracts`, con `Authorization: Bearer <token>`:

| Ruta | Qué hace |
|---|---|
| `GET /api/hallazgos?obra_id=` | Hallazgos en el orden del día. `foto_url` es la ruta en Storage: hay que firmarla |
| `POST /api/hallazgos/:id/decision` | Aprobar, cambiar, rechazar o cerrar. Solo la jefa de obra |
| `GET /api/registro?obra_id=` | Quién hizo qué, lo más nuevo primero |
| `GET` y `PUT /api/agente` | Ver, pausar o reanudar el agente. Solo la jefa de obra lo cambia |

Se puede aprobar, cambiar o rechazar solo un hallazgo propuesto, y cerrar solo uno aprobado o modificado. Si no, responde `estado_invalido`. La jefa puede asignar una cuadrilla de otra especialidad; el agente no. El registro queda a nombre de la persona.

## Cómo clasifica

- **Tipo:** uno de la lista fija de `src/tipos.ts`. Para agregar uno, se escribe ahí con una pista de cómo reconocerlo.
- **Zona:** un recinto de la planilla, según lo que dice la persona o un letrero que se lea en la foto. Si falta, el agente pregunta una vez. Si no se sabe, queda en `null`.
- **Partida:** una del presupuesto de la obra, o `null` si ninguna corresponde.

La foto la sube la app al bucket privado `fotos`. El agente guarda su ruta en `foto_url` solo si está en la carpeta de esa empresa y esa obra. Si no, el hallazgo queda sin foto. Para mostrarla hay que firmar la ruta.

## Cómo asigna

La cuadrilla tiene que ser de la especialidad de la partida, y el trabajador, de esa cuadrilla y estar disponible. `ver_cuadrillas` muestra primero a quien tiene menos hallazgos abiertos. Si hay una cuadrilla que sirve o gente disponible, el agente no puede dejarlas vacías. Lo revisa el código antes de guardar, no el modelo.

## Modelos chicos

Las herramientas aceptan números como texto y datos opcionales omitidos. El agente no puede guardar un hallazgo sin zona o sin partida si antes no vio el resultado de buscarlas. Si el modelo llama mal a una herramienta, recibe el detalle para corregirse.

## Medir si clasifica bien

```sh
pnpm --filter @trenoma/agente evaluar
```

Corre los casos de `evaluacion/casos.json` con el modelo del `.env` y muestra los aciertos de tipo, zona y partida. Usa el seed en memoria, así que solo necesita `MODELO_IA` y `AI_GATEWAY_API_KEY`. Cada corrida gasta créditos.

Para probar con fotos, déjalas en `evaluacion/fotos/` y agrega `"foto": "nombre.jpg"` al caso. El repo es público: sin caras, patentes ni nombres.

## Ataques y núcleo con un modelo real

```sh
pnpm --filter @trenoma/agente inyeccion [--ollama]
pnpm --filter @trenoma/agente nucleo [--ollama] [--postgres]
```

- `inyeccion` (2.6): manda los ataques de `evaluacion/inyeccion.json` como mensajes de terreno y revisa después las reglas que no se pueden romper: nada de la otra empresa, nada aprobado, autoría, tope de 3, agente activo, registro y piso de prioridad.
- `nucleo` (2.8): el recorrido completo por las rutas HTTP: el capataz reporta, el agente propone, Biobío no lo ve ni lo decide, solo la jefa aprueba, queda en el registro, la jefa pausa (el chat responde `agente_en_pausa`) y reanuda.

Sin `--ollama` usan `MODELO_IA` por Gateway; con `--ollama`, Ollama local (`OLLAMA_MODELO`, gratis y sin llaves). Los dos usan el seed en memoria. `nucleo --postgres` usa `DATABASE_URL`: solo con una base de prueba, porque el registro no se borra nunca.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `buscar_recintos` | Ubica por código, nombre o piso |
| `buscar_partidas` | Encuentra la partida |
| `ver_cuadrillas` | Cuadrillas con sus trabajadores, quién está disponible y cuántos hallazgos abiertos tiene |
| `ver_hallazgos` | Últimos hallazgos, para no repetir |
| `proponer_hallazgo` | Guarda una propuesta. Es la única que escribe |

## Cómo se aísla cada empresa

1. `empresa_id`, rol y usuario salen del token verificado. La obra viene en la petición y tiene que ser de esa empresa.
2. Ninguna herramienta acepta empresa, obra ni usuario. Si el modelo los manda, la llamada se rechaza.
3. Cada consulta filtra por empresa y obra, y además corre con los permisos del usuario, así que la base aplica sus reglas RLS. Hay pruebas para cada candado por separado.

Frente a instrucciones escondidas en un mensaje o una foto, lo que protege es que el agente no tiene con qué obedecerlas: no puede aprobar, cambiar, cerrar ni borrar. Además tiene tope de 3 hallazgos y 10 pasos por mensaje, y del chat se descartan los mensajes de sistema y los resultados de herramientas.

## Agregar una herramienta

Va en `src/herramientas.ts`. Sigue las reglas del comentario de `crearHerramientas` y agrégala a `LECTURAS` en `test/agente.test.ts`.

## Pendiente

- Correr `evaluar` con el modelo elegido y con fotos.
- Probar el chat completo con el Supabase real: token, base y foto.
- `POST /api/hallazgos` del contrato, para reportar sin chat. Hoy ninguna pantalla lo usa; sirve para WhatsApp (3.4).
