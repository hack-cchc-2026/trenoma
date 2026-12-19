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
| `/reportar` | Capataz, prevencionista, jefa de obra | 1.5: chat con foto. 3.28: al lado, lo que el agente hace en la obra. Falta probar 3.28 con cuentas y WhatsApp reales |
| `/plano` | Todos | 1.2, 1.7 y 2.3 listos en modo de ejemplo: 2D y 3D con semáforo y lista del día |
| `/plano/cad` | Todos (subir y borrar: jefa de obra y oficina técnica) | 3.22: planos .dwg y .dxf de la obra en 2D con sus capas. Falta probarla en un navegador y con PLANO real |
| `/aprobar` | Jefa de obra | 2.4 lista; falta probarla con cuentas reales |
| `/registro` | Todos | 2.5 lista en modo de ejemplo; falta probarla con cuentas reales |
| `/indicadores` | Jefa de obra, prevencionista, oficina técnica, administrador de contrato | 3.6 lista en modo de ejemplo; falta probarla con cuentas reales |
| `/ajustes` | Todos (modelo de IA: jefa de obra) | 3.4: WhatsApp de cada persona. 3.10: modelo de IA del agente. Falta probarla con cuentas reales y el puente de WhatsApp |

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

- **Sin `AGENTE_URL`, o en modo de ejemplo:** responde una **propuesta de ejemplo** sin modelo ni llaves: busca palabras de la frase (agua, baranda, tablero, ventana, fisura…) y el recinto (`D-204`, `P-201`) en el plano de ejemplo, y manda texto más un `Hallazgo` propuesto que cumple el contrato. Se ve con el aviso "Respuesta de ejemplo". Sirve para probar la pantalla sin el agente.
- **Con `AGENTE_URL`** (en local `http://localhost:4002`): reenvía la `EntradaChat` a `POST /api/chat` del agente con el token de la sesión y devuelve su stream tal cual. `empresa_id` nunca va en el cuerpo. Como el agente solo acepta la foto dentro del mensaje (`data:` JPG, PNG o WebP, hasta 7 MB), antes de reenviar se cambia cada enlace por su contenido. Van solo las últimas 4 fotos del chat que caben en los 10 MB del agente; solo se leen fotos guardadas por esta app y de la carpeta de la empresa del token. El agente pide token, así que con `AGENTE_URL` hay que entrar con Supabase.
- **Fotos:** con Supabase se guardan en Storage, bucket `FOTOS_BUCKET` (por defecto `fotos`), en `<empresa_id>/<obra_id>/<uuid>.<ext>`, con la sesión del usuario; `foto_id` es esa ruta y `foto_url` un enlace firmado por 7 días. En modo de ejemplo quedan en memoria del servidor (se borran al reiniciar) y `foto_url` es relativa, así que un agente externo no la puede abrir.
- **Obra:** en modo de ejemplo es la obra ficticia; con Supabase es la primera obra de la empresa de la persona, leída con su sesión (`src/lib/obra.ts`). `?obra=<id>` elige otra, solo si es de su empresa. El encabezado muestra esa empresa y obra.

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

## Marcar la zona en el plano (tarea 3.31)

Al reportar, la persona toca el recinto en el plano de la obra. Es la misma pantalla en el computador y en el celular, y también está en la burbuja del chat. El mapa sale en tres momentos:

- **Al elegir la foto**, en una ventana. Se puede cerrar y seguir sin marcar.
- **Con el botón «Marcar zona en el plano»**, sobre la caja de texto.
- **Dentro del chat, cuando el agente necesita el lugar** (herramienta `pedir_zona`). Se responde tocando el recinto o con «No sé el lugar».

El recinto va en `metadata.zona` del mensaje (`ZonaMarcada` del contrato) y el agente lo busca por código en la base. El plano se pide a `/reportar/plano?obra=` al abrir el mapa. Si la obra no tiene plano lo dice: aquí nunca se muestra el de ejemplo, porque se marcaría un lugar que no existe.

