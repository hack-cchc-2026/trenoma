# WEB · @trenoma/web

App Next.js (App Router) + Tailwind: chat, visor del plano 2D y 3D, semáforo, aprobación y paneles por rol.

```sh
pnpm --filter @trenoma/web dev     # http://localhost:3000
pnpm --filter @trenoma/web check
```

Antes de escribir UI: [packages/ui/DISENO.md](../../packages/ui/DISENO.md).

## Pantallas

| Ruta | Quién entra | Qué falta |
|---|---|---|
| `/login` | Todos | — |
| `/reportar` | Capataz, prevencionista, jefa de obra | 1.5: listo en modo de ejemplo; falta conectar al agente |
| `/aprobar` | Jefa de obra | 2.4: aprobar, cambiar o rechazar |
| `/plano` | Todos | 1.2, 1.7 y 2.3: visor 2D, 3D y semáforo |
| `/registro` | Todos | 2.5: registro de acciones |

Los roles salen de `API` en `@trenoma/contracts`, en `src/lib/secciones.ts`. Toda pantalla nueva dentro de `src/app/(obra)` parte con `const token = await exigirSeccion("/ruta")`: el layout no basta para protegerla.

## Acceso

- **Con Supabase:** `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en el `.env` de la raíz. Se entra con correo y clave.
- **Modo de ejemplo:** sin esas variables, en desarrollo se entra eligiendo un rol ficticio. En producción solo se activa con `MODO_EJEMPLO=1`.

## Chat de terreno con foto (tarea 1.5)

`/reportar` es el chat del capataz, con `useChat` del AI SDK de Vercel (`ai` y `@ai-sdk/react`). Se toca la cámara del composer y se elige **Sacar foto** (abre la cámara trasera del celular) o **Elegir de la galería**; queda una vista previa para cambiarla o quitarla, se escribe la frase y se envía. En el celular la foto se achica a 1600 px en JPEG antes de subirla.

Al enviar: primero se sube la foto y después va el mensaje con la foto como parte `file` (su URL) y `metadata.foto_id`, para que el agente cree el hallazgo con ella.

| Ruta de la app | Qué hace |
|---|---|
| `POST /reportar/foto` | Sube la foto (multipart: `foto` y `obra_id`). Responde `FotoSubida` del contrato. Acepta JPG, PNG, WEBP y HEIC hasta 10 MB |
| `POST /reportar/chat` | Recibe `EntradaChat` (`obra_id` + mensajes de useChat) y responde el stream del AI SDK |
| `GET /reportar/foto/<id>` | Muestra una foto del modo de ejemplo, solo a la misma empresa |

Están bajo `/reportar` y no en `/api` para no chocar con las rutas `/api/*` de los servicios detrás de Nginx. Revisan la sesión y el rol con los roles del contrato (`API.chat` y `API.subirFoto`).

- **Sin `AGENTE_URL`:** responde una **propuesta de ejemplo** sin modelo ni llaves: busca palabras de la frase (agua, baranda, tablero, ventana, fisura…) y el recinto (`D-304`, `P-301`) en el plano de ejemplo, y manda texto más un `Hallazgo` propuesto que cumple el contrato. Se ve con el aviso "Respuesta de ejemplo". Sirve para probar la pantalla sin el agente.
- **Con `AGENTE_URL`** (en local `http://localhost:4002`): reenvía la `EntradaChat` a `POST /api/chat` del agente con el token de la sesión y devuelve su stream tal cual. `empresa_id` nunca va en el cuerpo. Como el agente solo acepta la foto dentro del mensaje (`data:` JPG, PNG o WebP, hasta 7 MB), antes de reenviar se cambia cada enlace por su contenido; solo se leen fotos guardadas por esta app y de la carpeta de la empresa del token. El agente pide token, así que con `AGENTE_URL` hay que entrar con Supabase.
- **Fotos:** con Supabase se guardan en Storage, bucket `FOTOS_BUCKET` (por defecto `fotos`), en `<empresa_id>/<obra_id>/<uuid>.<ext>`, con la sesión del usuario; `foto_id` es esa ruta y `foto_url` un enlace firmado por 7 días. En modo de ejemplo quedan en memoria del servidor (se borran al reiniciar) y `foto_url` es relativa, así que un agente externo no la puede abrir.
- **Obra:** en modo de ejemplo es la obra ficticia; con Supabase llega por `/reportar?obra=<id>` hasta que DATOS conecte la obra del usuario, igual que `/plano`.

Qué dibuja el chat de la respuesta del agente: el texto en burbujas, cada herramienta en uso como "Usando clasificar foto…" y "Listo: …", la parte `data-hallazgo` (un `Hallazgo` del contrato) como `HallazgoCard` en estado propuesta, y `data-aviso` como rótulo. Los tipos están en `src/lib/chat/mensajes.ts`.

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/reportar/chat.tsx` | Pantalla: useChat, subida de la foto y errores con Reintentar |
| `src/app/(obra)/reportar/selector-foto.tsx` | Cámara o galería, y vista previa |
| `src/app/(obra)/reportar/mensaje.tsx` | Un mensaje: burbujas, herramientas y hallazgo propuesto |
| `src/lib/chat/cliente.ts` | Achicar y subir la foto en el celular |
| `src/lib/chat/agente.ts` | Reenvío al agente |
| `src/lib/chat/fotos-agente.ts` | Cambia los enlaces de las fotos por `data:` para el agente |
| `src/lib/chat/ejemplo.ts` | Propuesta de ejemplo, sin React ni Next |
| `src/lib/chat/fotos.ts` | Guardar la foto en Storage o en memoria |
| `test/chat.test.ts` | Pruebas de la propuesta de ejemplo, la foto y los mensajes |

## Plano 2D (tarea 1.2)

`/plano` dibuja el `Plano` de `@trenoma/contracts` en SVG, un piso a la vez, con capas que se prenden y apagan: arquitectura, estructura, eléctrica, sanitaria, clima y hallazgos. Los hallazgos abiertos (propuesto, aprobado, modificado) se ven con la forma del semáforo y pintan su recinto con la prioridad más urgente; los propuestos llevan borde punteado. Al tocar uno se ve su detalle. Si el plano no está validado dice "Propuesta · validar con profesional".

- **Modo de ejemplo:** muestra los planos de ejemplo, sin backend. Se cambia con `/plano?ejemplo=aromos|medidas|solo-m2` (botones arriba). `aromos` es el de contracts, con sus hallazgos; los otros dos son copias de `services/plano/ejemplos`.
- **Con Supabase:** el servidor pide `GET /api/plano?obra_id=` a PLANO con el token de la sesión. Necesita `PLANO_URL` en el `.env` (en local `http://localhost:4003`) y la obra en `/plano?obra=<id>` hasta que DATOS conecte la obra del usuario. Si falla, muestra un plano de ejemplo y lo dice. Los hallazgos llegan cuando exista `GET /api/hallazgos`.

Para la vista 3D (1.7): `<VisorPlano vista3d={(estado) => <Plano3D {...estado} />} />`. Con eso aparece el selector 2D / 3D, y la vista 3D recibe el mismo piso, capas, hallazgos y selección. Los cálculos que sirven para las dos están en `src/lib/plano/geometria.ts`, sin React.

| Archivo | Qué hace |
|---|---|
| `src/components/plano/visor-plano.tsx` | Visor: selector de piso, interruptores de capas, detalle del hallazgo y leyenda |
| `src/components/plano/plano-svg.tsx` | Lienzo SVG de un piso: 50 unidades por metro y barra de escala |
| `src/lib/plano/geometria.ts` | Centro de recintos, hallazgos por nivel, semáforo por zona, escala |
| `src/lib/plano/api.ts` | `pedirPlano`, con mensajes de error en español |
| `src/lib/plano/servidor.ts` | Elige qué plano mostrar según el modo |
| `test/geometria.test.ts` | Pruebas de los cálculos y de los planos de ejemplo |
