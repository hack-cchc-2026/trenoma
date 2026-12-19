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

La foto va en el mensaje como `data:` en JPG, PNG o WebP, hasta 7 MB. No se aceptan enlaces.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `buscar_recintos` | Ubica por código, nombre o piso |
| `buscar_partidas` | Encuentra la partida |
| `ver_cuadrillas` | Cuadrillas con sus trabajadores |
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

- Probar con un modelo real.
- Guardar la foto en Storage y su ruta en `foto_path`. Hoy el modelo la ve, pero no se guarda.
- `vence_en` queda vacío hasta la tarea 2.2.