| Archivo | Qué hace |
|---|---|
| `src/components/plano/elegir-zona.tsx` | El mapa con pisos, acercar y lista; la ventana y la tarjeta del chat |
| `src/app/(obra)/reportar/plano/route.ts` | Entrega el plano de la obra con la sesión de la persona |
| `src/lib/chat/zona.ts` | Reglas, sin React |
| `test/zona.test.ts` | Pruebas |

## El agente en la obra (tarea 3.28)

Va en `/reportar`, al lado del chat. En pantallas de menos de 1280 px son dos vistas, **Chat** y **En la obra**, y la segunda muestra cuántas cosas esperan. Se actualiza sola cada 7 segundos (cada 30 si solo se ve el chat).

- **Cuánto decide solo:** solo propone, pregunta todo o según el color. La cambia solo la jefa de obra.
- **Te necesita:** lo que no avanza sin una persona. Aprobar a quien propone el agente, cerrar o devolver un trabajo terminado, avisar en persona si no se pudo escribir por WhatsApp, y lo que quedó sin nadie.
- **Quién está:** las personas en la obra con su fila en orden. Se puede marcar llegada y salida, y deshacer lo que el agente asignó solo.
- **Qué ha hecho** y **Conversaciones:** cada paso con su porqué, y los mensajes de WhatsApp por persona.

Las acciones van por `src/app/(obra)/reportar/acciones.ts`, que revisa la sesión, el rol y la entrada antes de llamar al agente con el token de la persona. La foto final sale por `GET /reportar/encargo/<id>`. En modo de ejemplo todo vive en memoria y no se manda ningún mensaje.

| Archivo | Qué hace |
|---|---|
| `src/components/agente/panel.tsx` | El panel |
| `src/lib/agente/vista.ts` | Qué espera a la jefa, la fila de cada persona y las conversaciones, sin React |
| `src/lib/agente/servidor.ts`, `api.ts` | Llamadas al agente |
| `src/lib/agente/ejemplo.ts` | La mañana de ejemplo |
| `test/agente.test.ts` | Pruebas |

## Aprobación (tarea 2.4)

La sección tiene un submenú (`components/aprobar/marco.tsx`), con cuánto espera en las dos primeras:

| Ruta | Pestaña | Qué hay |
|---|---|---|
| `/aprobar` | Propuestas | Lo que propone el agente. `?ver=<id>` abre una en particular |
| `/aprobar/cerrar` | Por cerrar | Trabajos que la persona dice que terminó, con su foto: cerrar o devolver |
| `/aprobar/reportes` | Reportes | Todos los hallazgos de la obra, en cualquier estado, con quién los tiene y en qué van. Solo se mira |
| `/aprobar/archivos` | Archivos | Las mismas carpetas de `/db`, con lo de la obra y lo de toda la empresa. Solo se miran: se suben y editan en `/db` |

Propuestas muestra a la persona que el agente eligió al final, según quién está en la obra y su carga (`lib/hallazgos/propuestas.ts`). Aprobar es aprobar ese encargo.

`/aprobar` muestra las propuestas del agente de a una, con la lista de las que esperan: primero lo rojo y, dentro de cada color, lo más antiguo. La jefa de obra puede:

- **Aprobar** la propuesta tal cual. Si el agente no encontró cuadrilla, en vez de Aprobar aparece **Asignar cuadrilla**.
- **Cambiar** prioridad, cuadrilla o trabajador. El motivo es obligatorio y se manda solo lo que cambió.
- **Rechazar**, con motivo obligatorio.

La lista se actualiza sola cada 20 segundos, pero la propuesta que se está mirando no cambia hasta decidirla o elegir otra. Si otra persona ya la decidió, lo dice.

- **Modo de ejemplo:** usa los hallazgos de contracts. Lo reportado, decidido y pausado queda en una sola memoria del servidor (`src/lib/ejemplo/memoria.ts`) que comparten las cuatro pantallas.
- **Con Supabase:** pide `GET /api/hallazgos` y manda `POST /api/hallazgos/:id/decision` al agente (`AGENTE_URL`) con el token de la sesión. La obra es la de la persona (`src/lib/obra.ts`), igual que en `/plano`. Las cuadrillas se leen de Supabase con la sesión de la persona (RLS filtra por empresa) y las fotos se muestran con un enlace firmado por una hora. Si algo falla lo dice: nunca muestra datos de ejemplo en su lugar.

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/aprobar/bandeja.tsx` | Pantalla: propuesta, lista en espera y resultado |
| `src/components/aprobar/pagina.tsx` | Lo común de las cuatro pestañas: permiso, datos y números del submenú |
| `src/app/(obra)/aprobar/formularios.tsx` | Formularios Cambiar y Rechazar |
| `src/app/(obra)/aprobar/acciones.ts` | Acción del servidor: revisa sesión, rol y entrada |
| `src/lib/hallazgos/decidir.ts` | Orden, reglas y mensajes, sin React ni Next |
| `src/lib/hallazgos/api.ts` | Manda la decisión al agente |
| `src/lib/hallazgos/servidor.ts` | De dónde sale la lista según el modo |
| `test/hallazgos.test.ts` | Pruebas de las reglas, el formulario y la llamada |

## Archivos en carpetas (tareas 3.27 y 3.30)

`/db` ordena los archivos en cuatro carpetas fijas, con un buscador que mira en todas:

| Carpeta | Qué hay |
|---|---|
| Trabajadores | Una por persona de la plantilla, aunque esté vacía |
| Documentos › De la empresa | Lo subido, con las subcarpetas que escribió la gente |
| Documentos › Del agente | Propuestas por decidir, informes de hallazgos y reportes diarios |
| Planos | CAD, láminas y PDF, y modelos BIM |
| Fotos de hallazgos | Las que llegaron con cada reporte |

- **Dónde va cada archivo** lo dice `ubicarArchivo` de contracts, igual en la app y en el agente. No se guarda ni hay migración: manda el trabajador, después la extensión o la carpeta «Planos…», y después la carpeta escrita.
- **La carpeta abierta va en la dirección** (`?carpeta=trabajadores/<id>`), y `?archivo=<id>` abre la de ese archivo y lo marca.
- **Los documentos del agente no se guardan.** `/db/documento/<id>?obra=` los pide a `GET /api/documentos/:id`, que los arma con lo que hay en la base, sin llamar al modelo. Se imprimen o guardan en PDF desde el navegador.
- **Quién ve qué:** lo subido y las fotos, según la base (0009). Los planos CAD y los documentos del agente los ve quien ya ve el plano y los hallazgos de la obra.

| Archivo | Qué hace |
|---|---|
| `src/components/archivos/explorador.tsx` | Carpetas y buscador, para `/db` y `/aprobar/archivos` |
| `src/components/archivos/fila.tsx`, `subir.tsx` | Cada archivo con su edición, y el formulario |
| `src/lib/archivos/reglas.ts` | Carpetas, búsqueda y reglas, sin React |
| `src/lib/archivos/documento.ts` | Pide el documento al agente |
| `src/lib/chat/archivos.ts` | Botones del chat con los archivos que encontró el agente |
| `test/archivos.test.ts` | Pruebas |

## Plano 2D (tarea 1.2)

`/plano` dibuja el `Plano` de `@trenoma/contracts` en SVG, un piso a la vez, con capas que se prenden y apagan: arquitectura, estructura, eléctrica, sanitaria, clima y hallazgos. Los hallazgos abiertos (propuesto, aprobado, modificado) se ven con la forma del semáforo y pintan su recinto con la prioridad más urgente; los propuestos llevan borde punteado. Al tocar uno se ve su detalle. Si el plano no está validado dice "Propuesta · validar con profesional".

- **Modo de ejemplo:** muestra los planos de ejemplo, sin backend. Se cambia con `/plano?ejemplo=aromos|medidas|solo-m2` (botones arriba). `aromos` es el de contracts, con sus hallazgos; los otros dos son copias de `services/plano/ejemplos`.
- **Con Supabase:** el servidor pide `GET /api/plano?obra_id=` a PLANO con el token de la sesión. Necesita `PLANO_URL` en el `.env` (en local `http://localhost:4003`). La obra es la de la persona, igual que en `/reportar`. Si falla, muestra un plano de ejemplo y lo dice. Los hallazgos los pide a `GET /api/hallazgos` del agente (`AGENTE_URL`, con `pedirHallazgos`); si no llegan, el plano se ve igual y lo avisa.

La vista 3D (1.7) entra por `vista3d`: `/plano` usa `VisorPlanoObra`, que es `VisorPlano` con el selector 2D / 3D ya enchufado. Los cálculos que sirven para las dos están en `src/lib/plano/geometria.ts`, sin React.

| Archivo | Qué hace |
|---|---|
| `src/components/plano/visor-plano.tsx` | Visor: selector de piso, interruptores de capas, detalle del hallazgo y leyenda |
| `src/components/plano/plano-svg.tsx` | Lienzo SVG de un piso: 50 unidades por metro y barra de escala |
| `src/lib/plano/geometria.ts` | Centro de recintos, hallazgos por nivel, semáforo por zona, escala |
| `src/lib/plano/api.ts` | `pedirPlano`, con mensajes de error en español |
| `src/lib/plano/servidor.ts` | Elige qué plano mostrar según el modo |
| `test/geometria.test.ts` | Pruebas de los cálculos y de los planos de ejemplo |

## Plano 3D (tarea 1.7)

En `/plano`, el selector **2D / 3D** del panel de piso cambia a la vista 3D, hecha con three.js y `@react-three/fiber`. Muestra el mismo piso, las mismas capas prendidas y los mismos hallazgos que el 2D, y comparte la selección: al tocar un hallazgo en 3D se abre el mismo detalle.

- **Qué se extruye:** cada recinto es una losa; los polígonos de las capas (muros, pilares, shafts, equipos) suben desde su `base` hasta `base + altura` del contrato; las líneas (cañerías, cables, ductos) son tubos a su `base`. Muros y estructura van macizos; sanitaria, eléctrica y clima, translúcidos. Colores desde `@trenoma/ui/tokens` (`capa`, `semaforo`, `neutro`, `plano3d`).
- **Hallazgos:** un pin desde su punto del piso hasta un cartel que siempre mira a la cámara, con la forma y el color del semáforo (octágono rojo, triángulo amarillo, círculo verde) y borde punteado si es propuesta. Su recinto se pinta con el semáforo y lleva un volumen translúcido hasta el cielo del piso. Apagar la capa de hallazgos quita las dos cosas.
- **Cámara:** se gira arrastrando, se acerca con la rueda o pellizcando y se mueve con dos dedos (o clic derecho). No baja del piso. Un arrastre no suelta la selección; un toque fuera de un hallazgo sí.
- **Servidor y celular:** three.js se carga con `next/dynamic` y `ssr: false`, en un trozo aparte que solo baja al elegir 3D. Dibuja solo cuando algo cambia (`frameloop="demand"`). Si el equipo no tiene WebGL, avisa y deja el 2D. Para teclado y lector de pantalla hay una lista oculta de botones con los hallazgos.

Ejes: x del plano → x, y del plano → z, altura → y, con la escena centrada en el plano.

| Archivo | Qué hace |
|---|---|
| `src/components/plano/visor-plano-obra.tsx` | `VisorPlano` con la vista 3D cargada solo en el navegador |
| `src/components/plano/plano-3d.tsx` | Lienzo 3D: losas, muros, tubos, marcadores y cámara orbitable |
| `src/lib/plano/escena3d.ts` | Qué se dibuja de un piso, a qué altura y de qué color, sin React ni three.js |
| `test/escena3d.test.ts` | Pruebas de la escena 3D con los tres planos de ejemplo |

## Semáforo y lista del día (tarea 2.3)

En `/plano`, al lado del visor (debajo en el celular), va la **lista del día**: los hallazgos abiertos (propuesto, aprobado, modificado), primero los rojos, luego amarillos y verdes, y dentro de cada color el más antiguo primero. Cada fila muestra tipo, código, recinto, hora del reporte, nivel de servicio ("Vence hoy", "Vence en 6 días") y si es propuesta del agente o a quién se asignó. Lo **vencido** va destacado con borde y la palabra "Vencido". Arriba, cuántos hay abiertos y vencidos, y cuántos por color. Al tocar una fila el plano va a su piso, prende la capa de hallazgos y su color, abre el detalle y, en el celular, sube a la vista. Tocar un hallazgo en el plano también lo marca en la lista.

En el plano, la leyenda del semáforo es también el **filtro**: tres botones (Hoy, Esta semana, Leve) con el conteo del piso; al apagar uno se quitan esos hallazgos del 2D y del 3D, de los conteos de piso y del pintado por zona. El detalle de un hallazgo muestra su nivel de servicio.

**Nivel de servicio:** igual que el agente (`services/agente/src/prioridad.ts`): rojo vence el mismo día del reporte, amarillo a los 7 días y verde a los 30, contados en días de Chile (`America/Santiago`). Funciona igual con los hallazgos de ejemplo y con los que trae `GET /api/hallazgos`.

| Archivo | Qué hace |
|---|---|
| `src/lib/plano/semaforo.ts` | Filtro y conteo por color, nivel de servicio, orden de la lista y piso de un hallazgo, sin React |
| `src/components/plano/lista-dia.tsx` | Lista priorizada del día |
| `src/components/plano/plano-con-lista.tsx` | Visor + lista con la selección compartida (lo usa `/plano`) |
| `src/components/plano/visor-plano.tsx` | Filtro del semáforo y `seleccionado` para elegir un hallazgo desde fuera |
| `test/semaforo.test.ts` | Pruebas del orden, el nivel de servicio, el filtro y los conteos |

## Registro y pausa del agente (tarea 2.5)

`/registro` muestra quién hizo qué, cuándo y por qué, del más nuevo al más antiguo, con `Registro` de `@trenoma/ui`. Arriba va `AgenteEstado`: todos ven si el agente está activo, y solo la jefa de obra tiene **Pausar** (pide confirmar, con motivo opcional) y **Reanudar**. La pausa y su motivo quedan en el registro a nombre de quien la hizo. La pantalla se actualiza sola cada 20 segundos.

- **Modo de ejemplo:** el registro de contracts más lo que se reporta, decide o pausa, en la misma memoria.
- **Con Supabase:** `GET /api/registro`, `GET /api/agente` y `PUT /api/agente` al agente (`AGENTE_URL`) con el token de la sesión. La base escribe la acción en el registro sola. Si no se sabe si el agente está activo, lo dice y no muestra el botón.

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/registro/pantalla.tsx` | Pantalla: estado del agente, confirmar la pausa y la bitácora |
| `src/app/(obra)/registro/acciones.ts` | Acción de servidor: revisa sesión, rol y entrada antes de pausar |
| `src/lib/registro/servidor.ts` | Modo de ejemplo o llamadas al agente |
| `src/lib/registro/api.ts` | Llamadas al agente según el contrato, sin React ni Next |
| `src/lib/registro/cuando.ts` | "Hoy 10:14", "Ayer 19:02" en hora de Chile, y el orden |
| `test/registro.test.ts` | Pruebas de las llamadas y del formato de la hora |

## Indicadores (tarea 3.6)

`/indicadores` resume la obra actual para la jefa: cuántos hallazgos hay abiertos, vencidos y por aprobar, y cuatro bloques.

- **Por color del semáforo:** abiertos (barra llena) y cerrados (barra clara) de cada prioridad, con por aprobar, vencidos y rechazados.
- **Nivel de servicio:** cerrados a tiempo y abiertos en plazo, y la tabla color × `a_tiempo` / `por_vencer` / `vencido` / `atrasado` / `cumplido`. Va en negro y gris: rojo, amarillo y verde quedan solo para la prioridad.
- **Tiempo de cierre:** mediana y promedio desde el reporte hasta el cierre, por color, contra el plazo (rojo el mismo día, amarillo 7 días, verde 30). La barra llega a 2 veces el plazo y la raya del medio es el plazo.
- **Por zona:** abiertos por piso y los recintos más problemáticos primero (más vencidos, luego más rojos abiertos, más abiertos y más hallazgos en total). Lo que el agente no pudo ubicar va como «Sin ubicar». Los rechazados no cuentan.

Se calcula en la web sobre el `Hallazgo` del contrato (`GET /api/hallazgos`), con la misma regla de `vence_en` y `servicio` de `db/migrations/0006` que usa la lista del día. No cambia contratos ni el agente. Siempre filtra por la empresa del token y la obra de `obraActual`. Se actualiza sola cada minuto.

- **Modo de ejemplo:** por defecto muestra la obra en marcha de 3.17 (los 16 hallazgos de `datos/demo/obra-en-marcha.sql`, con fechas contadas desde ahora); el botón «Lo de la app» muestra lo reportado y decidido en las otras pantallas. Solo Edificio Los Aromos trae datos.
- **Con Supabase:** pide los hallazgos al agente (`AGENTE_URL`) con el token de la sesión. Si falla, lo dice; nunca muestra datos de ejemplo en su lugar.
- **Menú:** en escritorio va en la barra de secciones; en el celular, con el ícono de gráfico del encabezado (la barra de abajo ya va llena).

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/indicadores/pantalla.tsx` | Pantalla: resumen, gráficos y tablas |
| `src/lib/indicadores/calculo.ts` | Cálculos sin React: color, zona, cierre y nivel de servicio |
| `src/lib/indicadores/servidor.ts` | De dónde salen los hallazgos (ejemplo o agente) |
| `src/ejemplos/obra-en-marcha.ts` | La obra en marcha de 3.17 con los ids del modo de ejemplo |
| `test/indicadores.test.ts` | Pruebas de los cálculos, comparadas con lo que dice `obra-en-marcha.sql` |

## Planos CAD (tarea 3.22)

`/plano/cad` (botón «Planos CAD» en `/plano`): la lista de planos .dwg y .dxf de la obra, el visor 2D y, para jefa de obra y oficina técnica, la subida y el borrado.

- Visor (`components/cad/visor-cad.tsx`): SVG con un `path` por capa, panel «Capas» para prenderlas y apagarlas (parten como vienen en el archivo), arrastrar para mover, rueda o pellizco para acercar, botones Acercar, Alejar y Ver el plano completo, y barra de escala si el archivo dice sus unidades. Lleva el rótulo «Capa de fondo · no se cruza con recintos ni hallazgos»: el dibujo no está ubicado sobre el plano generado.
- Subida: el navegador manda el archivo a `POST /plano/cad/subir` (route handler), que revisa la sesión, el rol y que la obra sea de la persona, y lo reenvía a PLANO (`PLANO_URL`) con su token. PLANO lo valida y lo convierte. `next.config.ts` sube `proxyClientMaxBodySize` a 16 MB porque `proxy.ts` corta los cuerpos en 10 MB.
- Borrar: acción de servidor `plano/cad/acciones.ts`, con confirmación.
- Modo de ejemplo: muestra el departamento ficticio de `src/ejemplos/dibujo-cad-ejemplo.json` (copia del de `services/plano/ejemplos`) y no deja subir.

## Instalaciones por recinto, con gas (tarea 3.25)

En `/plano`, tocar un recinto (o una cañería, un cable o un equipo) abre su ficha de instalaciones: qué equipos tiene de cada especialidad (luminarias, enchufes, WC, lavamanos, rejillas…) y cuántos metros de cada red lo recorren (agua fría, alcantarillado, circuito de alumbrado…). El recinto queda marcado y las instalaciones de otros recintos se ven tenues, en 2D y en 3D (ahí también se elige tocando la losa). Al pasar el mouse por una instalación se ve qué es y en qué recinto está. Los equipos chicos se dibujan llenos para distinguirlos de shafts y ductos.

- Gas es una capa más («Gas», color ocre `capa.gas`): se prende y apaga como las otras, tiene herramienta «Cañería de gas» en el editor y destino «Gas» al pasar un CAD.
- Usa `tipo` y `recintos` de cada elemento si PLANO los trae (CAD o IFC, ver el README de PLANO); si no (planos guardados antes), los calcula en el momento con las mismas reglas de `@trenoma/contracts` y usa el tipo de la capa («Cañería», «Circuito eléctrico», «Ducto»).
- Código: `lib/plano/instalaciones.ts`, `components/plano/instalaciones-recinto.tsx`, cambios en `visor-plano.tsx` (`recintoElegido`), `plano-svg.tsx` y `escena3d.ts`/`plano-3d.tsx`. Pruebas en `test/instalaciones.test.ts`.
- Modo de ejemplo: «Instalaciones» (`/plano?ejemplo=instalaciones`), un departamento leído por PLANO desde un DXF ficticio, con 2 hallazgos.

## Ajustes: modelo de IA (tarea 3.10)

La sección del modelo de IA en `/ajustes` es solo de la jefa de obra. Muestra qué modelo usa el agente en su empresa (y quién lo eligió), y deja elegir:

- **API compatible con OpenAI:** URL base terminada en `/v1`, modelo y llave.
- **Vercel AI Gateway:** `proveedor/modelo` y llave.

**Probar conexión** prueba sin guardar: dice si responde, cuánto tarda, si usa herramientas, y llena la lista de modelos que entrega el servicio. **Guardar** lo deja para el próximo reporte; **Volver al modelo por defecto** borra la elección.

La llave va del navegador al agente una sola vez y no vuelve: la pantalla solo sabe si hay una guardada. Si cambias el proveedor o la URL, hay que escribirla de nuevo.

- **Modo de ejemplo:** la elección queda en memoria y no se prueba la conexión.
- **Con Supabase:** llama a `GET`, `PUT` y `DELETE /api/agente/modelo` y `POST /api/agente/modelo/prueba` del agente (`AGENTE_URL`) con el token de la sesión.

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/ajustes/pantalla.tsx` | Pantalla: modelo en uso, formulario, prueba |
| `src/app/(obra)/ajustes/acciones.ts` | Acciones del servidor: revisan sesión, rol y entrada |
| `src/lib/ia/formulario.ts` | Reglas del formulario, sin React ni Next |
| `src/lib/ia/api.ts` | Llamadas al agente |
| `src/lib/ia/servidor.ts` | Según el modo: memoria o agente |
| `test/ia.test.ts` | Pruebas del formulario y las llamadas |

## Ajustes: WhatsApp (tarea 3.4)

Todos entran a `/ajustes` para registrar su WhatsApp, con el que reportan al agente por el puente
(`services/whatsapp`). La jefa de obra ve además los números de toda su empresa y puede poner o corregir el de
cualquiera (**Cambiar**). Solo celulares de Chile y sin repetir; eso lo decide el puente. Los números fijos del
`.env` del puente salen como "Fijo en el servidor". Si el puente está vinculado, la sección dice a qué número
escribirle.

- **Modo de ejemplo:** los números quedan en memoria y nadie los recibe por WhatsApp.
- **Con Supabase:** llama a `GET` y `PUT /api/whatsapp` del puente (`WHATSAPP_URL`) con el token de la sesión.

| Archivo | Qué hace |
|---|---|
| `src/app/(obra)/ajustes/whatsapp.tsx` | Sección: tu número y, para la jefa, el de su equipo |
| `src/app/(obra)/ajustes/acciones-whatsapp.ts` | Acción del servidor: revisa sesión y entrada |
| `src/lib/whatsapp/api.ts` | Llamadas al puente y formato `+56 9 XXXX XXXX` |
| `src/lib/whatsapp/servidor.ts` | Según el modo: memoria o puente |
| `test/whatsapp.test.ts` | Pruebas de las llamadas |
